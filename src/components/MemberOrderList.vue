<script setup lang="ts">
import { nextTick, ref } from 'vue'

const emit = defineEmits<{ move: [source: string, target: string] }>()
const root = ref<HTMLElement>()
const source = ref('')
const target = ref('')

function memberAt(element: EventTarget | null) {
  return element instanceof Element
    ? (element.closest<HTMLElement>('[data-member-id]')?.dataset.memberId ?? '')
    : ''
}
function start(event: DragEvent) {
  if (
    !(event.target instanceof Element) ||
    !event.target.closest('.member-grip') ||
    !event.dataTransfer
  )
    return
  source.value = memberAt(event.target)
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('application/x-teamdesk-member', source.value)
}
function hover(event: DragEvent) {
  if (!source.value) return
  const id = memberAt(event.target)
  target.value = id === source.value ? '' : id
  if (target.value) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  }
}
function clear() {
  source.value = ''
  target.value = ''
}
function drop(event: DragEvent) {
  const id = memberAt(event.target)
  if (source.value && id && id !== source.value) {
    event.preventDefault()
    emit('move', source.value, id)
  }
  clear()
}
function keydown(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLElement) || !event.target.matches('.member-grip')) return
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }
  const step = steps[event.key]
  if (!step || !root.value) return
  event.preventDefault()
  const handles = [...root.value.querySelectorAll<HTMLElement>('.member-grip')]
  const adjacent = handles[handles.indexOf(event.target) + step]
  if (adjacent) {
    const handle = event.target
    emit('move', memberAt(handle), memberAt(adjacent))
    void nextTick(() => handle.focus())
  }
}
</script>

<template>
  <div
    ref="root"
    @dragstart="start"
    @dragover="hover"
    @dragleave="target = ''"
    @dragend="clear"
    @drop="drop"
    @keydown="keydown"
  >
    <slot :target="target" />
  </div>
</template>
