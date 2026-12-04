-- TeamDesk 0.4.2
-- For a project already on 0.4.0 or 0.4.1, run this file once in the SQL editor.
-- Fresh projects apply supabase/migrations in filename order and do not run it separately.

begin;

alter table public.members add column if not exists left_at timestamptz;
alter table public.workspaces add column if not exists invite_rotated_at timestamptz;

alter table public.requests add column if not exists created_at timestamptz;
alter table public.requests add column if not exists due_on date;
alter table public.requests disable trigger touch_request;
alter table public.requests disable trigger request_changed;
update public.requests set created_at = updated_at where created_at is null;
alter table public.requests enable trigger touch_request;
alter table public.requests enable trigger request_changed;
alter table public.requests alter column created_at set default now();
alter table public.requests alter column created_at set not null;
grant insert (due_on), update (due_on) on public.requests to authenticated;

create table if not exists public.request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  author_id uuid not null,
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists request_comments_request_idx on public.request_comments(request_id, created_at);

create table if not exists public.request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  version integer not null,
  actor_id uuid not null,
  actor_name text not null,
  changed_at timestamptz not null default now(),
  changes jsonb not null
);
create index if not exists request_events_request_idx on public.request_events(request_id, changed_at desc);

create table if not exists public.request_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  author_id uuid not null,
  author_name text not null,
  file_name text not null check (char_length(btrim(file_name)) between 1 and 180),
  content_type text not null,
  byte_size integer not null check (byte_size > 0 and byte_size <= 10485760),
  created_at timestamptz not null default now()
);
create index if not exists request_files_request_idx on public.request_files(request_id, created_at);

create or replace function teamdesk_private.is_member(space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select from public.members
    where workspace_id = space and user_id = (select auth.uid()) and left_at is null
  )
$$;

create or replace function teamdesk_private.can_see_request(request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select from public.requests r
    where r.id = request
      and teamdesk_private.is_member(r.workspace_id)
      and (not r.is_private or r.author_id = (select auth.uid()) or r.assignee_id = (select auth.uid()))
  )
$$;

create or replace function teamdesk_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is distinct from old.author_id and (
    new.is_private is distinct from old.is_private or
    (old.is_private and new.assignee_id is distinct from old.assignee_id)
  ) then raise exception '只有提出人能修改可见范围或改派私密需求'; end if;
  if auth.uid() is distinct from old.author_id and new.is_urgent is distinct from old.is_urgent
  then raise exception '只有提出人能修改紧急标记'; end if;
  if auth.uid() is distinct from old.author_id and new.due_on is distinct from old.due_on
  then raise exception '只有提出人能修改截止日期'; end if;
  new.created_at := old.created_at;
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function teamdesk_private.log_request_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  diff jsonb := '{}'::jsonb;
  actor uuid := coalesce(auth.uid(), new.updated_by);
  actor_name text;
begin
  if tg_op = 'INSERT' then
    diff := jsonb_build_object('created', true);
  else
    if new.status is distinct from old.status then
      diff := diff || jsonb_build_object('status', jsonb_build_object('from', old.status, 'to', new.status));
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      diff := diff || jsonb_build_object('assignee_id', jsonb_build_object('from', old.assignee_id, 'to', new.assignee_id));
    end if;
    if new.due_on is distinct from old.due_on then
      diff := diff || jsonb_build_object('due_on', jsonb_build_object('from', old.due_on, 'to', new.due_on));
    end if;
    if new.is_urgent is distinct from old.is_urgent then
      diff := diff || jsonb_build_object('is_urgent', jsonb_build_object('from', old.is_urgent, 'to', new.is_urgent));
    end if;
    if new.is_private is distinct from old.is_private then
      diff := diff || jsonb_build_object('is_private', jsonb_build_object('from', old.is_private, 'to', new.is_private));
    end if;
    if new.title is distinct from old.title then
      diff := diff || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title));
    end if;
    if new.description is distinct from old.description then
      diff := diff || jsonb_build_object('description', jsonb_build_object('changed', true));
    end if;
    if new.archived is distinct from old.archived then
      diff := diff || jsonb_build_object('archived', jsonb_build_object('from', old.archived, 'to', new.archived));
    end if;
    if diff = '{}'::jsonb then return null; end if;
  end if;
  select display_name into actor_name from public.members
    where workspace_id = new.workspace_id and user_id = actor;
  insert into public.request_events(request_id, workspace_id, version, actor_id, actor_name, changed_at, changes)
  values (new.id, new.workspace_id, new.version, actor, coalesce(actor_name, '成员'), new.updated_at, diff);
  return null;
