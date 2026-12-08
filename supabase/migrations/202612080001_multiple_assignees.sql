-- TeamDesk 0.5.0. Run once after the account deletion migration.
begin;

alter table public.requests add column assignee_ids uuid[] not null default '{}';

-- A schema conversion is not an edit by a member. Preserve versions, history and timestamps.
alter table public.requests disable trigger touch_request;
alter table public.requests disable trigger request_changed;
alter table public.requests disable trigger log_request_change;
update public.requests set assignee_ids = array[assignee_id] where assignee_id is not null;
alter table public.requests enable trigger touch_request;
alter table public.requests enable trigger request_changed;
alter table public.requests enable trigger log_request_change;

grant insert (assignee_ids), update (assignee_ids) on public.requests to authenticated;
alter table public.requests add constraint requests_first_assignee_matches
  check (assignee_id is not distinct from assignee_ids[1]);

drop trigger check_assignee_account on public.requests;
create or replace function teamdesk_private.check_assignee_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous_ids uuid[] := '{}';
  reopening boolean := false;
  required_count int;
  found_count int;
begin
  if tg_op = 'UPDATE' then
    previous_ids := old.assignee_ids;
    reopening := old.status in ('done','rejected') and new.status not in ('done','rejected');
    if new.assignee_ids = previous_ids and new.assignee_id is distinct from old.assignee_id then
      if cardinality(previous_ids) > 1 then
        raise exception '这条需求有多位处理人，请使用 TeamDesk 0.5.0 或更新版本改派';
      end if;
      new.assignee_ids := array_remove(array[new.assignee_id], null);
    end if;
  elsif new.assignee_ids = '{}' and new.assignee_id is not null then
    new.assignee_ids := array[new.assignee_id];
  end if;

  if new.assignee_ids is null or coalesce(array_ndims(new.assignee_ids),1) <> 1 then
    raise exception '处理人名单格式不正确';
  end if;
  if array_position(new.assignee_ids, null) is not null then raise exception '处理人不能为空'; end if;
  -- Keep selection order for legacy readers. A member may occur only once.
  select coalesce(array_agg(id order by first_seen), '{}'::uuid[]) into new.assignee_ids
  from (select id, min(ord) as first_seen
        from unnest(new.assignee_ids) with ordinality as u(id,ord) group by id) unique_ids;
  new.assignee_id := new.assignee_ids[1];
  select count(*) into required_count from unnest(new.assignee_ids) id
    where reopening or not (id = any(previous_ids));
  if required_count > 0 then
    -- Lock against departures and deletion. Existing departed members remain in history.
    select count(*) into found_count from (
      select m.user_id from public.members m
      where m.workspace_id = new.workspace_id and m.user_id = any(new.assignee_ids)
        and (reopening or not (m.user_id = any(previous_ids)))
        and m.deleted_at is null and (m.left_at is null or m.user_id = any(previous_ids))
      order by m.user_id for share
    ) eligible;
    if found_count <> required_count then raise exception '有处理人已不可指派，请重新选择'; end if;
  end if;
  return new;
end $$;
create trigger check_assignee_account before insert or update of assignee_id,assignee_ids,status
on public.requests for each row execute function teamdesk_private.check_assignee_account();

alter policy restrict_private_requests on public.requests
  using (not is_private or author_id = (select auth.uid()) or (select auth.uid()) = any(assignee_ids))
  with check (not is_private or author_id = (select auth.uid()) or (select auth.uid()) = any(assignee_ids));

create or replace function teamdesk_private.can_see_request(request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select from public.requests r
    where r.id = request
      and teamdesk_private.is_member(r.workspace_id)
      and (not r.is_private or r.author_id = (select auth.uid()) or (select auth.uid()) = any(r.assignee_ids))
  )
$$;

create or replace function teamdesk_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is distinct from old.author_id and (
    new.is_private is distinct from old.is_private or
    (old.is_private and new.assignee_ids is distinct from old.assignee_ids and not
      (new.released_private_assignment and auth.uid() = any(old.assignee_ids) and
       new.assignee_ids = array_remove(old.assignee_ids, auth.uid())))
  ) then raise exception '只有提出人能修改可见范围或改派私密需求'; end if;
  if auth.uid() is distinct from old.author_id and new.is_urgent is distinct from old.is_urgent
  then raise exception '只有提出人能修改紧急标记'; end if;
  if auth.uid() is distinct from old.author_id and new.due_on is distinct from old.due_on
  then raise exception '只有提出人能修改截止日期'; end if;
  if not new.is_private or cardinality(new.assignee_ids) > 0 then new.released_private_assignment := false; end if;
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
    if new.assignee_ids is distinct from old.assignee_ids then
      diff := diff || jsonb_build_object('assignee_ids', jsonb_build_object('from', old.assignee_ids, 'to', new.assignee_ids));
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

create or replace function public.delete_my_account(confirmation uuid) returns void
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
  update public.requests set assignee_ids = array_remove(assignee_ids, person), released_private_assignment = is_private
    where person = any(assignee_ids) and status not in ('done','rejected');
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

notify pgrst, 'reload schema';
commit;
