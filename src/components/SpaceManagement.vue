<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { Copy, Check } from 'lucide-vue-next'
import { cloud } from '../cloud'
import { message, useDesk } from '../store'
import { retentionNotice } from '../domain'
import MemberOrderList from './MemberOrderList.vue'
import MemberGrip from './MemberGrip.vue'

const props = defineProps<{ space: string }>()
const desk = useDesk()
const code = ref('')
const expiry = ref('')
const inviteError = ref('')
const copyFeedback = ref('')
const copied = ref(false)
const input = ref<HTMLInputElement>()
const recipient = ref('')
const sending = ref(false)
const emailFeedback = ref('')
const emailError = ref('')
const actionError = ref('')
const actionNote = ref('')
const pending = ref('')
const rotating = ref(false)
let request = 0
let timer: number | undefined
let deadline = 0

function applyCode(data: { code: string; expires_at: string; valid_seconds: number }) {
  code.value = data.code
  expiry.value = new Date(data.expires_at).toLocaleString('zh-CN', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  const delay = Math.max(1000, data.valid_seconds * 1000)
  deadline = Date.now() + delay
  timer = window.setTimeout(loadCode, delay)
}

async function loadCode() {
  const seq = ++request
  window.clearTimeout(timer)
  code.value = ''
  copied.value = false
  copyFeedback.value = ''
  inviteError.value = ''
  if (!cloud || !desk.ready) return
  try {
    const { data, error } = await cloud.rpc('workspace_invite_code', { space: props.space })
    if (seq !== request) return
    if (error?.code === 'PGRST202') throw Error('请先在团队项目中运行 0.4.0 升级 SQL。')
    if (error) throw error
    applyCode(data)
  } catch (cause) {
    if (seq === request) inviteError.value = message(cause)
  }
}
watch(() => desk.ready, loadCode, { immediate: true })
watch(
  () => desk.board.invite_rotated_at,
  (value, previous) => {
    if (value && value !== previous) void loadCode()
  },
)
onUnmounted(() => {
  ++request
  window.clearTimeout(timer)
})

async function copy() {
  if (!input.value || !code.value) return
  if (Date.now() >= deadline) {
    await loadCode()
    return
  }
  const current = code.value
  try {
    await navigator.clipboard.writeText(current)
  } catch {
    if (current !== code.value || !input.value) return
    input.value.focus()
    input.value.select()
    let success = false
    try {
      success = document.execCommand('copy')
    } catch {
      /* The selected code is available for manual copy. */
    }
    if (!success) {
      copied.value = false
      copyFeedback.value = '邀请码已选中，请按 ⌘C 或 Ctrl+C 复制。'
      return
    }
  }
  if (current === code.value) {
    copied.value = true
    copyFeedback.value = '邀请码已复制'
  }
}
async function inviteByEmail() {
  if (!cloud || sending.value) return
  sending.value = true
  emailFeedback.value = emailError.value = ''
  const address = recipient.value.trim()
  try {
    const { error } = await cloud.rpc('invite_by_email', { space: props.space, recipient: address })
    if (error) throw error
    emailFeedback.value = address + ' 已获邀请。请告诉同事在 7 天内用这个邮箱登录团队版。'
    recipient.value = ''
  } catch (cause) {
    emailError.value = message(cause)
  } finally {
    sending.value = false
  }
}
async function rotate() {
  if (!cloud || rotating.value) return
  rotating.value = true
  actionError.value = ''
  actionNote.value = ''
  try {
    const { data, error } = await cloud.rpc('rotate_workspace_code', { space: props.space })
    if (error?.code === 'PGRST202') throw Error('请先在团队项目运行 0.4.2 升级 SQL。')
    if (error) throw error
    ++request
    window.clearTimeout(timer)
    applyCode(data)
    actionNote.value = '旧邀请码已作废。请把新码发给仍在空间里的同事。'
  } catch (cause) {
    actionError.value = message(cause)
  } finally {
    rotating.value = false
  }
}
async function run(operation: () => Promise<unknown>, note: string) {
  actionError.value = ''
  actionNote.value = ''
  try {
    await operation()
    pending.value = ''
    actionNote.value = note
  } catch (cause) {
    actionError.value = message(cause)
  }
}
const activeMembers = computed(() => desk.orderedMembers.filter((member) => !member.left_at))
</script>
<template>
  <section class="space-code" aria-labelledby="code-title">
    <h2 id="code-title">工作空间邀请码</h2>
    <template v-if="code">
      <div class="code-actions">
        <input
          ref="input"
          aria-label="当前空间邀请码"
          :value="code"
          readonly
          @focus="input?.select()"
        />
        <button class="primary" aria-label="复制邀请码" @click="copy">
          <component :is="copied ? Check : Copy" :size="15" />{{ copied ? '已复制' : '复制' }}
        </button>
      </div>
      <small
        >有效至
        {{ expiry }}。同事登录后，在「加入空间」粘贴此码即可。七天后再次查看会自动换码。</small
      >
      <p v-if="copyFeedback" role="status">{{ copyFeedback }}</p>
      <button
        v-if="desk.person?.role === 'owner'"
        type="button"
        :disabled="rotating || !desk.ready"
        @click="rotate"
      >
        {{ rotating ? '正在更换…' : '作废并更换邀请码' }}
      </button>
      <small v-if="desk.person?.role === 'owner'"
        >更换后，旧码立即失效。离开的成员不能再用它加入。有人离开或被移出时，邀请码也会自动更换。</small
      >
    </template>
    <p v-else-if="!cloud">
      本机体验空间没有团队邀请码。连接团队项目后，所有者可以提前作废共享邀请码并换发新码。
    </p>
    <p v-else-if="inviteError" role="alert">
      {{ inviteError }} <button @click="loadCode">重试</button>
    </p>
    <p v-else role="status">{{ desk.ready ? '正在获取邀请码…' : '等待工作空间同步…' }}</p>
  </section>
  <p class="notice">{{ retentionNotice }}</p>
  <p v-if="desk.person?.role === 'owner'" class="notice">
    你是空间所有者。请先把所有权移交给其他成员，才能离开。空间不能没有所有者。
  </p>
  <h2 class="members-heading">
    成员列表 <small>{{ activeMembers.length }} 人</small>
  </h2>
  <MemberOrderList @move="desk.moveMember" v-slot="{ target }">
    <div
      v-for="person in activeMembers"
      :key="person.user_id"
      class="member-line"
      :data-member-id="person.user_id !== desk.user ? person.user_id : undefined"
      :class="{ 'order-target': target === person.user_id }"
    >
      <span class="avatar">{{ person.display_name[0] }}</span>
      <b>{{ person.display_name }}</b>
      <span v-if="person.user_id === desk.user" class="self">我</span>
      <MemberGrip v-else :name="person.display_name" />
      <small>{{ person.role === 'owner' ? '所有者' : '成员' }}</small>
      <span
        v-if="person.user_id !== desk.user && desk.person?.role === 'owner'"
        class="member-actions"
      >
        <button type="button" @click="pending = 'transfer:' + person.user_id">
          把所有权移交给{{ person.display_name }}
        </button>
        <button type="button" @click="pending = 'remove:' + person.user_id">
          移出{{ person.display_name }}
        </button>
      </span>
    </div>
  </MemberOrderList>
  <div v-if="pending.startsWith('remove:')" class="notice">
    <p>确认移出这位成员？需求会保留。共享邀请码会立即更换，对方不能再用旧码加入。</p>
    <button type="button" @click="pending = ''">取消</button>
    <button
      type="button"
      class="danger"
      @click="
        run(
          () => desk.removeMember(pending.slice(7)),
          '已移出该成员，共享邀请码已更换。需求仍在空间中。',
        )
      "
    >
      确认移出
    </button>
  </div>
  <div v-if="pending.startsWith('transfer:')" class="notice">
    <p>移交后，你将成为普通成员，然后才能离开空间。</p>
    <button type="button" @click="pending = ''">取消</button>
    <button
      type="button"
      class="primary"
      @click="run(() => desk.transfer(pending.slice(9)), '所有权已移交。你现在可以离开空间。')"
    >
      确认移交
    </button>
  </div>
  <div class="actions">
    <button type="button" :disabled="!desk.ready" @click="run(() => desk.leave(), '')">
      离开这个空间
    </button>
  </div>
  <p v-if="actionNote" role="status" class="notice">{{ actionNote }}</p>
  <p v-if="actionError" role="alert" class="error">{{ actionError }}</p>
  <form v-if="cloud && desk.person?.role === 'owner'" @submit.prevent="inviteByEmail">
    <label
      >按邮箱邀请<input type="email" v-model="recipient" placeholder="同事的邮箱" required
    /></label>
    <button :disabled="sending || !desk.ready">允许此邮箱加入</button>
    <p v-if="emailFeedback" role="status" class="notice">{{ emailFeedback }}</p>
    <p v-if="emailError" role="alert" class="error">{{ emailError }}</p>
  </form>
</template>
