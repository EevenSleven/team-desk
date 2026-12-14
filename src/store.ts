import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { RealtimeChannel, User } from '@supabase/supabase-js'
import { cloud, configError } from './cloud'
import {
  attachDemo,
  commentDemo,
  demoKey,
  demoSpace,
  demoUser,
  leaveDemo,
  readDemo,
  readDiscussionDemo,
  removeAttachmentDemo,
  removeMemberDemo,
  renameDemo,
  transferDemo,
  writeDemo,
} from './demo'
import {
  attention,
  attentionSummary,
  newActivityCount,
  conflict,
  emptyBoard,
  normalizeBoard,
  validateAttachment,
  validateComment,
  validateDraft,
  type Attachment,
  type Board,
  type Draft,
  type Space,
  type Ticket,
} from './domain'
import { announce, signalActivities } from './desktop'

const leftNotice =
  '你已离开这个空间。你提出和负责的需求都还在，不会被删除。指派给你的需求会保留，并显示为已离开，方便其他成员重新指派。'
export function message(error: unknown) {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message)
    : String(error)
}
function schemaHint(error: { code?: string; message?: string }) {
  const code = error.code ?? ''
  const text = error.message ?? ''
  if (
    ['PGRST202', 'PGRST204', 'PGRST205'].includes(code) &&
    /due_on|request_comment|request_event|request_file|rotate_workspace_code|leave_workspace|remove_member|transfer_ownership|created_at/.test(
      text,
    )
  )
    return '请先在团队项目运行 0.4.2 升级 SQL，再使用这项功能。'
  if (/row-level security/i.test(text)) return '没有执行这项操作的权限。'
  return ''
}
function failureOf(error: { code?: string; message?: string }) {
  return Error(schemaHint(error) || error.message || '操作没有完成')
}
function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('无法读取这个文件'))
    reader.readAsDataURL(file)
  })
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
export const useDesk = defineStore('desk', () => {
  const board = ref<Board>(emptyBoard())
  const spaces = ref<Space[]>([])
  const active = ref('')
  const user = ref('')
  const email = ref('')
  const accountName = ref('')
  const error = ref(configError)
  const leftMessage = ref('')
  const connected = ref(false)
  const fresh = ref(false)
  const online = ref(navigator.onLine)
  const loading = ref(true)
  const ready = computed(() => !!active.value && (!cloud || (fresh.value && online.value)))
  const person = computed(() => board.value.members.find((member) => member.user_id === user.value))
  const lastSpaceKey = computed(() => `teamdesk:last-workspace:${user.value}`)
  function lastSpace() {
    try {
      return localStorage.getItem(lastSpaceKey.value)
    } catch {
      return null
    }
  }
  function rememberSpace(id?: string) {
    if (!cloud || !user.value) return
    try {
      if (id) localStorage.setItem(lastSpaceKey.value, id)
      else localStorage.removeItem(lastSpaceKey.value)
    } catch {
      // Storage may be unavailable. Keep the current session usable.
    }
  }
  const orderKey = computed(() =>
    user.value && active.value ? `teamdesk:member-order:${user.value}:${active.value}` : '',
  )
  const savedOrder = ref<string[]>([])
  function loadMemberOrder() {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(orderKey.value) ?? '[]')
      savedOrder.value = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
    } catch {
      savedOrder.value = []
    }
  }
  watch(orderKey, loadMemberOrder, { immediate: true, flush: 'sync' })
  const orderedMembers = computed(() => {
    const rank = new Map(savedOrder.value.map((id, index) => [id, index]))
    rank.set(user.value, -1)
    const position = (id: string) => rank.get(id) ?? Number.MAX_SAFE_INTEGER
    return [...board.value.members].sort((a, b) => position(a.user_id) - position(b.user_id))
  })
  function moveMember(source: string, target: string) {
    if (!orderKey.value || source === target || source === user.value || target === user.value)
      return
    const ids = orderedMembers.value.map((member) => member.user_id)
    const from = ids.indexOf(source)
    const to = ids.indexOf(target)
    if (from < 0 || to < 0) return
    ids.splice(from, 1)
    ids.splice(to, 0, source)
    try {
      localStorage.setItem(orderKey.value, JSON.stringify(ids))
      savedOrder.value = ids
    } catch {
      error.value = '本机无法保存成员顺序。请检查设备存储空间后重试。'
    }
  }
  const syncLabel = computed(() =>
    !cloud
      ? '本机体验'
      : !online.value
        ? '网络已断开'
        : !fresh.value
          ? '等待同步'
          : connected.value
            ? '实时同步中'
            : '定时同步中',
  )
  let channel: RealtimeChannel | null = null
  let epoch = 0
  let fetchId = 0
  let listId = 0

  function clearBoard() {
    epoch++
    active.value = ''
    fresh.value = false
    connected.value = false
    board.value = emptyBoard()
    if (cloud && channel) void cloud.removeChannel(channel)
    channel = null
  }
  function visibleDemo(next: Board) {
    const ids = new Set(
      next.requests
        .filter(
          (row) => !row.is_private || row.author_id === demoUser || row.assignee_ids.includes(demoUser),
        )
        .map((row) => row.id),
    )
    next.requests = next.requests.filter((row) => ids.has(row.id))
    next.comments = next.comments.filter((item) => ids.has(item.request_id))
    next.events = next.events.filter((item) => ids.has(item.request_id))
    next.attachments = next.attachments.filter((item) => ids.has(item.request_id))
    return next
  }
  async function refresh(notify = false) {
    if (!active.value) return
    const scope = epoch
    const seq = ++fetchId
    try {
      let next: Board
      if (!cloud) {
        next = visibleDemo(normalizeBoard(readDemo()))
        const me = next.members.find((member) => member.user_id === user.value)
        if (me?.left_at) {
          leftMessage.value = leftNotice
          board.value = emptyBoard()
          active.value = ''
          spaces.value = []
          fresh.value = true
          return
        }
      } else {
        const { data, error: failure } = await cloud.rpc('board_snapshot', { space: active.value })
        if (failure) throw failure
        if (seq !== fetchId || scope !== epoch) return
        if (!data) {
          clearBoard()
          await loadSpaces()
          return
        }
        next = normalizeBoard(data)
      }
      if (seq !== fetchId || scope !== epoch) return
      const old = new Map(board.value.requests.map((row) => [row.id, row]))
      const notable =
        fresh.value && notify
          ? next.requests.filter((row) => attention(old.get(row.id), row, user.value))
          : []
      const activityCount = newActivityCount(board.value, next)
      board.value = next
      if (activityCount) signalActivities(activityCount)
      fresh.value = true
      if (notable.length === 1)
        announce(attentionSummary(old.get(notable[0].id), notable[0], user.value))
      else if (notable.length) announce(notable.length + ' 条团队需求有更新')
    } catch (cause) {
      if (scope === epoch && seq === fetchId) {
        fresh.value = false
        error.value = message(cause)
      }
    }
  }
  async function selectSpace(id: string) {
    if (!spaces.value.some((space) => space.id === id)) return
    clearBoard()
    leftMessage.value = ''
    active.value = id
    // Persist the selection before asynchronous requests or a possible app exit.
    rememberSpace(id)
    const scope = epoch
    if (cloud) {
      channel = cloud
        .channel('board:' + id + ':' + scope)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'workspaces', filter: 'id=eq.' + id },
          () => {
            if (scope === epoch) void refresh(true)
          },
        )
        .subscribe((status) => {
          if (scope !== epoch) return
          connected.value = status === 'SUBSCRIBED'
          if (connected.value) void refresh()
        })
    }
    await refresh()
  }
  async function loadSpaces(preferred?: string) {
    if (!cloud || !user.value) return
    const mine = ++listId
    const uid = user.value
    const claim = await cloud.rpc('claim_email_invitations')
    if (mine !== listId || user.value !== uid) return
    if (claim.error && claim.error.code !== 'PGRST202') throw claim.error
    const joined = Array.isArray(claim.data) ? claim.data[0] : undefined
    const { data, error: failure } = await cloud
      .from('workspaces')
      .select('id,name')
      .order('name')
      .order('id')
    if (mine !== listId || user.value !== uid) return
    if (failure) throw failure
    spaces.value = data ?? []
    const id =
      [preferred, active.value, lastSpace(), joined].find((candidate) =>
        spaces.value.some((space) => space.id === candidate),
      ) ?? spaces.value[0]?.id
    if (id && id !== active.value) await selectSpace(id)
    if (!id) {
      rememberSpace()
      clearBoard()
    }
  }
  async function session(next?: User) {
    if ((next?.id ?? '') === user.value && !loading.value) return
    clearBoard()
    spaces.value = []
    leftMessage.value = ''
    user.value = next?.id ?? ''
    email.value = next?.email ?? ''
    accountName.value = next?.user_metadata?.display_name ?? next?.email?.split('@')[0] ?? ''
    loading.value = true
    try {
      await loadSpaces()
      if (cloud && next && next.id === user.value && !active.value) {
        const result = await cloud.auth.getUser()
        if (result.data.user?.id === next.id && next.id === user.value)
          accountName.value =
            result.data.user.user_metadata.display_name ?? email.value.split('@')[0]
      }
    } catch (cause) {
      error.value = message(cause)
    } finally {
      if ((next?.id ?? '') === user.value) loading.value = false
    }
  }
  function start() {
    const retry = () => {
      online.value = navigator.onLine
      if (cloud && !online.value) fresh.value = false
      if (online.value) {
        if (active.value) void refresh(true)
        else if (user.value) void loadSpaces().catch((cause) => (error.value = message(cause)))
      }
    }
    const storage = (event: StorageEvent) => {
      if (event.key === orderKey.value || event.key === null) loadMemberOrder()
      if (!cloud && event.key === demoKey) void refresh()
    }
    window.addEventListener('online', retry)
    window.addEventListener('offline', retry)
    window.addEventListener('focus', retry)
    window.addEventListener('storage', storage)
    const timer = cloud ? window.setInterval(retry, 30000) : undefined
    const auth = cloud?.auth.onAuthStateChange((_event, value) => {
      setTimeout(() => void session(value?.user), 0)
    })
    if (!cloud) {
      user.value = demoUser
      spaces.value = [demoSpace]
      loading.value = false
      void selectSpace(demoSpace.id)
    }
    return () => {
      auth?.data.subscription.unsubscribe()
      clearInterval(timer)
      clearBoard()
      window.removeEventListener('online', retry)
      window.removeEventListener('offline', retry)
      window.removeEventListener('focus', retry)
      window.removeEventListener('storage', storage)
    }
  }
  async function save(input: Draft | null, original?: Ticket, archived = false) {
    if (!ready.value || (original && original.workspace_id !== active.value))
      throw Error('请先同步当前空间')
    const draft = input && validateDraft(input, original)
    if (!cloud) await writeDemo(draft, original, archived)
    else {
      const table = cloud.from('requests')
      const query = original
        ? (draft ? table.update({ ...draft, archived }) : table.delete())
            .eq('id', original.id)
            .eq('workspace_id', active.value)
            .eq('version', original.version)
        : table.insert({ ...draft, workspace_id: active.value })
      const { data, error: failure } = await query.select('id')
      if (failure?.code === 'PGRST204' && failure.message.includes('assignee_ids'))
        throw Error('请先在团队项目运行 0.5.0 多人指派升级 SQL，再保存需求。')
      if (failure?.code === 'PGRST204' && failure.message.includes('is_urgent'))
        throw Error('请先在团队项目运行 0.3.0 升级 SQL，再保存需求。')
      if (failure?.code === 'PGRST204' && failure.message.includes('is_private'))
        throw Error('请先在团队项目运行 0.2.0 升级 SQL，再保存需求。')
      if (failure?.code === 'PGRST204' && failure.message.includes('due_on'))
        throw Error('请先在团队项目运行 0.4.2 升级 SQL，再保存需求。')
      if (failure) throw failure
      if (!data?.length) {
        await refresh()
        throw Error(conflict)
      }
    }
    await refresh()
  }
  async function comment(requestId: string, body: string) {
    if (!ready.value) throw Error('请先同步当前空间')
    const text = validateComment(body)
    if (!cloud) await commentDemo(requestId, text)
    else {
      const { error: failure } = await cloud
        .from('request_comments')
        .insert({ request_id: requestId, body: text })
      if (failure) throw failureOf(failure)
    }
    await refresh()
  }
  async function readDiscussion(requestId: string, seen: string[]) {
    if (!ready.value || !seen.length) return
    const scope = epoch
    if (!cloud) await readDiscussionDemo(requestId, seen)
    else {
      const result = await cloud.rpc('read_discussion', { request: requestId, seen })
      if (result.error) throw result.error
    }
    if (scope === epoch) await refresh()
  }
  async function attach(requestId: string, file: File) {
    if (!ready.value) throw Error('请先同步当前空间')
    const prepared = validateAttachment(file)
    if (!cloud) await attachDemo(requestId, { ...prepared, data_url: await readDataUrl(file) })
    else {
      const inserted = await cloud
        .from('request_files')
        .insert({ request_id: requestId, ...prepared })
        .select('id, workspace_id, request_id')
        .single()
      if (inserted.error) throw failureOf(inserted.error)
      const path = `${inserted.data.workspace_id}/${inserted.data.request_id}/${inserted.data.id}`
      const uploaded = await cloud.storage.from('request-files').upload(path, file, {
        contentType: prepared.content_type,
        upsert: false,
      })
      if (uploaded.error) {
        await cloud.from('request_files').delete().eq('id', inserted.data.id)
        throw failureOf(uploaded.error)
      }
    }
    await refresh()
  }
  async function download(file: Attachment) {
    if (file.data_url) {
      const response = await fetch(file.data_url)
      saveBlob(await response.blob(), file.file_name)
      return
    }
    if (!cloud) throw Error('找不到这个附件')
    const path = `${file.workspace_id}/${file.request_id}/${file.id}`
    const result = await cloud.storage.from('request-files').download(path)
    if (result.error) throw failureOf(result.error)
    saveBlob(result.data, file.file_name)
  }
  async function removeFile(file: Attachment) {
    if (!ready.value) throw Error('请先同步当前空间')
    if (!cloud) await removeAttachmentDemo(file.id)
    else {
      const { data, error: failure } = await cloud
        .from('request_files')
        .delete()
        .eq('id', file.id)
        .select('id')
      if (failure) throw failureOf(failure)
      if (!data?.length) throw Error('不能移除这个附件')
    }
    await refresh()
  }
  async function rename(value: string) {
    const uid = user.value
    const name = value.trim()
    if (!name || Array.from(name).length > 40 || /[\u0000-\u001f\u007f]/u.test(name))
      throw Error('显示名称须为 1 到 40 个字符且不能包含控制字符')
    if (!cloud) await renameDemo(name)
    else {
      const { error: failure } = await cloud.rpc('rename_my_display_name', { new_name: name })
      if (failure?.code === 'PGRST202') throw Error('请先在团队项目运行 0.2.0 升级 SQL')
      if (failure) throw failure
    }
    if (uid !== user.value) return
    accountName.value = name
    await refresh()
  }
  async function enter(value: string, join: boolean) {
    if (!cloud) return
    const result = join
      ? await cloud.rpc('accept_invite', { invitation: value })
      : await cloud.rpc('create_workspace', { space_name: value })
    if (result.error) throw result.error
    leftMessage.value = ''
    await loadSpaces(result.data)
  }
  async function transfer(memberId: string) {
    if (!ready.value) throw Error('请先同步当前空间')
    if (!cloud) await transferDemo(memberId)
    else {
      const { error: failure } = await cloud.rpc('transfer_ownership', {
        space: active.value,
        member: memberId,
      })
      if (failure) throw failureOf(failure)
    }
    await refresh()
  }
  async function removeMember(memberId: string) {
    if (!ready.value) throw Error('请先同步当前空间')
    if (!cloud) await removeMemberDemo(memberId)
    else {
      const { error: failure } = await cloud.rpc('remove_member', {
        space: active.value,
        member: memberId,
      })
      if (failure) throw failureOf(failure)
    }
    await refresh()
  }
  async function leave() {
    if (!ready.value) throw Error('请先同步当前空间')
    if (!cloud) {
      await leaveDemo()
      leftMessage.value = leftNotice
      clearBoard()
      spaces.value = []
      return
    }
    const space = active.value
    const { error: failure } = await cloud.rpc('leave_workspace', { space })
    if (failure) throw failureOf(failure)
    leftMessage.value = leftNotice
    await loadSpaces()
    if (active.value && active.value !== space) leftMessage.value = ''
  }
  return {
    board,
    orderedMembers,
    moveMember,
    spaces,
    active,
    user,
    email,
    accountName,
    rename,
    error,
    leftMessage,
    loading,
    person,
    syncLabel,
    ready,
    start,
    selectSpace,
    loadSpaces,
    refresh,
    save,
    comment,
    readDiscussion,
    attach,
    download,
    removeFile,
    enter,
    transfer,
    removeMember,
    leave,
  }
})
