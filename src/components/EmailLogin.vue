<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { cloud } from '../cloud'
import { message } from '../store'
import Access from './Access.vue'

const passwordMode = ref(import.meta.env.VITE_TEAMDESK_LOGIN_METHOD === 'password')
const email = ref('')
const sentTo = ref('')
const token = ref('')
const feedback = ref('')
const busy = ref(false)
const codeInput = ref<HTMLInputElement>()

async function requestCode() {
  if (!cloud || busy.value) return
  const address = email.value.trim()
  busy.value = true
  feedback.value = ''
  try {
    const result = await cloud.auth.signInWithOtp({ email: address })
    if (result.error) throw result.error
    sentTo.value = address
    token.value = ''
    feedback.value = '请查看 ' + address + ' 收到的登录验证码。'
    await nextTick()
    codeInput.value?.focus()
  } catch (cause) {
    feedback.value = message(cause)
  } finally {
    busy.value = false
  }
}
async function verify() {
  if (!cloud || busy.value) return
  busy.value = true
  feedback.value = ''
  try {
    const result = await cloud.auth.verifyOtp({
      email: sentTo.value,
      token: token.value.trim(),
      type: 'email',
    })
    if (result.error) throw result.error
  } catch (cause) {
    feedback.value = message(cause)
  } finally {
    busy.value = false
  }
}
function changeEmail() {
  sentTo.value = ''
  token.value = ''
  feedback.value = ''
}
</script>
<template>
  <Access v-if="passwordMode" mode="account" />
  <form v-else @submit.prevent="sentTo ? verify() : requestCode()">
    <h1>登录 TeamDesk</h1>
    <p>使用受邀邮箱登录后，将自动加入对应的团队空间。</p>
    <label v-if="!sentTo"
      >邮箱<input v-model="email" type="email" autocomplete="email" required
    /></label>
    <label v-else
      >邮箱验证码<input
        ref="codeInput"
        v-model="token"
        autocomplete="one-time-code"
        inputmode="numeric"
        pattern="[0-9]+"
        required
    /></label>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
    <div class="actions">
      <button v-if="sentTo" type="button" class="text" :disabled="busy" @click="changeEmail">
        更换邮箱
      </button>
      <button class="primary push" :disabled="busy">
        {{ busy ? '请稍候…' : sentTo ? '验证并进入空间' : '获取邮箱验证码' }}
      </button>
    </div>
    <button v-if="sentTo" type="button" class="text" :disabled="busy" @click="requestCode">
      重新发送
    </button>
  </form>
  <button type="button" class="text" :disabled="busy" @click="passwordMode = !passwordMode">
    {{ passwordMode ? '使用邮箱验证码' : '使用密码登录' }}
  </button>
</template>
