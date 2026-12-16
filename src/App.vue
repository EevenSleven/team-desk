<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  LayoutPanelTop,
  LockKeyhole,
  Layers3,
  UserRound,
  Archive,
  UsersRound,
  Settings2,
  Search,
  Plus,
  ChevronsUpDown,
  ArrowUpRight,
  CircleDot,
  Minus,
  PanelTop,
  Pin,
  Check,
  ChevronRight,
  ListFilter,
} from 'lucide-vue-next'
import { bundledProject, cloud, clearConnection } from './cloud'
import { useDesk, message } from './store'
import {
  visible,
  grouped,
  showUrgentLight,
  statusNames,
  cardMeta,
  isOverdue,
  personName,
  assigneeNames,
  type Grouping,
  type Status,
  type View,
  type Ticket,
} from './domain'
import {
  native,
  appVersion,
  mini,
  pinned,
  shortcut,
  launchAtLogin,
  activityEnabled,
  toggleActivity,
  notifyEnabled,
  loadDesktop,
  togglePin,
  toggleMini,
  toggleLaunch,
  toggleNotify,
} from './desktop'
import Sheet from './components/Sheet.vue'
import Access from './components/Access.vue'
import EmailLogin from './components/EmailLogin.vue'
import SpaceManagement from './components/SpaceManagement.vue'
import Workspace from './components/Workspace.vue'
import Editor from './components/Editor.vue'
import MemberOrderList from './components/MemberOrderList.vue'
import MemberGrip from './components/MemberGrip.vue'
import { illustratedThemes, themes, theme, setTheme } from './appearance'
import DisplayNameForm from './components/DisplayNameForm.vue'
import AccountDeletion from './components/AccountDeletion.vue'

const desk = useDesk()
const boardIllustration = computed(() => illustratedThemes[theme.value])
const deletionNotice = ref(sessionStorage.getItem('teamdesk:account-deleted') === '1')
sessionStorage.removeItem('teamdesk:account-deleted')
watch(
  () => desk.user,
  (user) => {
    if (user) deletionNotice.value = false
  },
)
const isMac = /Mac/.test(navigator.platform)
function resetConnection() {
  clearConnection()
  location.reload()
}
const view = ref<View>('all'),
  search = ref(''),
  grouping = ref<Grouping>('member'),
  statusFilter = ref<Status | ''>(''),
  assigneeFilter = ref(''),
  urgentOnly = ref(false),
  filtersOpen = ref(false)
type Panel = 'edit' | 'spaces' | 'connect' | ''
const panel = ref<Panel>('')
const page = ref<'board' | 'settings' | 'management'>('board')
const original = ref<Ticket>()
const notice = ref('')
const tabs = [
  { id: 'all', label: '全部需求', icon: Layers3 },
  { id: 'mine', label: '我的需求', icon: UserRound },
  { id: 'archive', label: '已归档', icon: Archive },
] as const
const unreadRequests = computed(() => new Set(
  desk.board.comments.filter((item) => item.unread && item.author_id !== desk.user).map((item) => item.request_id),
))
const title = computed(() => tabs.find((tab) => tab.id === view.value)?.label)
const activeMembers = computed(() => desk.board.members.filter((member) => !member.left_at))
const rows = computed(() =>
  visible(desk.board.requests, view.value, desk.user, search.value, {
    status: statusFilter.value,
    assignee: assigneeFilter.value,
    urgent: urgentOnly.value,
  }),
)
const groups = computed(() =>
  grouped(
    rows.value,
    desk.orderedMembers,
    view.value === 'all' &&
      !search.value.trim() &&
      !statusFilter.value &&
      !assigneeFilter.value &&
      !urgentOnly.value,
    grouping.value,
  ),
)
const spaceName = computed(
  () => desk.spaces.find((space) => space.id === desk.active)?.name ?? '工作空间',
)
const memberName = (id: string | null) => personName(desk.board.members, id)
const count = (value: View) => visible(desk.board.requests, value, desk.user).length
const color = (id: string) =>
  'tone' +
  (Math.max(
    desk.board.members.findIndex((m) => m.user_id === id),
    0,
  ) %
    4)
