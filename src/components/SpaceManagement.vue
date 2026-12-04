<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { Copy, Check } from 'lucide-vue-next'
import { cloud } from '../cloud'
import { message, useDesk } from '../store'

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
let request = 0
let timer: number | undefined
let deadline = 0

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
  } catch (cause) {
    if (seq === request) inviteError.value = message(cause)
  }
}
watch(() => desk.ready, loadCode, { immediate: true })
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
      <small>有效至 {{ expiry }}。同事登录后，在「加入空间」粘贴此码即可。</small>
      <p v-if="copyFeedback" role="status">{{ copyFeedback }}</p>
    </template>
    <p v-else-if="!cloud">本机体验空间没有团队邀请码。连接团队项目后即可邀请同事。</p>
    <p v-else-if="inviteError" role="alert">
      {{ inviteError }} <button @click="loadCode">重试</button>
    </p>
    <p v-else role="status">{{ desk.ready ? '正在获取邀请码…' : '等待工作空间同步…' }}</p>
  </section>
  <h2 class="members-heading">
    成员列表 <small>{{ desk.board.members.length }} 人</small>
  </h2>
  <div v-for="person in desk.board.members" :key="person.user_id" class="member-line">
    <span class="avatar">{{ person.display_name[0] }}</span><b>{{ person.display_name }}</b>
    <small>{{ person.role === 'owner' ? '所有者' : '成员' }}</small>
  </div>
  <form v-if="cloud && desk.person?.role === 'owner'" @submit.prevent="inviteByEmail">
    <label
      >按邮箱邀请<input type="email" v-model="recipient" placeholder="同事的邮箱" required
    /></label>
    <button :disabled="sending || !desk.ready">允许此邮箱加入</button>
    <p v-if="emailFeedback" role="status" class="notice">{{ emailFeedback }}</p>
    <p v-if="emailError" role="alert" class="error">{{ emailError }}</p>
  </form>
</template>
