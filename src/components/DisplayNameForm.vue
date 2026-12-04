<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { message, useDesk } from '../store'

const desk = useDesk()
const current = computed(() => desk.person?.display_name ?? desk.accountName)
const name = ref(current.value)
const busy = ref(false)
const feedback = ref('')
watch(current, (value, previous) => {
  if (name.value === previous) name.value = value
})
async function save() {
  if (busy.value) return
  busy.value = true
  feedback.value = ''
  try {
    await desk.rename(name.value)
    name.value = name.value.trim()
    feedback.value = '显示名称已保存'
  } catch (cause) {
    feedback.value = message(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <form @submit.prevent="save">
    <label
      >我的显示名称<input
        v-model="name"
        required
        maxlength="40"
        autocomplete="nickname"
        @input="feedback = ''"
    /></label>
    <button :disabled="busy || !name.trim() || name.trim() === current">保存名称</button>
    <p v-if="feedback" role="status" class="notice">{{ feedback }}</p>
  </form>
</template>
