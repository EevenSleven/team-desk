<script setup lang="ts">
import { computed, ref } from 'vue'
import { authRedirectTo, cloud, passwordRecovery, saveConnection } from '../cloud'
import { message } from '../store'
import { recoveryMailError } from '../recovery'
import PasswordField from './PasswordField.vue'
const props = defineProps<{ mode: 'account' | 'connect' }>()
const emit = defineEmits<{ done: [] }>()
const register = ref(false)
const recover = ref(false)
const sent = ref(false)
const email = ref(''),
  password = ref(''),
  confirmation = ref(''),
  name = ref(''),
  url = ref(''),
  key = ref('')
const busy = ref(false),
  feedback = ref('')
const confirmationField = ref<InstanceType<typeof PasswordField>>()
const checkedConfirmation = ref(false)
const confirming = computed(
  () => register.value || passwordRecovery.value || (recover.value && sent.value),
)
const mismatch = computed(() =>
  checkedConfirmation.value && password.value !== confirmation.value
    ? '两次输入的密码不一致，请重新确认。'
    : '',
)
function resetSecrets() {
  sent.value = false
  password.value = ''
  confirmation.value = ''
  checkedConfirmation.value = false
  feedback.value = ''
}
function changeMode() {
  register.value = !register.value
  recover.value = false
  resetSecrets()
}
function backToLogin() {
  register.value = false
  recover.value = false
  resetSecrets()
}
function showRecover() {
  recover.value = true
  register.value = false
  sent.value = false
  password.value = ''
  confirmation.value = ''
  checkedConfirmation.value = false
  feedback.value = ''
}
async function submit() {
  if (busy.value) return
  if (props.mode === 'account' && confirming.value) {
    checkedConfirmation.value = true
    if (mismatch.value) {
      feedback.value = ''
      confirmationField.value?.focus()
      return
    }
  }
  busy.value = true
  feedback.value = ''
  try {
    if (props.mode === 'connect') {
      saveConnection(url.value, key.value)
      location.reload()
      return
    }
    if (!cloud) throw Error('请先连接项目')
    if (passwordRecovery.value) {
      const updated = await cloud.auth.updateUser({ password: password.value })
      if (updated.error) throw updated.error
      passwordRecovery.value = false
      return
    }
    if (recover.value) {
      const { error } = await cloud.auth.resetPasswordForEmail(email.value.trim(), {
        redirectTo: authRedirectTo(),
      })
      if (error) throw Error(recoveryMailError(error))
      sent.value = true
      feedback.value =
        '请打开邮件并点击重置链接。点击后即可在这里设置新密码。如果收件箱和垃圾箱都没有邮件，说明发信尚未配置成功，请联系管理员。'
      return
    }
    if (register.value) {
      const { error, data } = await cloud.auth.signUp({
        email: email.value.trim(),
        password: password.value,
        options: {
          data: { display_name: name.value.trim() },
          emailRedirectTo: authRedirectTo(),
        },
      })
      if (error) throw error
      if (!data.session) {
        changeMode()
        feedback.value = '请前往邮箱，点击验证链接即可登录。'
      }
    } else {
      const { error } = await cloud.auth.signInWithPassword({
        email: email.value.trim(),
        password: password.value,
      })
      if (error) throw error
    }
  } catch (cause) {
    feedback.value = message(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <form @submit.prevent="submit">
    <h1 v-if="mode === 'account'">
      {{
        passwordRecovery
          ? '设置新密码'
          : recover
            ? '找回密码'
            : register
              ? '注册 TeamDesk'
              : '登录 TeamDesk'
      }}
    </h1>
    <template v-if="mode === 'connect'"
      ><p>填入 TeamDesk 专用 Supabase 项目的公开连接信息。连接后，各成员使用自己的邮箱登录。</p>
      <label
        >项目地址<input
          v-model="url"
          type="url"
          required
          placeholder="https://项目编号.supabase.co"
      /></label>
      <label
        >客户端公钥<input
          v-model="key"
          required
          autocomplete="off"
          placeholder="sb_publishable_…" /></label
    ></template>
    <template v-else>
      <p v-if="passwordRecovery">你已点击重置邮件中的链接。请设置新密码，无需输入验证码。</p>
      <p v-else-if="recover && !sent">输入注册时使用的邮箱。重置邮件由团队的 Supabase 项目发送。</p>
      <p v-else-if="recover && sent">请点击邮件中的重置链接。链接会打开 TeamDesk 并让你设置新密码。</p>
      <label v-if="register">显示名称<input v-model="name" maxlength="40" required /></label>
      <label v-if="!passwordRecovery"
        >邮箱<input v-model="email" type="email" required autocomplete="email" :readonly="recover && sent"
      /></label>
      <template v-if="passwordRecovery">
        <PasswordField
          key="reset"
          v-model="password"
          label="新密码"
          :minlength="8"
          autocomplete="new-password"
        />
        <PasswordField
          ref="confirmationField"
          v-model="confirmation"
          label="确认新密码"
          autocomplete="new-password"
          :error="mismatch"
        />
      </template>
      <template v-else-if="!recover">
        <PasswordField
          :key="register ? 'signup' : 'login'"
          v-model="password"
          label="密码"
          :minlength="register ? 8 : 1"
          :autocomplete="register ? 'new-password' : 'current-password'"
        />
        <PasswordField
          v-if="register"
          ref="confirmationField"
          v-model="confirmation"
          label="确认密码"
          autocomplete="new-password"
          :error="mismatch"
        />
      </template>
    </template>
    <p v-if="feedback" role="status" class="notice">{{ feedback }}</p>
    <div class="actions">
      <button
        v-if="mode === 'account' && !register && !recover && !passwordRecovery"
        class="text"
        type="button"
        :disabled="busy"
        @click="showRecover"
      >
        忘记密码
      </button>
      <button
        v-if="mode === 'account' && !recover"
        class="text"
        type="button"
        :disabled="busy"
        @click="changeMode"
      >
        {{ register ? '已有账号？登录' : '注册新账号' }}
      </button>
      <button
        v-if="mode === 'account' && recover"
        class="text"
        type="button"
        :disabled="busy"
        @click="backToLogin"
      >
        返回登录
      </button>
      <button class="primary push" :disabled="busy">
        {{
          busy
            ? '处理中…'
            : mode === 'connect'
              ? '连接项目'
              : passwordRecovery
                ? '设置新密码'
                : recover
                  ? '发送重置邮件'
                : register
                  ? '注册账号'
                  : '登录'
        }}
      </button>
    </div>
  </form>
</template>
