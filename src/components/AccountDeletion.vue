<script setup lang="ts">
import { ref } from 'vue'
import { deleteMyAccount } from '../cloud'
import { message } from '../store'
import PasswordField from './PasswordField.vue'

const props = defineProps<{ email: string; userId: string }>()
const opened = ref(false)
const password = ref('')
const confirmed = ref(false)
const busy = ref(false)
const feedback = ref('')

function cancel() {
  opened.value = false
  password.value = ''
  confirmed.value = false
  feedback.value = ''
}

async function submit() {
  if (busy.value || !confirmed.value || !password.value) return
  busy.value = true
  feedback.value = ''
  try {
    await deleteMyAccount(props.email, props.userId, password.value)
  } catch (error) {
    feedback.value = message(error)
  } finally {
    password.value = ''
    busy.value = false
  }
}
</script>

<template>
  <div class="setting">
    <b>账号管理</b>
    <button class="danger-text" :aria-expanded="opened" :disabled="opened" @click="opened = true">
      注销账号
    </button>
  </div>
  <form v-if="opened" @submit.prevent="submit" aria-label="注销账号确认">
    <p>将永久注销 {{ email }} 并退出所有工作空间。空间所有者须先在「空间管理」移交所有权。</p>
    <p>
      团队保留需求、讨论和附件，署名改为「已注销成员」。未完成需求会从你的清单移除。其他处理人继续负责，没有剩余处理人时显示「待指派」，私密需求继续保持私密。
    </p>
    <PasswordField v-model="password" label="当前密码" autocomplete="current-password" />
    <label class="privacy-choice"
      ><input
        v-model="confirmed"
        type="checkbox"
      />我确认永久注销，重新注册后需重新加入空间。</label
    >
    <p v-if="feedback" class="error" role="alert">{{ feedback }}</p>
    <div class="actions">
      <button type="button" :disabled="busy" @click="cancel">取消</button>
      <button class="danger push" :disabled="busy || !password || !confirmed">
        {{ busy ? '正在注销…' : '永久注销账号' }}
      </button>
    </div>
  </form>
</template>
