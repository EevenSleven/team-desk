-- TeamDesk 0.4.3. Apply after the 0.4.2 collaboration migration.
begin;

-- Keep the original member ID for historical references. Only live accounts
-- have an Auth foreign key. A historical member can never become active again.
alter table public.members
  add column deleted_at timestamptz,
  add column live_account_id uuid generated always as
    (case when deleted_at is null then user_id end) stored references auth.users(id),
  add constraint deleted_members_are_inactive check
    (deleted_at is null or (left_at is not null and role = 'member' and display_name = '已注销成员')),
  drop constraint members_user_id_fkey;
create index members_live_account_idx on public.members(live_account_id);

-- Clients cannot set this column. It permits an existing private request to
-- wait for a replacement without ever making it visible to other members.
alter table public.requests add column released_private_assignment boolean not null default false,
  drop constraint private_request_has_assignee,
  add constraint private_request_has_assignee check
    (not is_private or assignee_id is not null or released_private_assignment);

create or replace function teamdesk_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.is_private or new.assignee_id is not null then new.released_private_assignment := false; end if;
  if auth.uid() is distinct from old.author_id and (
    new.is_private is distinct from old.is_private or
    (old.is_private and new.assignee_id is distinct from old.assignee_id and not
      (new.released_private_assignment and old.assignee_id = auth.uid() and new.assignee_id is null))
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

create function teamdesk_private.check_assignee_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is not null and
    (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or
     (old.status in ('done','rejected') and new.status not in ('done','rejected'))) then
    perform from public.members where workspace_id = new.workspace_id and user_id = new.assignee_id
      and deleted_at is null for share;
    if not found then raise exception '这位处理人已不可指派，请重新选择'; end if;
  end if;
  return new;
end $$;
create trigger check_assignee_account before insert or update of assignee_id,status on public.requests
for each row execute function teamdesk_private.check_assignee_account();

create or replace function public.transfer_ownership(space uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform from public.members where workspace_id = space and user_id in (auth.uid(), member)
    order by user_id for update;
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

create table teamdesk_private.account_deletion_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  challenge uuid not null,
  original_session uuid not null,
  issued_at timestamptz not null
);
alter table teamdesk_private.account_deletion_challenges enable row level security;
revoke all on teamdesk_private.account_deletion_challenges from public, anon, authenticated;

create function public.begin_account_deletion() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  original uuid := (auth.jwt()->>'session_id')::uuid;
  nonce uuid := gen_random_uuid();
  owned text;
begin
  if not exists (select from auth.sessions where id = original and user_id = person)
    then raise exception '请重新登录后再注销账号'; end if;
  select string_agg(w.name, '、' order by w.name) into owned
    from public.members m join public.workspaces w on m.workspace_id = w.id
    where m.user_id = person and m.role = 'owner' and m.left_at is null;
  if owned is not null then raise exception '请先在「空间管理」移交以下空间的所有权：%', owned; end if;
  insert into teamdesk_private.account_deletion_challenges values (person,nonce,original,clock_timestamp())
    on conflict(user_id) do update set challenge = excluded.challenge,
      original_session = excluded.original_session, issued_at = excluded.issued_at;
  return nonce;
end $$;

create function public.delete_my_account(confirmation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  verified_session uuid := (auth.jwt()->>'session_id')::uuid;
  address text;
  space uuid;
begin
  select lower(email) into address from auth.users where id = person for update;
  if not found then raise exception '请重新登录后再注销账号'; end if;
  -- A token refresh cannot create a new password-authenticated session.
  perform from teamdesk_private.account_deletion_challenges c join auth.sessions s on s.user_id = c.user_id
    where c.user_id = person and c.challenge = confirmation and c.original_session <> verified_session
      and s.id = verified_session and s.created_at >= c.issued_at
      and c.issued_at >= clock_timestamp() - interval '5 minutes'
      and exists (select from jsonb_array_elements(auth.jwt()->'amr') method
        where method->>'method' = 'password') for update of c;
  if not found then raise exception '密码确认已失效，请重新输入当前密码'; end if;

  perform from public.members where user_id = person order by workspace_id for update;
  if exists (select from public.members where user_id = person and role = 'owner' and left_at is null)
    then raise exception '请先在「空间管理」移交所有空间的所有权'; end if;
  for space in select workspace_id from public.members where user_id = person and left_at is null order by workspace_id
  loop
    perform teamdesk_private.rotate_code(space);
  end loop;
  delete from teamdesk_private.email_invitations where email = address;
  delete from teamdesk_private.invites where email = address;
  update public.members set deleted_at = now(), left_at = coalesce(left_at, now()), display_name = '已注销成员'
    where user_id = person;
  update public.requests set assignee_id = null, released_private_assignment = is_private
    where assignee_id = person and status not in ('done','rejected');
  update public.request_comments set author_name = '已注销成员' where author_id = person;
  update public.request_events set actor_name = '已注销成员' where actor_id = person;
  update public.request_files set author_name = '已注销成员' where author_id = person;

  -- Keep the bytes and path of team attachments. Their access policies use
  -- request membership. Other buckets remain under their own ownership rules.
  update storage.objects set owner = null, owner_id = null where bucket_id = 'request-files'
    and (owner = person or owner_id = person::text);
  if exists (select from storage.objects where owner = person or owner_id = person::text)
    then raise exception '其他存储桶中还有此账号拥有的文件，请联系管理员移交后重试'; end if;
  delete from auth.users where id = person;
end $$;

revoke all on function teamdesk_private.check_assignee_account(),
  public.begin_account_deletion(), public.delete_my_account(uuid) from public, anon, authenticated;
grant execute on function public.begin_account_deletion(), public.delete_my_account(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