function edit(row?: Ticket) {
  original.value = row ? { ...row } : undefined
  panel.value = 'edit'
}
function chooseView(next: View) {
  page.value = 'board'
  view.value = next
  search.value = ''
}
function retry() {
  desk.error = ''
  void action(() => (desk.active ? desk.refresh() : desk.loadSpaces()))
}
function open(panelName: Panel | 'settings' | 'management') {
  notice.value = ''
  if (panelName === 'settings' || panelName === 'management') {
    page.value = panelName
    panel.value = ''
  } else panel.value = panelName
}
async function action(operation: () => Promise<unknown>) {
  notice.value = ''
  try {
    await operation()
  } catch (cause) {
    notice.value = message(cause)
  }
}
async function logout() {
  if (cloud) {
    const result = await cloud.auth.signOut({ scope: 'local' })
    if (result.error) throw result.error
  }
  panel.value = ''
}
function keydown(event: KeyboardEvent) {
  if (
    (event.metaKey || event.ctrlKey) &&
    event.key.toLowerCase() === 'n' &&
    !panel.value &&
    page.value === 'board' &&
    desk.ready
  ) {
    event.preventDefault()
    edit()
  }
}
let stop: (() => void) | undefined
watch(
  () => desk.board.requests,
  (requests) => {
    if (
      panel.value === 'edit' &&
      original.value &&
      !requests.some((row) => row.id === original.value?.id)
    ) {
      original.value = undefined
      panel.value = ''
    }
  },
)
onMounted(() => {
  stop = desk.start()
  void action(loadDesktop)
  window.addEventListener('keydown', keydown)
})
onUnmounted(() => {
  stop?.()
  window.removeEventListener('keydown', keydown)
})
watch(
  () => [desk.active, desk.user],
  () => {
    panel.value = ''
    search.value = ''
    page.value = 'board'
    view.value = 'all'
    grouping.value = 'member'
    statusFilter.value = ''
    assigneeFilter.value = ''
    urgentOnly.value = false
    filtersOpen.value = false
  },
)
</script>
<template>
  <div class="shell" :class="{ mini }">
    <aside>
      <div class="brand">
        <span class="mark"><LayoutPanelTop :size="23" :stroke-width="2.4" /></span>TeamDesk
      </div>
      <button
        class="space-switch"
        @click="open(cloud && desk.user ? 'spaces' : cloud ? 'settings' : 'connect')"
      >
        <span class="space-logo">{{ spaceName[0] }}</span><span>{{ spaceName }}</span
        ><ChevronsUpDown :size="15" />
      </button>
      <nav aria-label="需求视图">
        <div class="nav-label">工作台</div>
        <button
          v-for="tab in tabs"
          :key="tab.id"
          :aria-current="page === 'board' && view === tab.id ? 'page' : undefined"
          :class="{ selected: page === 'board' && view === tab.id }"
          @click="chooseView(tab.id)"
        >
          <component :is="tab.icon" :size="17" />{{ tab.label }}<small>{{ count(tab.id) }}</small>
        </button>
      </nav>
      <div class="side-aux">
        <button
          :disabled="!desk.active"
          :class="{ selected: page === 'management' }"
          :aria-current="page === 'management' ? 'page' : undefined"
          @click="open('management')"
        >
          <UsersRound :size="17" />空间管理</button
        ><button
          :class="{ selected: page === 'settings' }"
          :aria-current="page === 'settings' ? 'page' : undefined"
          @click="open('settings')"
        >
          <Settings2 :size="17" />设置
        </button>
      </div>
      <div class="profile">
        <span class="avatar">{{ desk.person?.display_name[0] ?? 'T' }}</span>
        <div>
          <strong>{{
            desk.person?.display_name || desk.accountName || desk.email || 'TeamDesk'
          }}</strong><small>{{ cloud ? '团队账号' : '本机体验账号' }}</small>
        </div>
      </div>
    </aside>
    <main>
      <header class="top">
        <span
          ><Layers3 :size="16" /> 工作空间 <ChevronRight :size="13" /> <b>{{ spaceName }}</b></span
        >
        <div class="top-actions">
          <small class="sync"><i />{{ desk.syncLabel }}</small
          ><button
            v-if="native"
            class="icon"
            :aria-label="mini ? '恢复完整窗口' : '迷你窗口'"
            :title="mini ? '恢复完整窗口' : '迷你窗口'"
            @click="action(toggleMini)"
          >
            <PanelTop :size="17" /></button
          ><button
            v-if="native"
            class="icon"
            :class="{ on: pinned }"
            title="切换置顶"
            aria-label="切换置顶"
            @click="action(togglePin)"
          >
            <Pin :size="16" /></button
          ><button
            class="icon narrow"
            :class="{ on: filtersOpen || statusFilter || assigneeFilter || urgentOnly }"
            aria-label="筛选需求"
            title="筛选需求"
            @click="filtersOpen = !filtersOpen"
          >
            <ListFilter :size="16" /></button
          ><button
            v-if="desk.active"
            class="icon narrow"
            aria-label="空间管理"
            title="空间管理"
            @click="open('management')"
          >
            <UsersRound :size="16" /></button
          ><button class="icon narrow" aria-label="设置" @click="open('settings')">
            <Settings2 :size="16" />
          </button>
        </div>
      </header>
      <div v-if="desk.error || (notice && !panel)" class="banner" role="alert">
        {{ desk.error || notice }}
        <button @click="retry">重试</button>
      </div>
      <section v-if="desk.loading" class="empty">正在打开工作空间…</section>
      <section v-else-if="page === 'settings'" class="content settings-page">
        <div class="intro">
          <div>
            <h1>设置</h1>
            <p>当前版本 {{ appVersion }}</p>
          </div>
          <button @click="page = 'board'">返回工作台</button>
        </div>
        <fieldset class="palette">
          <legend>页面配色</legend>
          <label
            v-for="(label, value) in themes"
            :key="value"
            :class="[value, { 'illustrated-theme': illustratedThemes[value] }]"
          >
            <input type="radio" name="theme" :checked="value === theme" @change="setTheme(value)" />
            <template v-if="illustratedThemes[value]">
              <span class="theme-caption"
                ><small>{{ illustratedThemes[value]?.edition }}</small
                ><strong>{{ label }}</strong></span
              >
            </template>
            <template v-else><span class="swatch" aria-hidden="true"></span>{{ label }}</template>
            <Check v-if="value === theme" :size="14" class="theme-check" aria-hidden="true" />
          </label>
        </fieldset>
        <DisplayNameForm v-if="desk.user" />
        <div class="setting">
          <b>工作空间</b
          ><button
            v-if="desk.user || !bundledProject"
            @click="open(cloud && desk.user ? 'spaces' : 'connect')"
          >
            {{ cloud && desk.user ? '切换 / 加入' : '连接项目' }} <ArrowUpRight :size="14" />
          </button>
        </div>
        <div v-if="desk.active" class="setting">
          <b>空间管理</b
          ><button @click="open('management')">
            {{ desk.board.members.length }} 人 <ChevronRight :size="14" />
          </button>
        </div>
        <template v-if="native"
          ><div class="setting">
            <b>开机启动</b
            ><button @click="action(toggleLaunch)">
              {{ launchAtLogin ? '已开启' : '已关闭' }}
            </button>
          </div>
          <div class="setting">
            <b>团队更新通知</b
            ><button @click="action(toggleNotify)">
              {{ notifyEnabled ? '已开启' : '已关闭' }}
            </button>
          </div>
          <div class="setting">
            <b>活动提示音与后台图标提醒</b>
            <button :aria-pressed="activityEnabled" @click="toggleActivity">
              {{ activityEnabled ? '已开启' : '已关闭' }}
            </button>
          </div>
          <div class="setting">
            <b>全局呼出快捷键</b
            ><small>{{
              shortcut ? (isMac ? '⌘ Shift Space' : 'Ctrl Shift Space') : '未注册，使用托盘呼出'
            }}</small>
          </div></template
        >
        <template v-if="cloud"
          ><div class="setting">
            <small>{{ desk.email }}</small><button v-if="desk.user" @click="action(logout)">
              退出账号
            </button>
          </div>
          <AccountDeletion
            v-if="desk.user"
            :key="desk.user"
            :email="desk.email"
            :user-id="desk.user"
          />
          <button v-if="!desk.user && !bundledProject" class="text" @click="resetConnection">
            恢复默认连接
          </button></template
        >
        <p v-else class="notice">当前需求保存在此设备。连接团队项目后，可邀请同事共享需求。</p>
      </section>
      <section v-else-if="page === 'management' && desk.active" class="content settings-page">
        <div class="intro">
          <h1>空间管理</h1>
          <button @click="page = 'board'">返回工作台</button>
        </div>
        <SpaceManagement :key="desk.user + ':' + desk.active" :space="desk.active" />
      </section>
      <section v-else-if="cloud && !desk.user" class="gate">
        <p v-if="deletionNotice" class="notice" role="status">账号已永久注销。</p>
        <EmailLogin /><button v-if="!bundledProject" class="text" @click="open('connect')">
          设置项目连接
        </button>
      </section>
      <section v-else-if="desk.leftMessage && !desk.active" class="gate">
        <h1>已离开空间</h1>
        <p>{{ desk.leftMessage }}</p>
      </section>
      <section v-else-if="!desk.active" class="gate">
        <h1>进入工作空间</h1>
        <p>如果你收到了邀请，请确认当前邮箱与受邀邮箱一致；创建团队的人可以在这里新建空间。</p>
        <button class="text" @click="action(() => desk.loadSpaces())">检查我的邀请</button>
        <Workspace /><button class="text" @click="action(logout)">退出账号</button>
      </section>
      <section v-else class="content board-page">
        <div class="intro" :class="{ 'illustrated-banner': boardIllustration }">
          <img
            v-if="boardIllustration"
            class="board-art"
            :src="boardIllustration.banner"
            alt=""
            width="1560"
            height="520"
          />
          <div class="board-heading">
            <h1>{{ view === 'all' ? '团队需求池' : title }}</h1>
            <p>
              {{ activeMembers.length }} 位成员 <span> / </span> {{ count(view) }} 项{{
                view === 'archive' ? '已归档' : ''
              }}需求
            </p>
          </div>
        </div>
        <div class="toolbar">
          <div class="filters" :class="{ open: filtersOpen }">
            <label
              >分组<select v-model="grouping" aria-label="分组方式">
                <option value="member">成员</option>
                <option value="author">提出人</option>
                <option value="assignee">处理人</option>
                <option value="status">状态</option>
              </select></label
            >
            <label
              >状态<select v-model="statusFilter" aria-label="筛选状态">
                <option value="">全部状态</option>
                <option v-for="(name, key) in statusNames" :key="key" :value="key">
                  {{ name }}
                </option>
              </select></label
            >
            <label
              >处理人<select v-model="assigneeFilter" aria-label="筛选处理人">
                <option value="">全部处理人</option>
                <option value="none">待指派</option>
                <option
                  v-for="member in activeMembers"
                  :key="member.user_id"
                  :value="member.user_id"
                >
                  {{ member.display_name }}
                </option>
              </select></label
            >
            <label class="privacy-choice"
              ><input type="checkbox" v-model="urgentOnly" />仅紧急</label
            >
            <button type="button" class="narrow" @click="filtersOpen = false">完成筛选</button>
          </div>
          <select class="mobile-tabs" v-model="view" aria-label="需求视图">
            <option v-for="tab in tabs" :key="tab.id" :value="tab.id">
              {{ tab.label }} ({{ count(tab.id) }})
            </option>
          </select>
          <div class="board-tools">
            <button class="primary add" :disabled="!desk.ready" @click="edit()">
              <Plus :size="17" />新建需求
            </button>
            <div class="search">
              <Search :size="15" /><input
                v-model="search"
                aria-label="搜索需求"
                placeholder="搜索需求"
              />
            </div>
          </div>
        </div>
        <MemberOrderList
          :key="desk.user + ':' + desk.active"
          class="group-grid"
          @move="desk.moveMember"
          v-slot="{ target }"
        >
          <div
            class="group"
            v-for="group in groups"
            :key="group.key"
            :data-member-id="
              group.user_id && group.user_id !== desk.user ? group.user_id : undefined
            "
            :class="{ 'order-target': target && group.user_id === target }"
          >
            <div class="group-head">
              <span v-if="group.user_id" class="avatar" :class="color(group.user_id)">{{
                group.title[0]
              }}</span>
              <h2>{{ group.title }}</h2>
              <span v-if="group.left" class="left-mark">已离开</span>
              <span v-if="group.user_id === desk.user" class="self">我</span
              ><small>{{ group.rows.length }} 项</small>
              <MemberGrip v-if="group.user_id && group.user_id !== desk.user" :name="group.title" />
            </div>
            <div
              class="group-list"
              :aria-label="group.title + '的需求清单'"
              role="region"
              tabindex="0"
            >
              <p v-if="!group.rows.length" class="group-empty">暂无需求</p>
              <button
                v-for="row in group.rows"
                :key="row.id"
                class="ticket"
                :class="{ overdue: isOverdue(row) }"
                @click="edit(row)"
              >
                <span class="status-icon" :class="row.status"
                  ><Check v-if="row.status === 'done'" :size="14" /><CircleDot
                    v-else-if="row.status === 'doing'"
                    :size="15" /><Minus v-else :size="14" /></span
                ><span
                  v-if="unreadRequests.has(row.id)"
                  class="discussion-light" role="img" aria-label="有未读讨论" title="有未读讨论"
                ></span
                ><span
                  v-else-if="showUrgentLight(row, desk.user)"
                  class="urgent-light"
                  role="img"
                  aria-label="指派给我的紧急需求"
                  title="指派给我的紧急需求"
                ></span
                ><span class="ticket-text"
                  ><strong>{{ row.title }}</strong
                  ><small
                    >{{ cardMeta(row) }} ·
                    <template v-if="grouping === 'member' && group.user_id !== row.author_id"
                      >提出人 · {{ memberName(row.author_id) }}</template
                    ><template v-else>处理人 · {{ assigneeNames(row.assignee_ids, memberName) }}</template
                    ><template v-if="row.description"> ｜ {{ row.description }}</template></small
                  ></span
                ><span
                  v-if="row.is_private"
                  class="private-mark"
                  title="仅提出人和当前处理人可见"
                  aria-label="私密需求"
                  ><LockKeyhole :size="15" /></span
                ><span v-if="isOverdue(row)" class="pill overdue">逾期</span
                ><span class="pill" :class="row.status">{{ statusNames[row.status] }}</span>
              </button>
            </div>
          </div>
        </MemberOrderList>
        <div v-if="!groups.length" class="empty">
          <Archive :size="28" />
          <h3>
            {{
              search ? '没有匹配的需求' : view === 'archive' ? '还没有归档需求' : '这里还没有需求'
            }}
          </h3>
          <p>
            {{
              search
                ? '换个关键词试试。'
                : view === 'archive'
                  ? '打开已完成或已驳回的需求，选择「归档」。'
                  : '点击「新建需求」记录第一项。'
            }}
          </p>
        </div>
      </section>
    </main>
  </div>
  <Editor v-if="panel === 'edit'" :original="original" @close="panel = ''" />
  <Sheet
    v-else-if="panel"
    :title="{ connect: '连接团队项目', spaces: '工作空间' }[panel]"
    @close="panel = ''"
  >
    <Workspace v-if="panel === 'spaces'" @done="panel = ''" />
    <Access v-else-if="panel === 'connect'" mode="connect" />
    <p v-if="notice" class="error" role="alert">{{ notice }}</p>
  </Sheet>
</template>