end $$;

drop trigger if exists log_request_change on public.requests;
create trigger log_request_change after insert or update on public.requests
for each row execute function teamdesk_private.log_request_change();

insert into public.request_events(request_id, workspace_id, version, actor_id, actor_name, changed_at, changes)
select r.id, r.workspace_id, r.version, r.updated_by,
  coalesce((select m.display_name from public.members m
    where m.workspace_id = r.workspace_id and m.user_id = r.updated_by), '成员'),
  r.updated_at, jsonb_build_object('latest', true)
from public.requests r
where not exists (select 1 from public.request_events e where e.request_id = r.id);

create or replace function teamdesk_private.prepare_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare space uuid;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  select workspace_id into space from public.requests where id = new.request_id;
  if space is null then raise exception '找不到这条需求'; end if;
  if not teamdesk_private.can_see_request(new.request_id) then
    raise exception '无权查看或评论这条需求';
  end if;
  new.workspace_id := space;
  new.author_id := auth.uid();
  new.author_name := teamdesk_private.current_name();
  new.body := btrim(new.body);
  if new.body is null or char_length(new.body) not between 1 and 2000 then
    raise exception '备注应为 1 到 2000 个字符';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists prepare_comment on public.request_comments;
create trigger prepare_comment before insert on public.request_comments
for each row execute function teamdesk_private.prepare_comment();

create or replace function teamdesk_private.prepare_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare space uuid;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  select workspace_id into space from public.requests where id = new.request_id;
  if space is null then raise exception '找不到这条需求'; end if;
  if not teamdesk_private.can_see_request(new.request_id) then
    raise exception '无权查看或添加这条需求的附件';
  end if;
  new.file_name := regexp_replace(btrim(new.file_name), '^.*[\\/]', '');
  if new.file_name is null or char_length(new.file_name) not between 1 and 180 or new.file_name ~ '[[:cntrl:]]'
  then raise exception '文件名无效'; end if;
  if new.content_type not in (
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain',
    'text/markdown', 'text/csv', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) then raise exception '仅支持图片和常见文档'; end if;
  if new.byte_size is null or new.byte_size <= 0 or new.byte_size > 10485760
  then raise exception '单个附件不能超过 10 MB'; end if;
  new.workspace_id := space;
  new.author_id := auth.uid();
  new.author_name := teamdesk_private.current_name();
  new.created_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists prepare_file on public.request_files;
create trigger prepare_file before insert on public.request_files
for each row execute function teamdesk_private.prepare_file();

create or replace function teamdesk_private.delete_file_object() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from storage.objects
  where bucket_id = 'request-files'
    and name = old.workspace_id::text || '/' || old.request_id::text || '/' || old.id::text;
  return null;
end $$;

drop trigger if exists delete_file_object on public.request_files;
create trigger delete_file_object after delete on public.request_files
for each row execute function teamdesk_private.delete_file_object();

drop trigger if exists comment_changed on public.request_comments;
create trigger comment_changed after insert or delete on public.request_comments
for each row execute function teamdesk_private.touch_space();
drop trigger if exists file_changed on public.request_files;
create trigger file_changed after insert or delete on public.request_files
for each row execute function teamdesk_private.touch_space();

alter table public.request_comments enable row level security;
alter table public.request_events enable row level security;
alter table public.request_files enable row level security;
revoke all on public.request_comments, public.request_events, public.request_files from public, anon, authenticated;
grant select on public.request_comments, public.request_events, public.request_files to authenticated;
grant insert (request_id, body) on public.request_comments to authenticated;
grant insert (request_id, file_name, content_type, byte_size) on public.request_files to authenticated;
grant delete on public.request_files to authenticated;

