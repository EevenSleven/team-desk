import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { emptyBoard } from '../src/domain'
import { useDesk } from '../src/store'

let available: string[]
let invitations: string[]
const snapshots = vi.fn()

vi.mock('../src/desktop', () => ({ announce: vi.fn(), signalActivities: vi.fn() }))
vi.mock('../src/cloud', () => ({
  configError: '',
  cloud: {
    from: () => ({
      select: () => ({
        order: () => ({ order: () => ({ data: available.map((id) => ({ id, name: id })) }) }),
      }),
    }),
    rpc: (method: string, args: { space: string }) => {
      if (method === 'claim_email_invitations') return { data: invitations }
      if (method === 'board_snapshot') {
        snapshots(args.space)
        return { data: emptyBoard() }
      }
      throw new Error(method)
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: vi.fn(),
  },
}))

beforeEach(() => {
  available = ['first', 'second', 'third']
  invitations = []
  snapshots.mockClear()
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  vi.stubGlobal('navigator', { onLine: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function open(user = 'alice') {
  const desk = useDesk(createPinia())
  desk.user = user
  await desk.loadSpaces()
  return desk
}

it('重新启动时只加载上次选择的空间，换账号互不影响', async () => {
  const alice = await open()
  await alice.selectSpace('second')
  const bob = await open('bob')
  expect(bob.active).toBe('first')
  await bob.selectSpace('third')
  available = ['new', 'third', 'second', 'first']
  snapshots.mockClear()
  expect((await open()).active).toBe('second')
  expect((await open('bob')).active).toBe('third')
  expect(snapshots.mock.calls).toEqual([['second'], ['third']])
})

it('首次登录可进入受邀空间，自动领取邀请不覆盖记忆，主动加入优先', async () => {
  invitations = ['second']
  expect((await open()).active).toBe('second')
  invitations = ['third']
  const desk = await open()
  expect(desk.active).toBe('second')
  await desk.loadSpaces('third')
  invitations = []
  expect((await open()).active).toBe('third')
})

it('失去权限时只进入可访问的空间，空间清空后不保留失效选择', async () => {
  const desk = await open()
  await desk.selectSpace('second')
  available = ['first', 'third']
  snapshots.mockClear()
  expect((await open()).active).toBe('first')
  expect(snapshots.mock.calls).toEqual([['first']])
  available = []
  expect((await open()).active).toBe('')
  available = ['third', 'first', 'second']
  expect((await open()).active).toBe('third')
})

it('本机存储不可用时仍能正常启动和切换', async () => {
  vi.stubGlobal('localStorage', {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  })
  const desk = await open()
  expect(desk.active).toBe('first')
  await desk.selectSpace('second')
  expect(desk.active).toBe('second')
  expect(desk.ready).toBe(true)
})
