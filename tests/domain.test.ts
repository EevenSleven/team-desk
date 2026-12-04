import { it, expect } from 'vitest'
import {
  grouped,
  visible,
  validateDraft,
  type Draft,
  type Member,
  type Ticket,
} from '../src/domain'
const base: Draft = {
  title: '设计清单',
  description: '例会',
  assignee_id: null,
  status: 'todo',
  is_private: false,
  is_urgent: false,
}
const row: Ticket = {
  ...base,
  id: '1',
  workspace_id: 's',
  author_id: 'me',
  version: 1,
  updated_by: 'me',
  updated_at: '',
  archived: false,
}
const rows = [
  row,
  { ...row, id: '2', author_id: 'pal', assignee_id: 'me' },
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
    grouped(visible(rows, 'all', 'me', '例会'), members).map((group) => group.rows.length),
  ).toEqual([1, 2])
  expect(visible(rows, 'all', 'me', '无匹配')).toHaveLength(0)
  expect(grouped([row], members, true).map(group => group.rows.length)).toEqual([1, 0])
})
it('验证标题与描述边界', () => {
  expect(() => validateDraft({ ...base, title: '  ' })).toThrow()
  expect(() => validateDraft({ ...base, description: '字'.repeat(4001) })).toThrow()
  expect(validateDraft({ ...base, title: '  需求  ' }).title).toBe('需求')
})
