begin;

alter type public.request_status add value if not exists 'revision';
alter type public.request_status add value if not exists 'review';
alter type public.request_status add value if not exists 'rejected';

alter table public.requests add column is_urgent boolean not null default false;
alter table public.requests drop constraint requests_check;
alter table public.requests add constraint requests_archive_status
  check (not archived or status::text in ('done','rejected'));
grant insert (is_urgent), update (is_urgent) on public.requests to authenticated;

create or replace function teamdesk_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is distinct from old.author_id and (
    new.is_private <> old.is_private or
    (old.is_private and new.assignee_id is distinct from old.assignee_id)
  ) then raise exception '只有提出人能修改可见范围或改派私密需求'; end if;
  if auth.uid() is distinct from old.author_id and new.is_urgent is distinct from old.is_urgent
  then raise exception '只有提出人能修改紧急标记'; end if;
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  new.updated_by := auth.uid();
  return new;
end $$;

notify pgrst, 'reload schema';
commit;
