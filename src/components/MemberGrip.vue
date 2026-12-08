<script setup lang="ts">
import { GripVertical } from 'lucide-vue-next'
defineProps<{ name: string }>()
</script>

<template>
  <button
    type="button"
    class="member-grip"
    draggable="true"
    :aria-label="'调整' + name + '的位置'"
    title="拖到其他成员的位置，或用方向键移动"
  >
    <GripVertical :size="16" aria-hidden="true" />
  </button>
</template>
