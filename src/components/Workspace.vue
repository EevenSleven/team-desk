<script setup lang="ts">
import { ref } from 'vue'
import { cloud } from '../cloud'
import { useDesk, message } from '../store'
const emit = defineEmits<{ done: [] }>()
const desk = useDesk()
const join = ref(false),
  busy = ref(false)
const value = ref(''),
  error = ref('')
async function switchSpace(event: Event) {
  await desk.selectSpace((event.target as HTMLSelectElement).value)
  emit('done')
}
function chooseMode(joinSpace: boolean) {
  join.value = joinSpace
  value.value = ''
}
async function submit() {
  busy.value = true
  error.value = ''
  try {
    await desk.enter(value.value.trim(), join.value)
    emit('done')
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <label v-if="desk.spaces.length"
    >当前空间<select :value="desk.active" @change="switchSpace">
      <option v-for="s in desk.spaces" :value="s.id">{{ s.name }}</option>
    </select></label
  >
  <form v-if="cloud" @submit.prevent="submit">
    <div class="tabs">
      <button type="button" :class="{ chosen: !join }" @click="chooseMode(false)">创建空间</button
      ><button type="button" :class="{ chosen: join }" @click="chooseMode(true)">加入空间</button>
    </div>
    <label
      >{{ join ? '邀请码' : '新空间名称'
      }}<input
        v-model="value"
        required
        :maxlength="join ? 100 : 80"
        :placeholder="join ? '粘贴同事分享的邀请码' : '例如：产品协作组'" /></label
    ><button class="primary" :disabled="busy">{{ join ? '加入空间' : '创建空间' }}</button>
  </form>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
</template>