drop policy if exists see_comments on public.request_comments;
create policy see_comments on public.request_comments for select to authenticated
using (teamdesk_private.can_see_request(request_id));
drop policy if exists add_comments on public.request_comments;
create policy add_comments on public.request_comments for insert to authenticated
with check (author_id = (select auth.uid()) and teamdesk_private.can_see_request(request_id));
drop policy if exists see_events on public.request_events;
create policy see_events on public.request_events for select to authenticated
using (teamdesk_private.can_see_request(request_id));
drop policy if exists see_files on public.request_files;
create policy see_files on public.request_files for select to authenticated
using (teamdesk_private.can_see_request(request_id));
drop policy if exists add_files on public.request_files;
create policy add_files on public.request_files for insert to authenticated
with check (author_id = (select auth.uid()) and teamdesk_private.can_see_request(request_id));
drop policy if exists remove_files on public.request_files;
create policy remove_files on public.request_files for delete to authenticated using (
  teamdesk_private.can_see_request(request_id) and (
    author_id = (select auth.uid())
    or exists (
      select from public.requests r
      where r.id = request_files.request_id and r.author_id = (select auth.uid())
    )
    or exists (
      select from public.members m
      where m.workspace_id = request_files.workspace_id
        and m.user_id = (select auth.uid()) and m.role = 'owner' and m.left_at is null
    )
  )
);

create or replace function public.board_snapshot(space uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by display_name, user_id) from public.members m where m.workspace_id = space), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.updated_at desc, r.id) from public.requests r where r.workspace_id = space), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at, c.id) from public.request_comments c where c.workspace_id = space), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.changed_at desc, e.id) from public.request_events e where e.workspace_id = space), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at, f.id) from public.request_files f where f.workspace_id = space), '[]'::jsonb),
    'invite_rotated_at', (select w.invite_rotated_at from public.workspaces w where w.id = space)
  )
  from public.workspaces where id = space
$$;

create or replace function teamdesk_private.rotate_code(space uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into teamdesk_private.workspace_codes as codes (workspace_id) values (space)
  on conflict (workspace_id) do update
    set code = 'TD-' || upper(substr(encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), 1, 20)),
        expires_at = now() + interval '7 days';
  update public.workspaces set invite_rotated_at = clock_timestamp() where id = space;
end $$;

create or replace function public.rotate_workspace_code(space uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from public.members
    where workspace_id = space and user_id = auth.uid() and role = 'owner' and left_at is null
  ) then raise exception '仅空间所有者可以更换邀请码'; end if;
  perform teamdesk_private.rotate_code(space);
  return public.workspace_invite_code(space);
end $$;

