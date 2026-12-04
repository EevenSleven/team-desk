<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'
defineProps<{ title: string; busy?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
</script>
<template>
  <dialog ref="dialog" aria-labelledby="sheet-title" @cancel.prevent="!busy && emit('close')">
    <header class="sheet-head">
      <h2 id="sheet-title">{{ title }}</h2>
      <button class="icon" aria-label="关闭" :disabled="busy" @click="emit('close')">
        <X :size="18" />
      </button>
    </header>
    <slot />
  </dialog>
</template>
