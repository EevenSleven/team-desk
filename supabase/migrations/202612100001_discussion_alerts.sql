-- TeamDesk 0.6.0, after 0.5.0. Older discussions are treated as already read.
begin;
alter table public.request_comments add column activity_revision bigint;
alter table public.request_events add column activity_revision bigint;

-- The existing request_changed/comment_changed triggers increment this revision
-- in the same transaction. Lock it here so competing writers publish in commit order.
create function teamdesk_private.stamp_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select revision + 1 into strict new.activity_revision
  from public.workspaces where id = new.workspace_id for update;
  return new;
end $$;
revoke all on function teamdesk_private.stamp_activity() from public, anon, authenticated;
create trigger stamp_activity before insert on public.request_events for each row
  when (new.changes ? 'created' or new.changes ? 'status') execute function teamdesk_private.stamp_activity();
create trigger stamp_activity before insert on public.request_comments for each row
  execute function teamdesk_private.stamp_activity();

create table teamdesk_private.comment_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  comment_id uuid not null references public.request_comments(id) on delete cascade,
  primary key (user_id, comment_id)
);
create index comment_reads_comment_idx on teamdesk_private.comment_reads(comment_id);
alter table teamdesk_private.comment_reads enable row level security;
revoke all on teamdesk_private.comment_reads from public, anon, authenticated;
grant select on teamdesk_private.comment_reads to authenticated;
create policy own_visible_reads on teamdesk_private.comment_reads for select to authenticated
using (user_id = (select auth.uid()) and exists (
  select from public.request_comments c where c.id = comment_id
));

create function public.read_discussion(request uuid, seen uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into teamdesk_private.comment_reads(user_id, comment_id)
  select auth.uid(), c.id from public.request_comments c
  where c.request_id = request and c.id = any(seen) and c.author_id <> auth.uid()
    and c.activity_revision is not null and teamdesk_private.can_see_request(request)
  on conflict do nothing;
  if found then
    update public.workspaces set revision = revision + 1
      where id = (select workspace_id from public.requests where id = request);
  end if;
end $$;
revoke all on function public.read_discussion(uuid,uuid[]) from public, anon, authenticated;
grant execute on function public.read_discussion(uuid,uuid[]) to authenticated;

create or replace function public.board_snapshot(space uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'activity_revision', revision,
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by display_name, user_id) from public.members m where m.workspace_id = space), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.updated_at desc, r.id) from public.requests r where r.workspace_id = space), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('unread',
        c.activity_revision is not null and c.author_id <> (select auth.uid()) and receipt.comment_id is null
      ) order by c.created_at, c.id)
      from public.request_comments c left join teamdesk_private.comment_reads receipt
        on receipt.user_id = (select auth.uid()) and receipt.comment_id = c.id
      where c.workspace_id = space), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.changed_at desc, e.id) from public.request_events e where e.workspace_id = space), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at, f.id) from public.request_files f where f.workspace_id = space), '[]'::jsonb),
    'invite_rotated_at', (select w.invite_rotated_at from public.workspaces w where w.id = space)
  )
  from public.workspaces where id = space
$$;
notify pgrst, 'reload schema';
commit;
