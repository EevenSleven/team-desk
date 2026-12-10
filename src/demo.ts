import {
  conflict,
  diffTicket,
  isClosed,
  sameAssignees,
  normalizeBoard,
  ownerLeaveMessage,
  validateComment,
  type Attachment,
  type Board,
  type Comment,
  type Draft,
  type HistoryEvent,
  type Ticket,
} from './domain'

export const demoKey = 'teamdesk:demo:v1'
export const demoSpace = { id: 'studio', name: '协作体验空间' }
export const demoUser = 'self'
function seed(): Board {
  const people = ['林禾', '陈予', '徐舟']
  const ids = [demoUser, 'chen', 'xu']
  const rows: [string, string, Ticket['status'], number, number, boolean?][] = [
    ['整理下周例会的讨论议题', '汇总大家希望在周会上讨论的事项，周五前完成初稿。', 'doing', 0, 1],
    ['更新新成员入组清单', '补充常用资料和入组第一周需要完成的事项。', 'todo', 0, 0],
    ['确认新版首页文案', '请一起确认最终标题和行动按钮的措辞。', 'discussion', 1, 0],
    ['补充客户访谈问题', '整理本轮访谈中需要追问的三个问题。', 'todo', 1, 2],
    ['整理十一月反馈记录', '将已收集的反馈按主题整理到共享文档。', 'done', 2, 2],
    ['同步团队例会时间', '已发出本月例会时间。', 'done', 0, 0, true],
  ]
  const board: Board = {
    activity_revision: 0,
    members: people.map((display_name, index) => ({
      display_name,
      user_id: ids[index],
      role: index ? 'member' : 'owner',
      left_at: null,
    })),
    requests: rows.map(([title, description, status, author, assignee, archived], index) => ({
      id: 'sample-' + index,
      title,
      description,
      status,
      archived: !!archived,
      is_urgent: false,
      is_private: false,
      due_on: null,
      workspace_id: demoSpace.id,
      author_id: ids[author],
      assignee_ids: [ids[assignee]],
      updated_by: ids[author],
      version: 1,
      created_at: new Date(Date.now() - 86400000 * (index + 2)).toISOString(),
      updated_at: new Date(Date.now() - 3600000 * (index + 1)).toISOString(),
    })),
    comments: [],
    events: [],
    attachments: [],
    invite_rotated_at: null,
  }
  board.events = board.requests.map((row) => ({
    id: `latest-${row.id}`,
    request_id: row.id,
    workspace_id: row.workspace_id,
    version: row.version,
    actor_id: row.updated_by,
    actor_name: people[ids.indexOf(row.updated_by)] ?? '成员',
    changed_at: row.updated_at,
    changes: { latest: true },
  }))
  return board
}
export function readDemo(): Board {
  const saved = localStorage.getItem(demoKey)
  if (saved) {
    const board = normalizeBoard(JSON.parse(saved))
    board.activity_revision ??= 0
    return board
  }
  const board = seed()
  localStorage.setItem(demoKey, JSON.stringify(board))
  return board
}
async function mutateDemo(change: (board: Board) => void) {
  const write = () => {
    const board = readDemo()
    board.activity_revision = (board.activity_revision ?? 0) + 1
    change(board)
    localStorage.setItem(demoKey, JSON.stringify(board))
  }
  if (navigator.locks) await navigator.locks.request(demoKey, write)
  else write()
}
function me(board: Board) {
  const person = board.members.find((member) => member.user_id === demoUser && !member.left_at)
  if (!person) throw Error('你不在这个空间中')
  return person
}
function pushEvent(
  board: Board,
  event: Omit<HistoryEvent, 'id' | 'workspace_id' | 'actor_id' | 'actor_name' | 'changed_at'> & {
    request_id: string
  },
) {
  const person = board.members.find((member) => member.user_id === demoUser)
  board.events.unshift({
    activity_revision: board.activity_revision,
    id: crypto.randomUUID(),
    workspace_id: demoSpace.id,
    actor_id: demoUser,
    actor_name: person?.display_name ?? '成员',
    changed_at: new Date().toISOString(),
    ...event,
  })
}
export function renameDemo(name: string) {
  return mutateDemo((board) => {
    const person = board.members.find((member) => member.user_id === demoUser)
    if (person) person.display_name = name
  })
}
export async function writeDemo(draft: Draft | null, original?: Ticket, archived = false) {
  await mutateDemo((board) => {
    const current = board.requests.find((row) => row.id === original?.id)
    if (original && current?.version !== original.version) throw Error(conflict)
    if (
      current?.is_private &&
      current.author_id !== demoUser &&
      !current.assignee_ids.includes(demoUser)
    )
      throw Error('没有查看权限')
    if (
      draft &&
      current &&
      current.author_id !== demoUser &&
      (!!current.is_private !== draft.is_private ||
        (current.is_private && !sameAssignees(current.assignee_ids, draft.assignee_ids)))
    )
      throw Error('只有提出人能修改可见范围或改派私密需求')
    if (
      original &&
      !draft &&
      original.author_id !== demoUser &&
      board.members.find((member) => member.user_id === demoUser)?.role !== 'owner'
    )
      throw Error('没有删除权限')
    if (
      draft &&
      draft.assignee_ids.some((id) => {
        if (current?.assignee_ids.includes(id)) return false
        return !board.members.some(
          (member) => member.user_id === id && !member.left_at && !member.deleted_at,
        )
      })
    )
      throw Error('有处理人已不可指派，请重新选择')
    if (draft && current && current.author_id !== demoUser && draft.is_urgent !== current.is_urgent)
      throw Error('只有提出人能修改紧急标记')
    if (draft && current && current.author_id !== demoUser && draft.due_on !== current.due_on)
      throw Error('只有提出人能修改截止日期')
    if (archived && draft && !isClosed(draft.status)) throw Error('仅已完成或已驳回的需求可以归档')
    if (current && draft) {
      const changes = diffTicket(current, { ...draft, archived })
      if (Object.keys(changes).length) {
        pushEvent(board, { request_id: current.id, version: current.version + 1, changes })
      }
    }
    board.requests = board.requests.filter((row) => row.id !== original?.id)
    if (!draft) {
      board.comments = board.comments.filter((item) => item.request_id !== original?.id)
      board.events = board.events.filter((item) => item.request_id !== original?.id)
      board.attachments = board.attachments.filter((item) => item.request_id !== original?.id)
      return
    }
    const id = original?.id ?? crypto.randomUUID()
    const saved: Ticket = {
      ...draft,
      id,
      workspace_id: demoSpace.id,
      author_id: original?.author_id ?? demoUser,
      updated_by: demoUser,
      created_at: current?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: (original?.version ?? 0) + 1,
      archived,
    }
    board.requests.unshift(saved)
    if (!original) {
      pushEvent(board, { request_id: id, version: 1, changes: { created: true } })
    }
  })
}
export function commentDemo(requestId: string, body: string) {
  const text = validateComment(body)
  return mutateDemo((board) => {
    const row = board.requests.find((item) => item.id === requestId)
    if (
      !row ||
      (row.is_private && row.author_id !== demoUser && !row.assignee_ids.includes(demoUser))
    )
      throw Error('无权查看或评论这条需求')
    const person = me(board)
    const comment: Comment = {
      activity_revision: board.activity_revision,
      unread: false,
      id: crypto.randomUUID(),
      request_id: requestId,
      workspace_id: demoSpace.id,
      author_id: demoUser,
      author_name: person.display_name,
      body: text,
      created_at: new Date().toISOString(),
    }
    board.comments.push(comment)
  })
}
export function readDiscussionDemo(request: string, seen: string[]) {
  return mutateDemo((board) => {
    for (const c of board.comments) {
      if (c.request_id === request && seen.includes(c.id)) c.unread = false
    }
  })
}
export function attachDemo(
  requestId: string,
  file: { file_name: string; content_type: string; byte_size: number; data_url: string },
) {
  return mutateDemo((board) => {
    const row = board.requests.find((item) => item.id === requestId)
    if (
      !row ||
      (row.is_private && row.author_id !== demoUser && !row.assignee_ids.includes(demoUser))
    )
      throw Error('无权查看或添加这条需求的附件')
    const person = me(board)
    const attachment: Attachment = {
      id: crypto.randomUUID(),
      request_id: requestId,
      workspace_id: demoSpace.id,
      author_id: demoUser,
      author_name: person.display_name,
      created_at: new Date().toISOString(),
      ...file,
    }
    board.attachments.push(attachment)
  })
}
export function removeAttachmentDemo(id: string) {
  return mutateDemo((board) => {
    const file = board.attachments.find((item) => item.id === id)
    const row = board.requests.find((item) => item.id === file?.request_id)
    const person = board.members.find((member) => member.user_id === demoUser)
    if (
      !file ||
      (file.author_id !== demoUser && row?.author_id !== demoUser && person?.role !== 'owner')
    )
      throw Error('不能移除这个附件')
    board.attachments = board.attachments.filter((item) => item.id !== id)
  })
}
export function transferDemo(memberId: string) {
  return mutateDemo((board) => {
    const owner = me(board)
    if (owner.role !== 'owner') throw Error('仅空间所有者可以移交所有权')
    const next = board.members.find((member) => member.user_id === memberId && !member.left_at)
    if (!next || next.user_id === demoUser) throw Error('请选择一位仍在空间中的成员')
    owner.role = 'member'
    next.role = 'owner'
  })
}
export function removeMemberDemo(memberId: string) {
  return mutateDemo((board) => {
    const owner = me(board)
    if (owner.role !== 'owner') throw Error('仅空间所有者可以移出成员')
    if (memberId === demoUser) throw Error('不能这样移出自己。所有者须先移交所有权，再离开空间。')
    const target = board.members.find((member) => member.user_id === memberId && !member.left_at)
    if (!target) throw Error('找不到这位成员')
    if (target.role === 'owner') throw Error('不能移出空间所有者。请先移交所有权。')
    target.left_at = new Date().toISOString()
    board.invite_rotated_at = target.left_at
  })
}
export function leaveDemo() {
  return mutateDemo((board) => {
    const person = me(board)
    if (person.role === 'owner') throw Error(ownerLeaveMessage)
    person.left_at = new Date().toISOString()
    board.invite_rotated_at = person.left_at
  })
}
