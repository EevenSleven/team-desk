import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { RealtimeChannel, User } from '@supabase/supabase-js'
import { cloud, configError } from './cloud'
import { demoKey, demoSpace, demoUser, readDemo, renameDemo, writeDemo } from './demo'
import { conflict, validateDraft, type Board, type Draft, type Space, type Ticket } from './domain'
import { announce } from './desktop'

const empty = (): Board => ({ members: [], requests: [] })
export function message(error: unknown) {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message)
    : String(error)
}
export const useDesk = defineStore('desk', () => {
  const board = ref<Board>(empty())
  const spaces = ref<Space[]>([])
  const active = ref('')
  const user = ref('')
  const email = ref('')
  const accountName = ref('')
  const error = ref(configError)
  const connected = ref(false)
  const fresh = ref(false)
  const online = ref(navigator.onLine)
  const loading = ref(true)
  const ready = computed(() => !!active.value && (!cloud || (fresh.value && online.value)))
  const person = computed(() => board.value.members.find((member) => member.user_id === user.value))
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
    board.value = empty()
    if (cloud && channel) void cloud.removeChannel(channel)
    channel = null
  }
  async function refresh(notify = false) {
    if (!active.value) return
    const scope = epoch
    const seq = ++fetchId
    try {
      let next: Board
      if (!cloud) {
        next = readDemo()
        next.requests = next.requests.filter(
          (row) => !row.is_private || row.author_id === demoUser || row.assignee_id === demoUser,
        )
      } else {
        const { data, error: failure } = await cloud.rpc('board_snapshot', { space: active.value })
        if (failure) throw failure
        if (seq !== fetchId || scope !== epoch) return
        if (!data) {
          clearBoard()
          await loadSpaces()
          return
        }
        next = data
      }
      if (seq !== fetchId || scope !== epoch) return
      const old = new Map(board.value.requests.map((row) => [row.id, row]))
      const changed =
        fresh.value && notify
          ? next.requests.filter(
              (row) =>
                row.updated_by !== user.value &&
                (!old.has(row.id) || old.get(row.id)?.status !== row.status),
            )
          : []
      board.value = next
      fresh.value = true
      if (changed.length)
        announce(
          changed.length === 1 && !changed[0].is_private
            ? '需求更新 · ' + changed[0].title
            : changed.length + ' 条团队需求有更新',
        )
    } catch (cause) {
      if (scope === epoch && seq === fetchId) {
        fresh.value = false
        error.value = message(cause)
      }
    }
  }
  async function selectSpace(id: string) {
    clearBoard()
    active.value = id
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
      spaces.value.find((space) => space.id === (preferred ?? (active.value || joined)))?.id ??
      spaces.value[0]?.id
    if (id && id !== active.value) await selectSpace(id)
    if (!id) clearBoard()
  }
  async function session(next?: User) {
    if ((next?.id ?? '') === user.value && !loading.value) return
    clearBoard()
    spaces.value = []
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
    const draft = input && validateDraft(input)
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
      if (failure?.code === 'PGRST204' && failure.message.includes('is_urgent'))
        throw Error('请先在团队项目运行 0.3.0 升级 SQL，再保存需求。')
      if (failure?.code === 'PGRST204' && failure.message.includes('is_private'))
        throw Error('请先在团队项目运行 0.2.0 升级 SQL，再保存需求。')
      if (failure) throw failure
      if (!data?.length) {
        await refresh()
        throw Error(conflict)
      }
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
    await loadSpaces(result.data)
  }
  return {
    board,
    spaces,
    active,
    user,
    email,
    accountName,
    rename,
    error,
    loading,
    person,
    syncLabel,
    ready,
    start,
    selectSpace,
    loadSpaces,
    refresh,
    save,
    enter,
  }
})
