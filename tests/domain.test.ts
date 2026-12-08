import { it, expect } from 'vitest'
import {
  attention,
  attentionSummary,
  describeEvent,
  diffTicket,
  grouped,
  isOverdue,
  validateAttachment,
  validateComment,
  validateDraft,
  visible,
  showUrgentLight,
  type Draft,
  type HistoryEvent,
  type Member,
  type Ticket,
} from '../src/domain'
import { parseRecovery, recoveryMailError } from '../src/recovery'
const base: Draft = {
  title: '设计清单',
  description: '例会',
  assignee_ids: [],
  status: 'todo',
  is_private: false,
  is_urgent: false,
  due_on: null,
}
const row: Ticket = {
  ...base,
  id: '1',
  workspace_id: 's',
  author_id: 'me',
  version: 1,
  updated_by: 'me',
  updated_at: '2026-12-02T00:00:00.000Z',
  created_at: '2026-12-01T00:00:00.000Z',
  archived: false,
}
const rows = [
  row,
  { ...row, id: '2', author_id: 'pal', assignee_ids: ['me'] },
  { ...row, id: '3', author_id: 'pal' },
  { ...row, id: '4', status: 'done', archived: true },
] as Ticket[]
const members: Member[] = [
  { user_id: 'me', display_name: '同名', role: 'owner' },
  { user_id: 'pal', display_name: '同名', role: 'member' },
]
it('我的按提出或处理取并集，归档单列', () => {
  expect(visible(rows, 'mine', 'me').map((item) => item.id)).toEqual(['1', '2'])
  expect(visible(rows, 'all', 'me')).toHaveLength(3)
  expect(visible(rows, 'archive', 'me')).toEqual([rows[3]])
})
it('按提出人账号分组，搜索包含描述', () => {
  expect(
    grouped(visible(rows, 'all', 'me', '例会'), members, false, 'author').map(
      (group) => group.rows.length,
    ),
  ).toEqual([1, 2])
  expect(visible(rows, 'all', 'me', '无匹配')).toHaveLength(0)
  expect(grouped([row], members, true).map((group) => group.rows.length)).toEqual([1, 0])
})
it('验证标题与描述边界', () => {
  expect(() => validateDraft({ ...base, title: '  ' })).toThrow()
  expect(() => validateDraft({ ...base, description: '字'.repeat(4001) })).toThrow()
  expect(validateDraft({ ...base, title: '  需求  ' }).title).toBe('需求')
  expect(validateDraft({ ...base, due_on: '2026-12-31' }).due_on).toBe('2026-12-31')
  expect(validateDraft({ ...base, due_on: '  ' }).due_on).toBeNull()
  expect(() => validateDraft({ ...base, due_on: '明天' })).toThrow('截止日期')
  expect(validateComment('  备注  ')).toBe('备注')
  expect(() => validateComment('   ')).toThrow()
  expect(validateAttachment({ name: '资料/说明.PDF', size: 20, type: '' })).toMatchObject({
    file_name: '说明.PDF',
    content_type: 'application/pdf',
    byte_size: 20,
  })
  expect(() => validateAttachment({ name: '脚本.exe', size: 20, type: '' })).toThrow('常见文档')
  expect(() =>
    validateAttachment({ name: '大图.png', size: 10 * 1024 * 1024 + 1, type: '' }),
  ).toThrow('10 MB')
})
it('按状态、处理人和紧急程度筛选，并可切换分组', () => {
  const urgent = { ...rows[0], id: '9', is_urgent: true, assignee_ids: ['pal'] }
  expect(
    visible([...rows, urgent], 'all', 'me', '', { status: 'todo' }).map((item) => item.id),
  ).toEqual(['1', '2', '3', '9'])
  expect(visible(rows, 'all', 'me', '', { assignee: 'me' }).map((item) => item.id)).toEqual(['2'])
  expect(visible(rows, 'all', 'me', '', { assignee: 'none' }).map((item) => item.id)).toEqual([
    '1',
    '3',
  ])
  expect(
    visible([...rows, urgent], 'all', 'me', '', { urgent: true }).map((item) => item.id),
  ).toEqual(['9'])
  expect(
    grouped(visible(rows, 'all', 'me'), members, false, 'assignee').map(
      (group) => group.rows.length,
    ),
  ).toEqual([1, 2])
  expect(
    grouped(visible(rows, 'all', 'me'), members, true, 'status').map((group) => group.title),
  ).toEqual(['待处理'])
})
it('逾期与变更说明不依赖紧急红灯', () => {
  expect(isOverdue({ ...row, due_on: '2020-01-01' }, '2026-12-04')).toBe(true)
  expect(isOverdue({ ...row, due_on: '2026-12-04' }, '2026-12-04')).toBe(false)
  expect(isOverdue({ ...row, due_on: '2020-01-01', status: 'done' }, '2026-12-04')).toBe(false)
  expect(isOverdue({ ...row, due_on: '2020-01-01', is_urgent: false }, '2026-12-04')).toBe(true)
  const event = {
    id: 'e',
    request_id: '1',
    workspace_id: 's',
    version: 2,
    actor_id: 'pal',
    actor_name: '陈予',
    changed_at: '2026-12-03T00:00:00.000Z',
    changes: {},
  } satisfies HistoryEvent
  expect(describeEvent({ ...event, changes: { latest: true } }, () => '待指派')).toContain(
    '更早的修改没有留存',
  )
  expect(describeEvent({ ...event, changes: { status: { to: 'doing' } } }, () => '陈予')).toBe(
    '状态改为进行中',
  )
  expect(
    describeEvent({ ...event, changes: { due_on: { to: '2026-12-20' } } }, () => '待指派'),
  ).toBe('截止日期改为12月20日')
  expect(
    describeEvent(
      { ...event, changes: diffTicket(row, { ...row, is_urgent: true, archived: false }) },
      () => '待指派',
    ),
  ).toBe('标为紧急')
})
it('只通知别人的新建、状态、指派和紧急更新', () => {
  const other = { ...row, updated_by: 'pal' }
  expect(attention(undefined, other, 'me')).toBe(true)
  expect(attention(row, { ...other, status: 'doing' }, 'me')).toBe(true)
  expect(attention(row, { ...row, status: 'doing' }, 'me')).toBe(false)
  expect(attention(row, { ...other, assignee_ids: ['me'], version: 2 }, 'me')).toBe(true)
  expect(attentionSummary(row, { ...other, assignee_ids: ['me'], version: 2 }, 'me')).toBe(
    '指派给你 · 设计清单',
  )
  const urgent = { ...row, is_urgent: true, assignee_ids: ['me'], version: 1 }
  expect(attention(urgent, { ...urgent, version: 2, updated_by: 'pal', title: '改过' }, 'me')).toBe(
    true,
  )
  expect(attentionSummary(urgent, { ...urgent, version: 2, updated_by: 'pal' }, 'me')).toContain(
    '紧急需求',
  )
  expect(attention(row, { ...other, title: '别的标题', version: 2 }, 'me')).toBe(false)
})
it('解析重置链接，并在发信失败时说明邮件没有发出', () => {
  expect(parseRecovery(' https://example.test/auth/v1/verify?token=abc&type=recovery ')).toEqual({
    token_hash: 'abc',
  })
  expect(parseRecovery('https://app.test/?code=pkce-code')).toEqual({ code: 'pkce-code' })
  expect(parseRecovery('https://app.test/#access_token=a&refresh_token=b')).toEqual({
    access_token: 'a',
    refresh_token: 'b',
  })
  expect(parseRecovery('123456')).toEqual({ otp: '123456' })
  expect(parseRecovery('不是链接')).toBeNull()
  expect(
    recoveryMailError({
      code: 'unexpected_failure',
      message: 'Error sending recovery email',
      status: 500,
    }),
  ).toContain('没有发出')
  expect(
    recoveryMailError({ code: 'over_email_send_rate_limit', message: 'rate limit' }),
  ).toContain('频繁')
})

