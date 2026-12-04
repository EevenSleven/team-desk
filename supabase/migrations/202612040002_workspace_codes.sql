begin;

create table teamdesk_private.workspace_codes (
  workspace_id uuid primary key references public.workspaces on delete cascade,
  code text not null unique default ('TD-' || upper(substr(encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')), 'hex'),1,20))),
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table teamdesk_private.workspace_codes enable row level security;
revoke all on teamdesk_private.workspace_codes from public, anon, authenticated;

create function public.workspace_invite_code(space uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare entry teamdesk_private.workspace_codes%rowtype;
begin
  if not teamdesk_private.is_member(space) then raise exception '仅当前空间的成员可查看邀请码'; end if;
  select * into entry from teamdesk_private.workspace_codes where workspace_id = space and expires_at > now();
  if not found then
    insert into teamdesk_private.workspace_codes as c (workspace_id) values (space)
    on conflict (workspace_id) do update set code = excluded.code, expires_at = excluded.expires_at
      where c.expires_at <= now();
    select * into strict entry from teamdesk_private.workspace_codes where workspace_id = space;
  end if;
  return jsonb_build_object('code',entry.code,'expires_at',entry.expires_at,
    'valid_seconds',ceil(extract(epoch from (entry.expires_at - now()))));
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
    delete from teamdesk_private.invites where digest = sha256(convert_to(btrim(invitation),'UTF8'))
      and expires_at > now() and email = verified_email returning workspace_id into space;
  end if;
  if space is null then raise exception '邀请码无效、已过期或与已验证邮箱不匹配'; end if;
  insert into public.members(workspace_id,user_id,display_name,role)
    values(space,auth.uid(),teamdesk_private.current_name(),'member') on conflict do nothing;
  return space;
end $$;

revoke all on function public.workspace_invite_code(uuid) from public, anon, authenticated;
grant execute on function public.workspace_invite_code(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
