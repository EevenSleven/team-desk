import { readFile } from 'node:fs/promises'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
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
      "insert into public.requests(workspace_id,title) values($1,'First') returning id",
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
      is_private: false,
      is_urgent: false,
      version: 1,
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
})
