import { readFile } from 'node:fs/promises'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { newActivityCount, emptyBoard, type Board } from '../src/domain'
import { PGlite } from '@electric-sql/pglite'

const users = [
  '10000000-0000-4000-a000-000000000001',
  '10000000-0000-4000-a000-000000000002',
  '10000000-0000-4000-a000-000000000003',
]
let db: PGlite
let space: string, outside: string, ticket: string
async function asUser(index: number) {
  await db.exec('reset role; set role authenticated;')
  await db.query("select set_config('test.uid',$1,false)", [users[index]])
}
async function scalar(sql: string, params: unknown[] = []) {
  const result = await db.query<Record<string, any>>(sql, params)
  return Object.values(result.rows[0] ?? {})[0]
}
async function invite() {
  return scalar("select public.issue_invite($1,'two@example.test')", [space])
}
describe.sequential('PostgreSQL migrations with isolated Auth fixtures', () => {
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('test.jwt',true)::jsonb $$;
      create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, created_at timestamptz default clock_timestamp());
      grant usage on schema auth to authenticated;
      create publication supabase_realtime;
    `)
    for (const [index, email] of ['one', 'two', 'three'].entries())
      await db.query("insert into auth.users values ($1,$2,now(),'{}')", [
        users[index],
        email + '@example.test',
      ])
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612010001_teamdesk.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612010002_email_entry.sql', import.meta.url),
        'utf8',
      ),
    )
    await asUser(0)
    space = await scalar("select public.create_workspace('Studio')")
    ticket = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id) values($1,'First',auth.uid()) returning id",
      [space],
    )
    await asUser(2)
    outside = await scalar("select public.create_workspace('Other')")
    await db.exec('reset role')
    await db.exec(
      await readFile(
        new URL(
          '../supabase/migrations/202612030001_profile_private_requests.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612040001_urgency_and_status.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612040002_workspace_codes.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(`
      create schema if not exists storage;
      create table storage.buckets (
        id text primary key,
        name text not null,
        public boolean default false,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
      create table storage.objects (
        id uuid primary key default gen_random_uuid(),
        owner uuid references auth.users(id),
        owner_id text,
        bucket_id text,
        name text
      );
      alter table storage.objects enable row level security;
      alter table storage.buckets enable row level security;
      grant usage on schema storage to authenticated;
    `)
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612040003_collaboration.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612060001_account_deletion.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612080001_multiple_assignees.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(await readFile(
      new URL('../supabase/migrations/202612100001_discussion_alerts.sql', import.meta.url), 'utf8',
    ))
  }, 30000)
  afterAll(async () => {
    await db?.close()
  })
  it('hides other spaces, snapshots, members and tickets', async () => {
    await asUser(2)
    expect(await scalar('select count(*)::int from public.workspaces')).toBe(1)
    expect(await scalar('select public.board_snapshot($1)', [space])).toBeNull()
    expect(await scalar('select count(*)::int from public.requests')).toBe(0)
    expect(await scalar('select count(*)::int from public.members')).toBe(1)
    await expect(
      db.query("insert into public.requests(workspace_id,title) values($1,'New')", [space]),
    ).rejects.toThrow()
    await expect(db.query("select public.issue_invite($1,'a@b.test')", [space])).rejects.toThrow()
  })
  it('upgrades existing requests as workspace-visible without changing them', async () => {
    await asUser(0)
    const prior = await scalar('select public.board_snapshot($1)', [space])
    expect(prior.requests[0]).toMatchObject({
      id: ticket,
      title: 'First',
      assignee_ids: [users[0]],
      is_private: false,
      is_urgent: false,
      due_on: null,
      version: 1,
    })
    expect(new Date(prior.requests[0].created_at).toISOString()).toBe(
      new Date(prior.requests[0].updated_at).toISOString(),
    )
    expect(
      prior.events.find((event: { request_id: string }) => event.request_id === ticket).changes,
    ).toEqual({
      latest: true,
    })
  })
  it('renames only the signed-in account across existing and future memberships', async () => {
    await asUser(0)
    const newSpace = await scalar("select public.create_workspace('Names')")
    const name = '产品负责人'
    await expect(db.query("select public.rename_my_display_name('   ')")).rejects.toThrow()
    await expect(
      db.query("select public.rename_my_display_name(repeat('字',41))"),
    ).rejects.toThrow()
    expect(await scalar('select public.rename_my_display_name($1)', ['  ' + name + '  '])).toBe(
      name,
    )
    const future = await scalar("select public.create_workspace('Later')")
    for (const id of [space, newSpace, future]) {
      const snapshot = await scalar('select public.board_snapshot($1)', [id])
      expect(
        snapshot.members.find((member: { user_id: string }) => member.user_id === users[0]),
      ).toMatchObject({ display_name: name, role: 'owner' })
    }
    await asUser(2)
    expect(
      await scalar('select display_name from public.members where workspace_id=$1', [outside]),
    ).toBe('three')
    await db.exec('reset role')
    expect(await scalar('select email from auth.users where id=$1', [users[0]])).toBe(
      'one@example.test',
    )
    await db.exec('set role anon')
    await expect(db.query("select public.rename_my_display_name('test')")).rejects.toThrow()
  })
  it('limits private reads and writes to participants, including archive and reassignment', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('Privacy')")
    for (const email of ['two@example.test', 'three@example.test'])
      await db.query('select public.invite_by_email($1,$2)', [team, email])
    for (const index of [1, 2]) {
      await asUser(index)
      await db.query('select public.claim_email_invitations()')
    }
    await asUser(1)
    await expect(
      db.query(
        "insert into public.requests(workspace_id,title,is_private) values($1,'empty',true)",
        [team],
      ),
    ).rejects.toThrow()
    const id = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id,is_private) values($1,'仅两人',$2,true) returning id",
      [team, users[2]],
    )
    await db.query('update public.requests set is_urgent=true where id=$1', [id])
    const snapshot = async () => (await scalar('select public.board_snapshot($1)', [team])).requests
    expect(await snapshot()).toHaveLength(1)
    await asUser(0)
    expect(await snapshot()).toEqual([])
    expect((await db.query('select * from public.requests where id=$1', [id])).rows).toHaveLength(0)
    expect(
      (
        await db.query('update public.requests set assignee_id=$1 where id=$2 returning id', [
          users[0],
          id,
        ])
      ).rows,
    ).toHaveLength(0)
    expect(
      (await db.query('delete from public.requests where id=$1 returning id', [id])).rows,
    ).toHaveLength(0)
    await asUser(2)
    expect((await snapshot())[0].is_urgent).toBe(true)
    await expect(
      db.query('update public.requests set is_urgent=false where id=$1', [id]),
    ).rejects.toThrow('只有提出人')
    for (const status of ['revision', 'review']) {
      await db.query('update public.requests set status=$2, is_urgent=true where id=$1', [
        id,
        status,
      ])
      await expect(
        db.query('update public.requests set archived=true where id=$1', [id]),
      ).rejects.toThrow()
    }
    await db.query("update public.requests set status='rejected', archived=true where id=$1", [id])
    expect((await snapshot())[0]).toMatchObject({ status: 'rejected', archived: true })
    await expect(
      db.query('update public.requests set is_private=false where id=$1', [id]),
    ).rejects.toThrow()
    await expect(
      db.query('update public.requests set assignee_id=$1 where id=$2', [users[0], id]),
    ).rejects.toThrow()
    await db.query("update public.requests set status='done', archived=true where id=$1", [id])
    await asUser(0)
    expect(await snapshot()).toEqual([])
    await asUser(1)
    await db.query('update public.requests set assignee_id=$1 where id=$2', [users[0], id])
    await asUser(0)
    expect((await snapshot())[0]).toMatchObject({ id, archived: true, is_private: true })
    await asUser(2)
    expect(await snapshot()).toEqual([])
    await asUser(1)
    await db.query('update public.requests set is_private=false where id=$1', [id])
    await asUser(2)
    expect((await snapshot())[0].is_private).toBe(false)
    await expect(
      db.query('update public.requests set is_private=true, assignee_id=$1 where id=$2', [
        users[2],
        id,
      ]),
    ).rejects.toThrow()
  })
  it('shares private requests, comments and files with every assigned member and revokes removed members', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('多人协作')")
    for (const email of ['two@example.test', 'three@example.test'])
      await db.query('select public.invite_by_email($1,$2)', [team, email])
    for (const who of [1, 2]) {
      await asUser(who)
      await db.query('select public.claim_email_invitations()')
    }
    await asUser(0)
    const id = await scalar(
      "insert into public.requests(workspace_id,title,assignee_ids,is_private,is_urgent) values($1,'共同审核',$2::uuid[],true,true) returning id",
      [team, [users[1], users[2], users[1]]],
    )
    await db.query('update public.requests set assignee_id=$2 where id=$1', [id, users[1]])
    await expect(
      db.query('update public.requests set assignee_id=null where id=$1', [id]),
    ).rejects.toThrow('多位处理人')
    const snapshot = async () => scalar('select public.board_snapshot($1)', [team])
    const fileId = await scalar(
      "insert into public.request_files(request_id,file_name,content_type,byte_size) values($1,'稿件.txt','text/plain',2) returning id",
      [id],
    )
    const path = team + '/' + id + '/' + fileId
    await db.query("insert into storage.objects(bucket_id,name) values('request-files',$1)", [path])
    for (const who of [1, 2]) {
      await asUser(who)
      expect((await snapshot()).requests).toMatchObject([
        { id, assignee_ids: [users[1], users[2]] },
      ])
      expect(await scalar('select count(*)::int from storage.objects where name=$1', [path])).toBe(
        1,
      )
      await db.query("insert into public.request_comments(request_id,body) values($1,'已读')", [id])
      await db.query("update public.requests set status='doing' where id=$1", [id])
      await expect(
        db.query('update public.requests set assignee_ids=$1::uuid[] where id=$2', [
          [users[who]],
          id,
        ]),
      ).rejects.toThrow('只有提出人')
    }
    await asUser(0)
    await expect(
      db.query(
        'update public.requests set assignee_ids=array[$1::uuid,gen_random_uuid()] where id=$2',
        [users[1], id],
      ),
    ).rejects.toThrow('已不可指派')
    await db.query('update public.requests set assignee_ids=$1::uuid[] where id=$2', [
      [users[1]],
      id,
    ])
    await asUser(2)
    const hidden = await snapshot()
    for (const key of ['requests', 'events', 'attachments', 'comments'])
      expect(hidden[key]).toEqual([])
    expect(await scalar('select count(*)::int from storage.objects where name=$1', [path])).toBe(0)
    await asUser(1)
    const kept = await snapshot()
    expect(kept.comments).toHaveLength(2)
    expect(kept.events[0].changes.assignee_ids).toEqual({
      from: [users[1], users[2]],
      to: [users[1]],
    })
    await asUser(0)
    await db.query('select public.remove_member($1,$2)', [team, users[2]])
    await expect(
      db.query('update public.requests set assignee_ids=$1::uuid[] where id=$2', [
        users.slice(1),
        id,
      ]),
    ).rejects.toThrow('已不可指派')
  })
  it('counts visible activity once and records only displayed comments for the signed-in reader', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('讨论提醒')")
    for (const email of ['two@example.test', 'three@example.test'])
      await db.query('select public.invite_by_email($1,$2)', [team, email])
    for (const who of [1, 2]) {
      await asUser(who)
      await db.query('select public.claim_email_invitations()')
    }
    const snapshot = async (): Promise<Board> => scalar('select public.board_snapshot($1)', [team])
    const read = (request: string, seen: string[]) =>
      db.query('select public.read_discussion($1,$2::uuid[])', [request, seen])
    await asUser(0)
    const initial = await snapshot()
    const id = await scalar(
      "insert into public.requests(workspace_id,title,assignee_ids,is_private,is_urgent) values($1,'提醒',$2::uuid[],true,true) returning id",
      [team, [users[1]]],
    )
    await db.query("update public.requests set status='doing' where id=$1", [id])
    await db.query("update public.requests set title='新标题' where id=$1", [id])
    const comment = (body: string) => scalar('insert into public.request_comments(request_id,body) values($1,$2) returning id', [id, body])
    const first = await comment('第一条')
    const second = await comment('第二条')
    const published = await snapshot()
    expect(newActivityCount(initial, published)).toBe(4)
    expect(newActivityCount(emptyBoard(), published)).toBe(0)
    expect(newActivityCount(published, published)).toBe(0)
    expect(published.comments.every((c) => !c.unread)).toBe(true)
    await asUser(2)
    expect((await snapshot()).comments).toHaveLength(0)
    expect(newActivityCount(initial, await snapshot())).toBe(0)
    await read(id, [first, second])
    await asUser(1)
    expect((await snapshot()).comments.map((c) => c.unread)).toEqual([true, true])
    await read(id, [first, first])
    const partial = await snapshot()
    expect(partial.comments.find((c) => c.id === first)?.unread).toBe(false)
    expect(partial.comments.find((c) => c.id === second)?.unread).toBe(true)
    expect(newActivityCount(published, partial)).toBe(0)
    expect(partial.requests[0].version).toBe(published.requests[0].version)
    await read(id, [first])
    expect((await snapshot()).activity_revision).toBe(partial.activity_revision)
    await asUser(0)
    await db.query('update public.requests set assignee_ids=$2::uuid[] where id=$1', [id, users.slice(1)])
    await asUser(2)
    expect((await snapshot()).comments.map((c) => c.unread)).toEqual([true, true])
    await read(id, [second])
    await asUser(1)
    expect((await snapshot()).comments.find((c) => c.id === second)?.unread).toBe(true)
    await read(id, [second])
    expect((await snapshot()).comments.every((c) => !c.unread)).toBe(true)
  })
  it('binds invitations to a verified email and consumes them once', async () => {
    await asUser(0)
    const token = await invite()
    await asUser(2)
    await expect(db.query('select public.accept_invite($1)', [token])).rejects.toThrow()
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=null where id=$1', [users[1]])
    await asUser(1)
    await expect(db.query('select public.accept_invite($1)', [token])).rejects.toThrow()
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=now() where id=$1', [users[1]])
    await asUser(1)
    expect(await scalar('select public.accept_invite($1)', [token])).toBe(space)
    await expect(db.query('select public.accept_invite($1)', [token])).rejects.toThrow()
    await expect(invite()).rejects.toThrow()
    await expect(db.query("update public.members set role='owner'")).rejects.toThrow()
  })
  it('rejects expired invitations and direct invite reads', async () => {
    await asUser(0)
    const token = await invite()
    await db.exec(
      "reset role; update teamdesk_private.invites set expires_at=now()-interval '1 minute'",
    )
    await asUser(1)
    await expect(db.query('select public.accept_invite($1)', [token])).rejects.toThrow()
    await expect(db.query('select * from teamdesk_private.invites')).rejects.toThrow()
  })
  it('enforces workspace assignments, immutable ownership and archive state', async () => {
    await asUser(1)
    for (const [field, value] of [
      ['assignee_id', users[2]],
      ['author_id', users[1]],
      ['workspace_id', outside],
      ['archived', true],
    ])
      await expect(
        db.query('update public.requests set ' + field + '=$1 where id=$2', [value, ticket]),
      ).rejects.toThrow()
    expect(
      (await db.query('delete from public.requests where id=$1 returning id', [ticket])).rows,
    ).toHaveLength(0)
  })
  it('supports collaborative updates, conflict checks and revision-based sync including deletes', async () => {
    await asUser(1)
    const revision = Number(
      await scalar('select revision from public.workspaces where id=$1', [space]),
    )
    const sql =
      "update public.requests set status='done',archived=true,assignee_id=$1 where id=$2 and version=1 returning version"
    expect(await scalar(sql, [users[1], ticket])).toBe(2)
    expect((await db.query(sql, [users[1], ticket])).rows).toHaveLength(0)
    const board = await scalar('select public.board_snapshot($1)', [space])
    expect(board.members).toHaveLength(2)
    expect(board.requests[0]).toMatchObject({
      author_id: users[0],
      updated_by: users[1],
      archived: true,
    })
    await asUser(0)
    expect(await scalar('delete from public.requests where id=$1 returning id', [ticket])).toBe(
      ticket,
    )
    expect(
      Number(await scalar('select revision from public.workspaces where id=$1', [space])),
    ).toBe(revision + 2)
  })
  it('shares one expiring invitation among members and admits only verified accounts as members', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('Code sharing')")
    const fetchCode = () => scalar('select public.workspace_invite_code($1)', [team])
    const redeem = (code: string) => scalar('select public.accept_invite($1)', [code])
    const first = await fetchCode()
    expect(first.code).toMatch(/^TD-[A-F0-9]{20}$/)
    await asUser(1)
    await expect(fetchCode()).rejects.toThrow('仅当前空间')
    await expect(db.query('select * from teamdesk_private.workspace_codes')).rejects.toThrow()
    expect(await redeem(first.code.toLowerCase())).toBe(team)
    expect((await fetchCode()).code).toEqual(first.code)
    expect(await redeem(first.code)).toBe(team)
    await asUser(2)
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=null where id=$1', [users[2]])
    await asUser(2)
    await expect(redeem(first.code)).rejects.toThrow('已验证')
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=now() where id=$1', [users[2]])
    await db.query(
      "update teamdesk_private.workspace_codes set expires_at=now()-interval '1 minute' where workspace_id=$1",
      [team],
    )
    await asUser(2)
    await expect(redeem(first.code)).rejects.toThrow('过期')
    await asUser(1)
    const next = await fetchCode()
    expect(next.code).not.toBe(first.code)
    await asUser(2)
    expect(await redeem(next.code)).toBe(team)
    expect(
      await scalar('select role from public.members where workspace_id=$1 and user_id=$2', [
        team,
        users[2],
      ]),
    ).toBe('member')
    await db.exec('reset role;set role anon')
    await expect(fetchCode()).rejects.toThrow()
    await expect(redeem(next.code)).rejects.toThrow()
  })
  it('denies anonymous access and direct workspace creation', async () => {
    await db.exec('reset role;set role anon')
    await expect(db.query('select * from public.requests')).rejects.toThrow()
    await expect(db.query("select public.create_workspace('Anon')")).rejects.toThrow()
    await asUser(1)
    await expect(db.query("insert into public.workspaces(name) values('Other')")).rejects.toThrow()
  })
  it('only automatically admits the verified recipient of an owner-issued email invitation', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('Email team')")
    const claim = 'select * from public.claim_email_invitations()'
    const inviteEmail = "select public.invite_by_email($1,' TWO@example.test ')"
    await db.query(inviteEmail, [team])
    await db.query(inviteEmail, [team])
    await asUser(2)
    expect((await db.query(claim)).rows).toHaveLength(0)
    expect(await scalar('select public.board_snapshot($1)', [team])).toBeNull()
    await expect(db.query(inviteEmail, [team])).rejects.toThrow()
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=null where id=$1', [users[1]])
    await asUser(1)
    expect((await db.query(claim)).rows).toHaveLength(0)
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=now() where id=$1', [users[1]])
    await asUser(1)
    expect(await scalar(claim)).toBe(team)
    expect((await db.query(claim)).rows).toHaveLength(0)
    expect(
      await scalar('select role from public.members where workspace_id=$1 and user_id=$2', [
        team,
        users[1],
      ]),
    ).toBe('member')
    await expect(db.query(inviteEmail, [team])).rejects.toThrow()
    await expect(db.query('select * from teamdesk_private.email_invitations')).rejects.toThrow()
  })
  it('preserves code-based invitations, expiry and anonymous access boundaries', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('Expiry')")
    const token = await scalar("select public.issue_invite($1,'three@example.test')", [team])
    await db.query("select public.invite_by_email($1,'three@example.test')", [team])
    await db.exec(
      "reset role; update teamdesk_private.email_invitations set expires_at=now()-interval '1 hour'",
    )
    await asUser(2)
    expect((await db.query('select * from public.claim_email_invitations()')).rows).toHaveLength(0)
    expect(await scalar('select public.accept_invite($1)', [token])).toBe(team)
    await db.exec('reset role;set role anon')
    await expect(db.query('select public.claim_email_invitations()')).rejects.toThrow()
    await expect(
      db.query("select public.invite_by_email($1,'two@example.test')", [team]),
    ).rejects.toThrow()
  })
  it('records dates and history, keeps requests when members leave, and hides private discussion', async () => {
    await asUser(0)
    const team = await scalar("select public.create_workspace('Collaboration')")
    const currentCode = () => scalar('select public.workspace_invite_code($1)', [team])
    const first = await currentCode()
    await asUser(1)
    expect(await scalar('select public.accept_invite($1)', [first.code])).toBe(team)
    await asUser(0)
    await db.query("select public.invite_by_email($1,'three@example.test')", [team])
    await asUser(2)
    expect(await scalar('select public.claim_email_invitations()')).toBe(team)
    await asUser(1)
    const shared = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id,due_on) values($1,'带截止日期',$2,'2026-12-20') returning id",
      [team, users[2]],
    )
    const secret = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id,is_private) values($1,'私下备注',$2,true) returning id",
      [team, users[2]],
    )
    expect(
      (await scalar('select changes from public.request_events where request_id=$1', [shared]))
        .created,
    ).toBe(true)
    await db.query(
      "insert into public.request_comments(request_id,body) values($1,'只有两人可见')",
      [secret],
    )
    await expect(
      db.query("insert into public.request_comments(request_id,body) values($1,'   ')", [secret]),
    ).rejects.toThrow('备注')
    const file = await scalar(
      "insert into public.request_files(request_id,file_name,content_type,byte_size) values($1,'说明.txt','text/plain',12) returning id",
      [secret],
    )
    const path = `${team}/${secret}/${file}`
    await db.query("insert into storage.objects(bucket_id,name) values('request-files',$1)", [path])
    await expect(
      db.query(
        "insert into public.request_files(request_id,file_name,content_type,byte_size) values($1,'过大.pdf','application/pdf',10485761)",
        [secret],
      ),
    ).rejects.toThrow('10 MB')
    await asUser(2)
    await db.query("update public.requests set status='doing' where id=$1", [shared])
    expect(
      await scalar(
        'select changes from public.request_events where request_id=$1 order by version desc limit 1',
        [shared],
      ),
    ).toMatchObject({ status: { to: 'doing' } })
    await expect(
      db.query("update public.requests set due_on='2026-12-21' where id=$1", [shared]),
    ).rejects.toThrow('只有提出人')
    expect(
      await scalar('select body from public.request_comments where request_id=$1', [secret]),
    ).toBe('只有两人可见')
    expect(
      (await db.query('select name from storage.objects where name=$1', [path])).rows,
    ).toHaveLength(1)
    await asUser(0)
    expect(
      await scalar('select count(*)::int from public.request_comments where request_id=$1', [
        secret,
      ]),
    ).toBe(0)
    expect(
      (await db.query('select name from storage.objects where name=$1', [path])).rows,
    ).toHaveLength(0)
    await expect(
      db.query("insert into public.request_comments(request_id,body) values($1,'不能看')", [
        secret,
      ]),
    ).rejects.toThrow()
    await expect(db.query('select public.leave_workspace($1)', [team])).rejects.toThrow('所有权')
    await asUser(1)
    await expect(db.query('select public.rotate_workspace_code($1)', [team])).rejects.toThrow(
      '仅空间所有者',
    )
    await asUser(0)
    const rotated = await scalar('select public.rotate_workspace_code($1)', [team])
    expect(rotated.code).not.toBe(first.code)
    await db.query('select public.remove_member($1,$2)', [team, users[2]])
    await asUser(2)
    expect(await scalar('select public.board_snapshot($1)', [team])).toBeNull()
    await expect(scalar('select public.accept_invite($1)', [rotated.code])).rejects.toThrow()
    await asUser(1)
    const kept = await scalar('select public.board_snapshot($1)', [team])
    expect(kept.requests.find((item: { id: string }) => item.id === shared)).toMatchObject({
      assignee_id: users[2],
      due_on: '2026-12-20',
    })
    expect(
      kept.members.find((member: { user_id: string }) => member.user_id === users[2]).left_at,
    ).toBeTruthy()
    expect(
      kept.comments.find((item: { request_id: string }) => item.request_id === secret).body,
    ).toBe('只有两人可见')
    await asUser(0)
    await db.query('select public.transfer_ownership($1,$2)', [team, users[1]])
    await db.query('select public.leave_workspace($1)', [team])
    await asUser(1)
    const after = await scalar('select public.board_snapshot($1)', [team])
    expect(after.requests.find((item: { id: string }) => item.id === shared).title).toBe(
      '带截止日期',
    )
    expect(
      after.members.find((member: { user_id: string }) => member.user_id === users[1]).role,
    ).toBe('owner')
    expect(
      after.members.find((member: { user_id: string }) => member.user_id === users[0]).left_at,
    ).toBeTruthy()
    const renewed = await currentCode()
    await asUser(2)
    expect(await scalar('select public.accept_invite($1)', [renewed.code])).toBe(team)
    expect(
      await scalar(
        'select left_at is null from public.members where workspace_id=$1 and user_id=$2',
        [team, users[2]],
      ),
    ).toBe(true)
    await asUser(1)
    await db.query('delete from public.request_files where id=$1', [file])
    expect(
      (await db.query('select 1 from storage.objects where name=$1', [path])).rows,
    ).toHaveLength(0)
  })
  it('permanently closes only the reconfirmed account, atomically preserving private team history', async () => {
    const target = '20000000-0000-4000-a000-000000000001'
    const email = 'closure@example.test'
    async function loginAs(id: string, sessionId: string, method = 'password') {
      await db.exec('reset role; set role authenticated')
      await db.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)", [
        id,
        JSON.stringify({ session_id: sessionId, amr: [{ method }] }),
      ])
    }
    async function makeSession(id: string) {
      await db.exec('reset role')
      return scalar('insert into auth.sessions(user_id) values ($1) returning id', [id])
    }
    const finish = (key: string) => db.query('select public.delete_my_account($1)', [key])
    await db.exec('reset role')
    await db.query("insert into auth.users values ($1,$2,now(),'{}')", [target, email])
    await db.query(
      "insert into public.members(workspace_id,user_id,display_name,role,left_at) values($1,$2,'旧名字','member',now())",
      [outside, target],
    )
    const first = await makeSession(target)
    const earlier = await makeSession(target)
    const ownerSession = await makeSession(users[0])
    await loginAs(target, first)
    const team = await scalar("select public.create_workspace('注销测试')")
    await expect(scalar('select public.begin_account_deletion()')).rejects.toThrow('注销测试')
    await db.exec('reset role')
    for (const id of [users[0], users[1]])
      await db.query(
        "insert into public.members(workspace_id,user_id,display_name,role) values($1,$2,'同事','member')",
        [team, id],
      )
    await loginAs(target, first)
    await db.query('select public.transfer_ownership($1,$2)', [team, users[0]])
    const other = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id) values($1,'保留我的需求',$2) returning id",
      [team, target],
    )
    const closed = await scalar(
      "insert into public.requests(workspace_id,title,assignee_id,status) values($1,'已完成',$2,'done') returning id",
      [team, target],
    )
    await db.query(
      "insert into public.request_comments(request_id,body) values($1,'保留我的评论')",
      [other],
    )
    const file = await scalar(
      "insert into public.request_files(request_id,file_name,content_type,byte_size) values($1,'doc.txt','text/plain',3) returning id",
      [other],
    )
    await asUser(0)
    const secret = await scalar(
      "insert into public.requests(workspace_id,title,is_private,assignee_id) values($1,'保密',true,$2) returning id",
      [team, target],
    )
    const joint = await scalar(
      "insert into public.requests(workspace_id,title,is_private,assignee_ids) values($1,'共同保密',true,$2::uuid[]) returning id",
      [team, [users[1], target]],
    )
    const previousCode = (await scalar('select public.workspace_invite_code($1)', [team])).code
    await db.query('select public.invite_by_email($1,$2)', [team, email])
    await db.exec('reset role')
    await db.query(
      "insert into storage.objects(bucket_id,name,owner,owner_id) values('request-files',$1,$2,$3),('external','other',$2,$3)",
      [team + '/' + other + '/' + file, target, target],
    )
    await loginAs(target, first)
    const key = await scalar('select public.begin_account_deletion()')
    await expect(finish(key)).rejects.toThrow('密码确认')
    await loginAs(target, earlier)
    await expect(finish(key)).rejects.toThrow('密码确认')
    await loginAs(users[0], ownerSession)
    await expect(finish(key)).rejects.toThrow('密码确认')
    const fresh = await makeSession(target)
    await loginAs(target, fresh, 'otp')
    await expect(finish(key)).rejects.toThrow('密码确认')
    await loginAs(target, fresh)
    await expect(finish(key)).rejects.toThrow('其他存储桶')
    await db.exec('reset role')
    expect(
      await scalar('select left_at from public.members where workspace_id=$1 and user_id=$2', [
        team,
        target,
      ]),
    ).toBeNull()
    expect(await scalar('select assignee_id from public.requests where id=$1', [secret])).toBe(
      target,
    )
    await db.query("delete from storage.objects where bucket_id='external'")
    await asUser(0)
    await db.query('select public.transfer_ownership($1,$2)', [team, target])
    await loginAs(target, fresh)
    await expect(finish(key)).rejects.toThrow('所有权')
    await db.query('select public.transfer_ownership($1,$2)', [team, users[0]])
    await finish(key)
    expect(await scalar('select public.board_snapshot($1)', [team])).toBeNull()
    await db.exec('reset role')
    expect(
      await scalar('select display_name from public.members where workspace_id=$1 and user_id=$2', [
        outside,
        target,
      ]),
    ).toBe('已注销成员')
    expect(await scalar('select count(*)::int from auth.users where id=$1', [target])).toBe(0)
    expect(await scalar('select count(*)::int from auth.sessions where user_id=$1', [target])).toBe(
      0,
    )
    expect(
      await scalar(
        'select count(*)::int from teamdesk_private.account_deletion_challenges where user_id=$1',
        [target],
      ),
    ).toBe(0)
    expect(
      await scalar('select count(*)::int from teamdesk_private.email_invitations where email=$1', [
        email,
      ]),
    ).toBe(0)
    expect(
      (
        await db.query('select owner,owner_id from storage.objects where name=$1', [
          team + '/' + other + '/' + file,
        ])
      ).rows,
    ).toEqual([{ owner: null, owner_id: null }])
    await asUser(0)
    const board = await scalar('select public.board_snapshot($1)', [team])
    expect(board.members.find((m: any) => m.user_id === target)).toMatchObject({
      display_name: '已注销成员',
      live_account_id: null,
    })
    expect(board.requests.find((r: any) => r.id === secret)).toMatchObject({
      is_private: true,
      assignee_id: null,
    })
    expect(board.requests.find((r: any) => r.id === joint)).toMatchObject({
      assignee_ids: [users[1]],
      assignee_id: users[1],
      released_private_assignment: false,
      is_private: true,
    })
    expect(board.requests.find((r: any) => r.id === closed).assignee_id).toBe(target)
    expect(board.requests.find((r: any) => r.id === other)).toMatchObject({
      author_id: target,
      assignee_id: null,
    })
    expect(board.comments[0]).toMatchObject({ author_name: '已注销成员', body: '保留我的评论' })
    expect(board.attachments[0].author_name).toBe('已注销成员')
    expect(
      board.events
        .filter((e: any) => e.actor_id === target)
        .every((e: any) => e.actor_name === '已注销成员'),
    ).toBe(true)
    expect((await scalar('select public.workspace_invite_code($1)', [team])).code).not.toBe(
      previousCode,
    )
    await expect(
      db.query('update public.requests set assignee_id=$1 where id=$2', [target, secret]),
    ).rejects.toThrow('已不可指派')
    await asUser(1)
    expect(await scalar('select count(*)::int from public.requests where id=$1', [secret])).toBe(0)
    await asUser(0)
    await db.query('update public.requests set assignee_id=$1 where id=$2', [users[1], secret])
    await expect(
      db.query('update public.requests set assignee_id=null where id=$1', [secret]),
    ).rejects.toThrow()
    await db.exec('reset role')
    const replacement = await scalar(
      "insert into auth.users values(gen_random_uuid(),$1,now(),'{}') returning id",
      [email],
    )
    await loginAs(replacement, await makeSession(replacement))
    expect((await db.query('select public.claim_email_invitations()')).rows).toHaveLength(0)
    expect(await scalar('select public.board_snapshot($1)', [team])).toBeNull()
    await db.exec('reset role; set role anon')
    await expect(finish(key)).rejects.toThrow('permission denied')
  })
})