it('成员清单以账号取提出与指派的并集，并在分组前排除第三人的私密需求', () => {
  const mine = { ...row, assignee_ids: ['me'] }
  const shared = { ...rows[1], is_private: true }
  const unassigned = rows[2]
  const unrelated = {
    ...row,
    id: 'secret',
    author_id: 'pal',
    assignee_ids: ['third'],
    is_private: true,
  }
  const input = [mine, shared, unassigned, unrelated]
  const list = (viewer: string) =>
    grouped(visible(input, 'all', viewer), members).map((g) => g.rows)
  expect(list('me')).toEqual([
    [mine, shared],
    [shared, unassigned],
  ])
  expect(list('third')).toEqual([[mine], [unassigned, unrelated]])
  expect(visible(input, 'all', 'me')).toHaveLength(3)
})

it('每位处理人都能找到同一私密需求并接收紧急提醒，提出人兼任时只列一次', () => {
  const shared = { ...row, is_private: true, is_urgent: true, assignee_ids: ['me', 'pal'] }
  for (const id of shared.assignee_ids) {
    expect(visible([shared], 'mine', id, '', { assignee: id, urgent: true })).toEqual([shared])
    expect(showUrgentLight(shared, id)).toBe(true)
  }
  expect(visible([shared], 'all', 'other')).toEqual([])
  expect(grouped([shared], members).map((g) => g.rows)).toEqual([[shared], [shared]])
  expect(grouped([shared], members, false, 'assignee').map((g) => g.rows)).toEqual([
    [shared],
    [shared],
  ])
  expect(attention(row, { ...shared, updated_by: 'me' }, 'pal')).toBe(true)
})
