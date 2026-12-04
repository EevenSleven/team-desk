<script setup lang="ts">
import { ref, useId } from 'vue'
import { Eye, EyeOff } from 'lucide-vue-next'

defineProps<{
  label: string
  autocomplete: 'current-password' | 'new-password'
  minlength?: number
  error?: string
}>()
const value = defineModel<string>({ required: true })
const id = useId()
const input = ref<HTMLInputElement>()
const visible = ref(false)
const focus = () => input.value?.focus()
defineExpose({ focus })
</script>

<template>
  <div class="password-field">
    <label :for="id">{{ label }}</label>
    <div class="password-control">
      <input
        :id="id"
        ref="input"
        v-model="value"
        :type="visible ? 'text' : 'password'"
        :autocomplete="autocomplete"
        :minlength="minlength"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? id + '-error' : undefined"
        spellcheck="false"
        autocapitalize="none"
        required
      />
      <button
        class="icon"
        type="button"
        :aria-label="(visible ? '隐藏' : '显示') + label"
        :title="(visible ? '隐藏' : '显示') + label"
        :aria-controls="id"
        @mousedown.prevent
        @click="visible = !visible"
      >
        <component :is="visible ? EyeOff : Eye" :size="18" aria-hidden="true" />
      </button>
    </div>
    <p v-if="error" :id="id + '-error'" class="error" role="alert">{{ error }}</p>
  </div>
</template>
