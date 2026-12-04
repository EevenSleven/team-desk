export const statusNames = {
  discussion: '待讨论',
  todo: '待处理',
  doing: '进行中',
  revision: '待修改',
  review: '待验收',
  done: '已完成',
  rejected: '已驳回',
} as const
export type Status = keyof typeof statusNames
export type View = 'all' | 'mine' | 'archive'
export interface Member {
  user_id: string
  display_name: string
  role: 'owner' | 'member'
}
export interface Space {
  id: string
  name: string
}
export interface Draft {
  is_urgent: boolean
  is_private: boolean
  title: string
  description: string
  assignee_id: string | null
  status: Status
}
export interface Ticket extends Draft {
  id: string
  workspace_id: string
  author_id: string
  archived: boolean
  updated_at: string
  version: number
  updated_by: string
}
export interface Board {
  members: Member[]
  requests: Ticket[]
}
export function isClosed(status: Status) {
  return status === 'done' || status === 'rejected'
}
export function showUrgentLight(row: Ticket, user: string) {
  return row.is_urgent && row.assignee_id === user && !row.archived && !isClosed(row.status)
}
export function visible(requests: Ticket[], view: View, user: string, query = '') {
  const needle = query.trim().toLocaleLowerCase()
  return requests.filter(
    (row) =>
      (!row.is_private || row.author_id === user || row.assignee_id === user) &&
      row.archived === (view === 'archive') &&
      (view !== 'mine' || row.author_id === user || row.assignee_id === user) &&
      (row.title + ' ' + row.description).toLocaleLowerCase().includes(needle),
  )
}
export function grouped(rows: Ticket[], members: Member[], includeEmpty = false) {
  return members
    .map((member) => ({ member, rows: rows.filter((row) => row.author_id === member.user_id) }))
    .filter((group) => includeEmpty || group.rows.length)
}
export const conflict = '这条需求已被其他成员修改或删除。请关闭编辑框，查看最新内容后再试。'
export function validateDraft(draft: Draft) {
  if (draft.is_private && !draft.assignee_id) throw Error('请先为私密需求选择处理人')
  if (!draft.title.trim() || draft.title.trim().length > 120)
    throw Error('标题应为 1 到 120 个字符')
  if (draft.description.length > 4000) throw Error('描述最多 4000 个字符')
  return { ...draft, title: draft.title.trim(), description: draft.description.trim() }
}
