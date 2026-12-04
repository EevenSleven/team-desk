import { conflict, isClosed, type Board, type Draft, type Ticket } from './domain'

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
  return {
    members: people.map((display_name, index) => ({
      display_name,
      user_id: ids[index],
      role: index ? 'member' : 'owner',
    })),
    requests: rows.map(([title, description, status, author, assignee, archived], index) => ({
      id: 'sample-' + index,
      title,
      description,
      status,
      archived: !!archived,
      is_urgent: false,
      is_private: false,
      workspace_id: demoSpace.id,
      author_id: ids[author],
      assignee_id: ids[assignee],
      updated_by: ids[author],
      version: 1,
      updated_at: new Date(Date.now() - 3600000 * (index + 1)).toISOString(),
    })),
  }
}
export function readDemo(): Board {
  const saved = localStorage.getItem(demoKey)
  if (saved) {
    const board: Board = JSON.parse(saved)
    for (const row of board.requests) row.is_urgent ??= false
    return board
  }
  const board = seed()
  localStorage.setItem(demoKey, JSON.stringify(board))
  return board
}
async function mutateDemo(change: (board: Board) => void) {
  const write = () => {
    const board = readDemo()
    change(board)
    localStorage.setItem(demoKey, JSON.stringify(board))
  }
  if (navigator.locks) await navigator.locks.request(demoKey, write)
  else write()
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
    if (current?.is_private && current.author_id !== demoUser && current.assignee_id !== demoUser)
      throw Error('没有查看权限')
    if (
      draft &&
      current &&
      current.author_id !== demoUser &&
      (!!current.is_private !== draft.is_private ||
        (current.is_private && current.assignee_id !== draft.assignee_id))
    )
      throw Error('只有提出人能修改可见范围或改派私密需求')
    if (
      original &&
      !draft &&
      original.author_id !== demoUser &&
      board.members.find((m) => m.user_id === demoUser)?.role !== 'owner'
    )
      throw Error('没有删除权限')
    if (draft && current && current.author_id !== demoUser && draft.is_urgent !== current.is_urgent)
      throw Error('只有提出人能修改紧急标记')
    if (archived && draft && !isClosed(draft.status)) throw Error('仅已完成或已驳回的需求可以归档')
    board.requests = board.requests.filter((row) => row.id !== original?.id)
    if (draft)
      board.requests.unshift({
        ...draft,
        id: original?.id ?? crypto.randomUUID(),
        workspace_id: demoSpace.id,
        author_id: original?.author_id ?? demoUser,
        updated_by: demoUser,
        updated_at: new Date().toISOString(),
        version: (original?.version ?? 0) + 1,
        archived,
      })
  })
}
