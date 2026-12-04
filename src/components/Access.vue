<script setup lang="ts">
import { computed, ref } from 'vue'
import { cloud, saveConnection } from '../cloud'
import { message } from '../store'
import PasswordField from './PasswordField.vue'
const props = defineProps<{ mode: 'account' | 'connect' }>()
const emit = defineEmits<{ done: [] }>()
const register = ref(false)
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
const mismatch = computed(() =>
  checkedConfirmation.value && password.value !== confirmation.value
    ? '两次输入的密码不一致，请重新确认。'
    : '',
)
function changeMode() {
  register.value = !register.value
  password.value = ''
  confirmation.value = ''
  checkedConfirmation.value = false
  feedback.value = ''
}
async function submit() {
  if (busy.value) return
  if (props.mode === 'account' && register.value) {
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
    if (register.value) {
      const { error, data } = await cloud.auth.signUp({
        email: email.value.trim(),
        password: password.value,
        options: { data: { display_name: name.value.trim() } },
      })
      if (error) throw error
      if (!data.session) {
        changeMode()
        feedback.value = '请前往邮箱完成验证，然后回到 TeamDesk 登录。'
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
    <h1 v-if="mode === 'account'">{{ register ? '注册 TeamDesk' : '登录 TeamDesk' }}</h1>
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
    <template v-else
      ><label v-if="register">显示名称<input v-model="name" maxlength="40" required /></label>
      <label>邮箱<input v-model="email" type="email" required autocomplete="email" /></label>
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
    <p v-if="feedback" role="status" class="notice">{{ feedback }}</p>
    <div class="actions">
      <button
        v-if="mode === 'account'"
        class="text"
        type="button"
        :disabled="busy"
        @click="changeMode"
      >
        {{ register ? '已有账号？登录' : '注册新账号' }}
      </button>
      <button class="primary push" :disabled="busy">
        {{ busy ? '处理中…' : mode === 'connect' ? '连接项目' : register ? '注册账号' : '登录' }}
      </button>
    </div>
  </form>
</template>
