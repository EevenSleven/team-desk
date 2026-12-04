begin;

create schema teamdesk_private;
revoke all on schema teamdesk_private from public;
create type public.request_status as enum ('discussion','todo','doing','done');
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  revision bigint not null default 0
);
create table public.members (
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid not null references auth.users,
  display_name text not null,
  role text not null check (role in ('owner','member')),
  primary key (workspace_id,user_id)
);
create index members_user_idx on public.members(user_id);
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  author_id uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  assignee_id uuid,
  title text not null check (length(btrim(title)) between 1 and 120),
  description text not null default '' check (length(description) <= 4000),
  status public.request_status not null default 'todo',
  archived boolean not null default false check (not archived or status = 'done'),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (workspace_id,author_id) references public.members(workspace_id,user_id),
  foreign key (workspace_id,assignee_id) references public.members(workspace_id,user_id)
);
create index requests_space_idx on public.requests(workspace_id,updated_at desc);
create table teamdesk_private.invites (
  digest bytea primary key,
  workspace_id uuid not null references public.workspaces on delete cascade,
  email text not null,
  expires_at timestamptz not null default now() + interval '7 days'
);

create function teamdesk_private.is_member(space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.members where workspace_id = space and user_id = (select auth.uid()))
$$;
alter table public.workspaces enable row level security;
alter table public.members enable row level security;
alter table public.requests enable row level security;
alter table teamdesk_private.invites enable row level security;
revoke all on public.workspaces, public.members, public.requests from public, anon, authenticated;
grant usage on schema teamdesk_private to authenticated;
grant select on public.workspaces, public.members, public.requests to authenticated;
grant insert (workspace_id,title,description,assignee_id,status) on public.requests to authenticated;
grant update (title,description,assignee_id,status,archived) on public.requests to authenticated;
grant delete on public.requests to authenticated;
create policy see_spaces on public.workspaces for select to authenticated using (teamdesk_private.is_member(id));
create policy see_members on public.members for select to authenticated using (teamdesk_private.is_member(workspace_id));
create policy see_requests on public.requests for select to authenticated using (teamdesk_private.is_member(workspace_id));
create policy add_requests on public.requests for insert to authenticated with check (
  teamdesk_private.is_member(workspace_id) and author_id = (select auth.uid())
);
create policy change_requests on public.requests for update to authenticated using (teamdesk_private.is_member(workspace_id))
with check (teamdesk_private.is_member(workspace_id));
create policy remove_requests on public.requests for delete to authenticated using (
  teamdesk_private.is_member(workspace_id) and (author_id = (select auth.uid()) or exists (
    select from public.members m where m.workspace_id = requests.workspace_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  ))
);
create function teamdesk_private.touch_request() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger touch_request before update on public.requests for each row execute function teamdesk_private.touch_request();
create function teamdesk_private.touch_space() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.workspaces set revision = revision + 1 where id = coalesce(new.workspace_id,old.workspace_id);
  return null;
end $$;
create trigger request_changed after insert or update or delete on public.requests for each row execute function teamdesk_private.touch_space();
create trigger members_changed after insert or update or delete on public.members for each row execute function teamdesk_private.touch_space();

create function teamdesk_private.current_name() returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(left(btrim(raw_user_meta_data->>'display_name'),40),''),split_part(email,'@',1),'成员')
  from auth.users where id = auth.uid()
$$;
create function public.create_workspace(space_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare space uuid;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  insert into public.workspaces(name) values(btrim(space_name)) returning id into space;
  insert into public.members values(space,auth.uid(),teamdesk_private.current_name(),'owner');
  return space;
end $$;
create function public.issue_invite(space uuid, recipient text) returns text
language plpgsql security definer set search_path = '' as $$
declare token text := gen_random_uuid()::text;
begin
  if not exists(select from public.members where workspace_id=space and user_id=auth.uid() and role='owner')
  then raise exception '仅空间所有者可以邀请'; end if;
  if recipient is null or btrim(recipient) !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
  then raise exception '请输入有效的受邀邮箱'; end if;
  insert into teamdesk_private.invites(digest,workspace_id,email)
  values(sha256(convert_to(token,'UTF8')),space,lower(btrim(recipient)));
  return token;
end $$;
create function public.accept_invite(invitation text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare space uuid;
begin
  delete from teamdesk_private.invites where digest=sha256(convert_to(btrim(invitation),'UTF8'))
    and expires_at > now() and email=(select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null)
  returning workspace_id into space;
  if space is null then raise exception '邀请码无效、已过期或与已验证邮箱不匹配'; end if;
  insert into public.members values(space,auth.uid(),teamdesk_private.current_name(),'member') on conflict do nothing;
  return space;
end $$;

create function public.board_snapshot(space uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members',coalesce((select jsonb_agg(to_jsonb(m) order by display_name,user_id) from public.members m where workspace_id=space),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(to_jsonb(r) order by updated_at desc,id) from public.requests r where workspace_id=space),'[]'::jsonb)
  ) from public.workspaces where id=space
$$;
revoke all on all functions in schema teamdesk_private from public, anon, authenticated;
grant execute on function teamdesk_private.is_member(uuid) to authenticated;
revoke all on function public.create_workspace(text),public.issue_invite(uuid,text),public.accept_invite(text),public.board_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.create_workspace(text),public.issue_invite(uuid,text),public.accept_invite(text),public.board_snapshot(uuid) to authenticated;
alter publication supabase_realtime add table public.workspaces;
commit;
