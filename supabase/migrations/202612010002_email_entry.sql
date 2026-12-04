begin;

create table teamdesk_private.email_invitations (
  workspace_id uuid not null references public.workspaces on delete cascade,
  email text not null,
  expires_at timestamptz not null,
  primary key (workspace_id, email)
);
create index email_invitations_email_idx on teamdesk_private.email_invitations(email);
alter table teamdesk_private.email_invitations enable row level security;
revoke all on teamdesk_private.email_invitations from public, anon, authenticated;

create function public.invite_by_email(space uuid, recipient text) returns void
language plpgsql security definer set search_path = '' as $$
declare address text := lower(btrim(recipient));
begin
  if not exists (
    select from public.members where workspace_id = space and user_id = auth.uid() and role = 'owner'
  ) then raise exception '仅空间所有者可以邀请成员'; end if;
  if address is null or length(address) > 254 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
  then raise exception '请输入有效的邮箱'; end if;
  insert into teamdesk_private.email_invitations(workspace_id,email,expires_at)
  values (space,address,now() + interval '7 days')
  on conflict (workspace_id,email) do update set expires_at = excluded.expires_at;
end $$;

create function public.claim_email_invitations() returns setof uuid
language sql security definer set search_path = '' as $$
  with claimed as (
    delete from teamdesk_private.email_invitations
    where expires_at > now() and email = (
      select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null
    ) returning workspace_id
  ), joined as (
    insert into public.members(workspace_id,user_id,display_name,role)
    select workspace_id,auth.uid(),teamdesk_private.current_name(),'member' from claimed
    on conflict (workspace_id,user_id) do nothing returning workspace_id
  )
  select workspace_id from claimed order by workspace_id
$$;
revoke all on function public.invite_by_email(uuid,text),public.claim_email_invitations() from public, anon, authenticated;
grant execute on function public.invite_by_email(uuid,text),public.claim_email_invitations() to authenticated;
commit;