create or replace function teamdesk_private.forget_member(space uuid, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from teamdesk_private.email_invitations
  where workspace_id = space and email = (select lower(email) from auth.users where id = person);
  perform teamdesk_private.rotate_code(space);
end $$;

create or replace function public.remove_member(space uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from public.members
    where workspace_id = space and user_id = auth.uid() and role = 'owner' and left_at is null
  ) then raise exception '仅空间所有者可以移出成员'; end if;
  if member = auth.uid() then raise exception '不能这样移出自己。所有者须先移交所有权，再离开空间。'; end if;
  if not exists (
    select from public.members
    where workspace_id = space and user_id = member and left_at is null
  ) then raise exception '找不到这位成员'; end if;
  if exists (
    select from public.members
    where workspace_id = space and user_id = member and role = 'owner'
  ) then raise exception '不能移出空间所有者。请先移交所有权。'; end if;
  update public.members set left_at = clock_timestamp()
  where workspace_id = space and user_id = member and left_at is null;
  perform teamdesk_private.forget_member(space, member);
end $$;

create or replace function public.leave_workspace(space uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor_role text;
begin
  select role into actor_role from public.members
  where workspace_id = space and user_id = auth.uid() and left_at is null;
  if actor_role is null then raise exception '你不在这个空间中'; end if;
  if actor_role = 'owner' then
    raise exception '请先把空间所有权移交给其他成员，再离开。空间不能没有所有者。';
  end if;
  update public.members set left_at = clock_timestamp()
  where workspace_id = space and user_id = auth.uid() and left_at is null;
  perform teamdesk_private.forget_member(space, auth.uid());
end $$;

create or replace function public.transfer_ownership(space uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from public.members
    where workspace_id = space and user_id = auth.uid() and role = 'owner' and left_at is null
  ) then raise exception '仅空间所有者可以移交所有权'; end if;
  if member = auth.uid() then raise exception '你已经是空间所有者'; end if;
  if not exists (
    select from public.members
    where workspace_id = space and user_id = member and role = 'member' and left_at is null
  ) then raise exception '请选择一位仍在空间中的成员'; end if;
  update public.members set role = 'member'
  where workspace_id = space and user_id = auth.uid() and role = 'owner';
  update public.members set role = 'owner'
  where workspace_id = space and user_id = member and left_at is null;
end $$;

create or replace function public.accept_invite(invitation text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare space uuid; verified_email text;
begin
  select lower(email) into verified_email from auth.users
    where id = auth.uid() and email_confirmed_at is not null and email <> '';
  if verified_email is null then raise exception '请使用已验证的邮箱登录后加入空间'; end if;
  if upper(btrim(invitation)) like 'TD-%' then
    select workspace_id into space from teamdesk_private.workspace_codes
      where code = upper(btrim(invitation)) and expires_at > now();
  else
    delete from teamdesk_private.invites where digest = sha256(convert_to(btrim(invitation), 'UTF8'))
      and expires_at > now() and email = verified_email returning workspace_id into space;
  end if;
  if space is null then raise exception '邀请码无效、已过期或与已验证邮箱不匹配'; end if;
  insert into public.members(workspace_id, user_id, display_name, role)
    values (space, auth.uid(), teamdesk_private.current_name(), 'member')
    on conflict (workspace_id, user_id) do update
      set left_at = null, display_name = excluded.display_name
      where members.left_at is not null;
  return space;
end $$;

create or replace function public.claim_email_invitations() returns setof uuid
language sql security definer set search_path = '' as $$
  with claimed as (
    delete from teamdesk_private.email_invitations
    where expires_at > now() and email = (
      select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null
    ) returning workspace_id
  ), joined as (
    insert into public.members(workspace_id, user_id, display_name, role)
    select workspace_id, auth.uid(), teamdesk_private.current_name(), 'member' from claimed
    on conflict (workspace_id, user_id) do update
      set left_at = null, display_name = excluded.display_name
      where members.left_at is not null
    returning workspace_id
  )
  select workspace_id from claimed order by workspace_id
$$;

create or replace function teamdesk_private.object_id(object_name text, index integer) returns uuid
language sql stable set search_path = '' as $$
  select case
    when split_part(object_name, '/', 4) = ''
      and split_part(object_name, '/', index) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(object_name, '/', index)::uuid
    else null
  end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'request-files', 'request-files', false, 10485760,
  array[
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain',
    'text/markdown', 'text/csv', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

grant usage on schema storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;
drop policy if exists read_request_files on storage.objects;
create policy read_request_files on storage.objects for select to authenticated
using (
  bucket_id = 'request-files'
  and teamdesk_private.can_see_request(teamdesk_private.object_id(name, 2))
);
drop policy if exists add_request_files on storage.objects;
create policy add_request_files on storage.objects for insert to authenticated
with check (
  bucket_id = 'request-files'
  and exists (
    select from public.request_files file
    where file.id = teamdesk_private.object_id(name, 3)
      and file.request_id = teamdesk_private.object_id(name, 2)
      and file.workspace_id = teamdesk_private.object_id(name, 1)
      and file.author_id = (select auth.uid())
      and teamdesk_private.can_see_request(file.request_id)
  )
);
drop policy if exists remove_request_files on storage.objects;
create policy remove_request_files on storage.objects for delete to authenticated
using (
  bucket_id = 'request-files'
  and exists (
    select from public.request_files file
    where file.id = teamdesk_private.object_id(name, 3)
      and file.author_id = (select auth.uid())
  )
);

revoke all on function teamdesk_private.can_see_request(uuid) from public, anon;
grant execute on function teamdesk_private.can_see_request(uuid) to authenticated;
revoke all on function teamdesk_private.object_id(text, integer) from public, anon;
grant execute on function teamdesk_private.object_id(text, integer) to authenticated;
revoke all on function teamdesk_private.rotate_code(uuid), teamdesk_private.forget_member(uuid, uuid)
  from public, anon, authenticated;
revoke all on function teamdesk_private.prepare_comment(), teamdesk_private.prepare_file(),
  teamdesk_private.log_request_change(), teamdesk_private.delete_file_object()
  from public, anon;
grant execute on function teamdesk_private.prepare_comment(), teamdesk_private.prepare_file(),
  teamdesk_private.log_request_change(), teamdesk_private.delete_file_object()
  to authenticated;
revoke all on function public.rotate_workspace_code(uuid), public.remove_member(uuid, uuid),
  public.leave_workspace(uuid), public.transfer_ownership(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.rotate_workspace_code(uuid), public.remove_member(uuid, uuid),
  public.leave_workspace(uuid), public.transfer_ownership(uuid, uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
