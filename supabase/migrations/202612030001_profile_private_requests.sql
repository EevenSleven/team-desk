begin;

alter table public.requests add column is_private boolean not null default false;
alter table public.requests add constraint private_request_has_assignee
  check (not is_private or assignee_id is not null);
grant insert (is_private), update (is_private) on public.requests to authenticated;

create policy restrict_private_requests on public.requests as restrictive for all to authenticated
  using (not is_private or author_id = (select auth.uid()) or assignee_id = (select auth.uid()))
  with check (not is_private or author_id = (select auth.uid()) or assignee_id = (select auth.uid()));

create or replace function teamdesk_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is distinct from old.author_id and (
    new.is_private <> old.is_private or
    (old.is_private and new.assignee_id is distinct from old.assignee_id)
  ) then raise exception '只有提出人能修改可见范围或改派私密需求'; end if;
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function teamdesk_private.current_name() returns text
language sql volatile set search_path = '' as $$
  select coalesce(nullif(left(btrim(raw_user_meta_data->>'display_name'),40),''),split_part(email,'@',1),'成员')
  from auth.users where id = auth.uid() for share
$$;

create function public.rename_my_display_name(new_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  clean_name text := regexp_replace(new_name, '^[[:space:]]+|[[:space:]]+$','','g');
begin
  if account is null then raise exception '请先登录'; end if;
  if clean_name is null or length(clean_name) not between 1 and 40 or clean_name ~ '[[:cntrl:]]'
  then raise exception '显示名称须为 1 到 40 个字符且不能包含控制字符'; end if;
  update auth.users
    set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data,'{}'::jsonb),'{display_name}',to_jsonb(clean_name))
    where id = account;
  if not found then raise exception '找不到当前账号'; end if;
  update public.members set display_name = clean_name
    where user_id = account and display_name is distinct from clean_name;
  return clean_name;
end $$;
revoke all on function public.rename_my_display_name(text) from public, anon, authenticated;
grant execute on function public.rename_my_display_name(text) to authenticated;
commit;
