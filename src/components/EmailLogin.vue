<script setup lang="ts">
import { ref } from 'vue'
import { authRedirectTo, cloud, passwordRecovery } from '../cloud'
import { message } from '../store'
import Access from './Access.vue'

const passwordMode = ref(import.meta.env.VITE_TEAMDESK_LOGIN_METHOD === 'password')
const email = ref('')
const sentTo = ref('')
const feedback = ref('')
const busy = ref(false)

async function sendLink() {
  if (!cloud || busy.value) return
  const address = email.value.trim()
  busy.value = true
  feedback.value = ''
  try {
    const result = await cloud.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: authRedirectTo(), shouldCreateUser: true },
    })
    if (result.error) throw result.error
    sentTo.value = address
    feedback.value = '请打开邮件并点击登录链接。点击后即可进入 TeamDesk，无需输入验证码。'
  } catch (cause) {
    feedback.value = message(cause)
  } finally {
    busy.value = false
  }
}
function changeEmail() {
  sentTo.value = ''
  feedback.value = ''
}
</script>
<template>
  <Access v-if="passwordMode || passwordRecovery" mode="account" />
  <form v-else @submit.prevent="sendLink">
    <h1>登录 TeamDesk</h1>
    <p>使用受邀邮箱登录后，将自动加入对应的团队空间。我们会发送一封验证邮件，点击邮件中的链接即可登录。</p>
    <label
      >邮箱<input v-model="email" type="email" autocomplete="email" required :readonly="!!sentTo"
    /></label>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
    <div class="actions">
      <button v-if="sentTo" type="button" class="text" :disabled="busy" @click="changeEmail">
        更换邮箱
      </button>
      <button class="primary push" :disabled="busy">
        {{ busy ? '请稍候…' : sentTo ? '重新发送验证邮件' : '发送验证邮件' }}
      </button>
    </div>
  </form>
  <button
    v-if="!passwordRecovery"
    type="button"
    class="text"
    :disabled="busy"
    @click="passwordMode = !passwordMode"
  >
    {{ passwordMode ? '使用邮箱链接登录' : '使用密码登录' }}
  </button>
</template>
