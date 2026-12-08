import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const url = 'http://127.0.0.1:54321'
const key = process.env.TEAMDESK_LOCAL_KEY
if (!key) throw Error('请设置本机 Supabase 的 TEAMDESK_LOCAL_KEY')
const runId = randomUUID()
const clients = []
async function account(label) {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  clients.push(client)
  const email = label + '-' + runId + '@example.test'
  const { data, error } = await client.auth.signUp({
    email,
    password: randomUUID(),
    options: { data: { display_name: label } },
  })
  if (error) throw error
  assert.ok(data.session, '本机测试实例需启用自动确认邮箱')
  return { client, email, id: data.user.id }
}
function checked(result) {
  if (result.error) throw result.error
  return result.data
}
try {
  const owner = await account('owner'),
    peer = await account('member'),
    outsider = await account('outside')
  const space = checked(
    await owner.client.rpc('create_workspace', { space_name: '集成测试 ' + runId }),
  )
  const invitation = checked(
    await owner.client.rpc('issue_invite', { space, recipient: peer.email }),
  )
  checked(await peer.client.rpc('accept_invite', { invitation }))
  assert.equal(checked(await outsider.client.rpc('board_snapshot', { space })), null)
  let received
  const change = new Promise((resolve) => {
    received = resolve
  })
  const channel = peer.client.channel('check-' + space).on(
    'postgres_changes',
    {
      event: 'UPDATE',
      schema: 'public',
      table: 'workspaces',
      filter: 'id=eq.' + space,
    },
    received,
  )
  async function bounded(promise, label) {
    let timer
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error(label + ' 超时')), 15000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  await bounded(
    new Promise((resolve, reject) =>
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(Error(status))
      }),
    ),
    'Realtime 订阅',
  )
  const row = checked(
    await owner.client
      .from('requests')
      .insert({ workspace_id: space, title: '集成验证', assignee_ids: [owner.id, peer.id], is_private: true })
      .select()
      .single(),
  )
  await bounded(change, '收到另一账号的变更')
  const snapshot = checked(await peer.client.rpc('board_snapshot', { space }))
  assert.equal(snapshot.requests[0].id, row.id)
  assert.deepEqual(snapshot.requests[0].assignee_ids, [owner.id, peer.id])
  checked(
    await peer.client
      .from('requests')
      .update({ status: 'done', archived: true })
      .eq('id', row.id)
      .select()
      .single(),
  )
  checked(await owner.client.from('requests').delete().eq('id', row.id).select().single())
  assert.equal(checked(await peer.client.rpc('board_snapshot', { space })).requests.length, 0)
  console.log('本机 Auth、邀请码、空间隔离、Realtime 和需求读写通过')
} finally {
  for (const client of clients) {
    await client.removeAllChannels()
    await client.auth.signOut({ scope: 'local' })
  }
}
