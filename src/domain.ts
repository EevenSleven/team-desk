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
export type Grouping = 'member' | 'author' | 'assignee' | 'status'
export interface Member {
  user_id: string
  display_name: string
  role: 'owner' | 'member'
  deleted_at?: string | null
  left_at?: string | null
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
  assignee_ids: string[]
  status: Status
  due_on: string | null
}
export interface Ticket extends Draft {
  released_private_assignment?: boolean
  id: string
  workspace_id: string
  author_id: string
  archived: boolean
  updated_at: string
  created_at: string
  version: number
  updated_by: string
}
export interface Comment {
  activity_revision?: number | null
  unread?: boolean
  id: string
  request_id: string
  workspace_id: string
  author_id: string
  author_name: string
  body: string
  created_at: string
}
export interface FieldChange<T = string | boolean | null> {
  from?: T
  to?: T
  changed?: boolean
}
export interface EventChanges {
  latest?: boolean
  created?: boolean
  status?: FieldChange<Status>
  assignee_id?: FieldChange<string | null>
  assignee_ids?: FieldChange<string[]>
  due_on?: FieldChange<string | null>
  is_urgent?: FieldChange<boolean>
  is_private?: FieldChange<boolean>
  title?: FieldChange<string>
  description?: FieldChange
  archived?: FieldChange<boolean>
}
export interface HistoryEvent {
  activity_revision?: number | null
  id: string
  request_id: string
  workspace_id: string
  version: number
  actor_id: string
  actor_name: string
  changed_at: string
  changes: EventChanges
}
export interface Attachment {
  id: string
  request_id: string
  workspace_id: string
  author_id: string
  author_name: string
  file_name: string
  content_type: string
  byte_size: number
  created_at: string
  data_url?: string
}
export interface Board {
  activity_revision?: number | null
  members: Member[]
  requests: Ticket[]
  comments: Comment[]
  events: HistoryEvent[]
  attachments: Attachment[]
  invite_rotated_at?: string | null
}
export interface BoardFilters {
  status?: Status | ''
  assignee?: string
  urgent?: boolean
}
export interface Group {
  key: string
  title: string
  user_id?: string
  left?: boolean
  rows: Ticket[]
}
export const attachmentLimit = 10 * 1024 * 1024
export const attachmentAccept =
  '.jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx'
const attachmentTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
export const conflict = '这条需求已被其他成员修改或删除。请关闭编辑框，查看最新内容后再试。'
export const retentionNotice =
  '移出或离开不会删除需求。此人提出的需求会保留，并标注「已离开」。指派给此人的需求也保留，处理人显示为「已离开」，其他成员可以重新指派。私密需求仍只有提出人和当前处理人能看到。'
export const ownerLeaveMessage = '请先把空间所有权移交给其他成员，再离开。空间不能没有所有者。'
export function isClosed(status: Status) {
  return status === 'done' || status === 'rejected'
}
export function showUrgentLight(row: Ticket, user: string) {
  return row.is_urgent && row.assignee_ids.includes(user) && !row.archived && !isClosed(row.status)
}
export function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}
export function isOverdue(row: Ticket, today = localDate()) {
  return !!row.due_on && row.due_on < today && !row.archived && !isClosed(row.status)
}
export function formatDay(value: string | null, withYear = false) {
  if (!value) return '未设置'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return '未设置'
  const text = `${Number(month)}月${Number(day)}日`
  return withYear ? `${year}年${text}` : text
}
export function formatStamp(value: string, withYear = false) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '未设置'
  return formatDay(localDate(date), withYear)
}
export function formatWhen(value: string) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '时间未知'
  return `${formatStamp(value, true)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
export function personName(members: Member[], id: string | null) {
  if (!id) return '待指派'
  const person = members.find((member) => member.user_id === id)
  if (!person) return '已离开的成员'
  if (person.deleted_at) return '已注销成员'
  return person.left_at ? `${person.display_name}（已离开）` : person.display_name
}
export function cardMeta(row: Ticket) {
  return `提交 ${formatStamp(row.created_at)} · 截止 ${row.due_on ? formatDay(row.due_on) : '未设'}`
}
export function visible(
  requests: Ticket[],
  view: View,
  user: string,
  query = '',
  filters: BoardFilters = {},
) {
  const needle = query.trim().toLocaleLowerCase()
  return requests.filter((row) => {
    if (row.is_private && row.author_id !== user && !row.assignee_ids.includes(user)) return false
    if (row.archived !== (view === 'archive')) return false
    if (view === 'mine' && row.author_id !== user && !row.assignee_ids.includes(user)) return false
    if (needle && !(row.title + ' ' + row.description).toLocaleLowerCase().includes(needle))
      return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.assignee === 'none' && row.assignee_ids.length) return false
    if (
      filters.assignee &&
      filters.assignee !== 'none' &&
      !row.assignee_ids.includes(filters.assignee)
    )
      return false
    if (filters.urgent && !row.is_urgent) return false
    return true
  })
}
export function grouped(
  rows: Ticket[],
  members: Member[],
  includeEmpty = false,
  grouping: Grouping = 'member',
): Group[] {
  if (grouping === 'status') {
    return (Object.keys(statusNames) as Status[])
      .map((status) => ({
        key: status,
        title: statusNames[status],
        rows: rows.filter((row) => row.status === status),
      }))
      .filter((group) => group.rows.length)
  }
  const buckets = new Map<string, Ticket[]>()
  const add = (id: string, row: Ticket) => {
    const bucket = buckets.get(id)
    if (bucket) bucket.push(row)
    else buckets.set(id, [row])
  }
  for (const row of rows) {
    if (grouping !== 'assignee') add(row.author_id, row)
    if (grouping === 'author') continue
    for (const id of row.assignee_ids) {
      if (grouping === 'assignee' || id !== row.author_id) add(id, row)
    }
    if (grouping === 'assignee' && !row.assignee_ids.length) add('none', row)
  }
  const groups: Group[] = members
    .map((member) => ({
      key: member.user_id,
      title: member.display_name,
      user_id: member.user_id,
      left: !!member.left_at,
      rows: buckets.get(member.user_id) ?? [],
    }))
    .filter((group) => (includeEmpty && !group.left) || group.rows.length)
  const unassigned = buckets.get('none')
  if (unassigned) groups.push({ key: 'none', title: '待指派', rows: unassigned })
  return groups
}
export function validateDraft(draft: Draft, original?: Ticket) {
  const assignee_ids = [...new Set(draft.assignee_ids)]
  const released =
    original?.is_private && original.released_private_assignment && !original.assignee_ids.length
  if (draft.is_private && !assignee_ids.length && !released) throw Error('请先为私密需求选择处理人')
  if (!draft.title.trim() || draft.title.trim().length > 120)
    throw Error('标题应为 1 到 120 个字符')
  if (draft.description.length > 4000) throw Error('描述最多 4000 个字符')
  const due = draft.due_on?.trim() || null
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw Error('截止日期格式不正确')
  return {
    ...draft,
    assignee_ids,
    title: draft.title.trim(),
    description: draft.description.trim(),
    due_on: due,
  }
}
export function validateComment(body: string) {
  const text = body.trim()
  if (!text || text.length > 2000) throw Error('备注应为 1 到 2000 个字符')
  return text
}
export function safeFileName(name: string) {
  const base =
    name
      .split(/[/\\]/)
      .pop()
      ?.replace(/[\u0000-\u001f]/g, '')
      .trim() || '附件'
  return base.slice(0, 180)
}
export function validateAttachment(file: { name: string; size: number; type: string }) {
  if (file.size <= 0 || file.size > attachmentLimit) throw Error('单个附件不能超过 10 MB')
  const safeName = safeFileName(file.name)
  const extension = safeName.split('.').pop()?.toLowerCase() ?? ''
  const contentType = attachmentTypes[extension]
  if (!contentType)
    throw Error('仅支持图片和常见文档（JPG、PNG、GIF、WEBP、PDF、TXT、Word、Excel、PPT）')
  return { file_name: safeName, content_type: contentType, byte_size: file.size }
}
export function sameAssignees(before: string[], after: string[]) {
  return before.length === after.length && before.every((id) => after.includes(id))
}
export function assigneeNames(ids: string[], nameOf: (id: string) => string) {
  return ids.length ? ids.map(nameOf).join('、') : '待指派'
}
export function diffTicket(before: Ticket, after: Draft & { archived: boolean }): EventChanges {
  const changes: EventChanges = {}
  if (before.status !== after.status) changes.status = { from: before.status, to: after.status }
  if (!sameAssignees(before.assignee_ids, after.assignee_ids))
    changes.assignee_ids = { from: before.assignee_ids, to: after.assignee_ids }
  if ((before.due_on ?? null) !== (after.due_on ?? null))
    changes.due_on = { from: before.due_on, to: after.due_on }
  if (before.is_urgent !== after.is_urgent)
    changes.is_urgent = { from: before.is_urgent, to: after.is_urgent }
  if (before.is_private !== after.is_private)
    changes.is_private = { from: before.is_private, to: after.is_private }
  if (before.title !== after.title) changes.title = { from: before.title, to: after.title }
  if (before.description !== after.description) changes.description = { changed: true }
  if (before.archived !== after.archived)
    changes.archived = { from: before.archived, to: after.archived }
  return changes
}
export function describeEvent(event: HistoryEvent, nameOf: (id: string | null) => string) {
  const changes = event.changes ?? {}
  if (changes.latest) return '更新了这条需求（更早的修改没有留存）'
  if (changes.created) return '提出了这条需求'
  const parts: string[] = []
  if (changes.status?.to) parts.push(`状态改为${statusNames[changes.status.to]}`)
  if (changes.assignee_ids)
    parts.push(`处理人改为${assigneeNames(changes.assignee_ids.to ?? [], nameOf)}`)
  else if (changes.assignee_id) parts.push(`处理人改为${nameOf(changes.assignee_id.to ?? null)}`)
  if (changes.due_on)
    parts.push(changes.due_on.to ? `截止日期改为${formatDay(changes.due_on.to)}` : '清除了截止日期')
  if (changes.is_urgent) parts.push(changes.is_urgent.to ? '标为紧急' : '取消紧急')
  if (changes.is_private)
    parts.push(changes.is_private.to ? '改为仅提出人和处理人可见' : '改为空间内可见')
  if (changes.title) parts.push('修改了标题')
  if (changes.description?.changed) parts.push('修改了描述')
  if (changes.archived) parts.push(changes.archived.to ? '移入归档' : '移出归档')
  return parts.join('，') || '更新了这条需求'
}
export function attention(previous: Ticket | undefined, next: Ticket, userId: string) {
  if (!userId || next.updated_by === userId) return false
  if (!previous) return true
  if (previous.status !== next.status) return true
  if (!previous.assignee_ids.includes(userId) && next.assignee_ids.includes(userId)) return true
  const urgentForMe = (row: Ticket) => row.is_urgent && row.assignee_ids.includes(userId)
  return (urgentForMe(previous) || urgentForMe(next)) && previous.version !== next.version
}
export function attentionSummary(previous: Ticket | undefined, next: Ticket, userId: string) {
  if (next.is_private) return '一条团队需求有更新'
  if (!previous) return `新需求 · ${next.title}`
  if (!previous.assignee_ids.includes(userId) && next.assignee_ids.includes(userId))
    return `指派给你 · ${next.title}`
  if (
    next.assignee_ids.includes(userId) &&
    (previous.is_urgent || next.is_urgent) &&
    previous.version !== next.version
  )
    return `紧急需求有更新 · ${next.title}`
  return `需求更新 · ${next.title}`
}
export function newActivityCount(previous: Board, next: Board) {
  const since = previous.activity_revision
  if (since == null || next.activity_revision == null || next.activity_revision <= since) return 0
  return next.events.filter((event) => (event.activity_revision ?? 0) > since &&
    (event.changes.created || event.changes.status)).length +
    next.comments.filter((comment) => (comment.activity_revision ?? 0) > since).length
}
export function emptyBoard(): Board {
  return {
    members: [],
    requests: [],
    comments: [],
    events: [],
    attachments: [],
    invite_rotated_at: null,
  }
}
export function normalizeBoard(board: Board): Board {
  board.comments ??= []
  board.events ??= []
  board.attachments ??= []
  board.invite_rotated_at ??= null
  for (const member of board.members) member.left_at ??= null
  const seen = new Set(board.events.map((event) => event.request_id))
  for (const row of board.requests) {
    // Snapshots and local demo boards saved before 0.5.0 contain a single UUID.
    const legacy = row as Ticket & { assignee_id?: string | null }
    row.assignee_ids ??= legacy.assignee_id ? [legacy.assignee_id] : []
    row.is_urgent ??= false
    row.is_private ??= false
    row.due_on ??= null
    if (!row.created_at) row.created_at = row.updated_at || new Date().toISOString()
    if (!seen.has(row.id)) {
      board.events.push({
        id: `latest-${row.id}`,
        request_id: row.id,
        workspace_id: row.workspace_id,
        version: row.version,
        actor_id: row.updated_by,
        actor_name: personName(board.members, row.updated_by).replace('（已离开）', ''),
        changed_at: row.updated_at || row.created_at,
        changes: { latest: true },
      })
    }
  }
  return board
}
