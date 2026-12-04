<script setup lang="ts">
import { reactive, ref } from 'vue'
import Sheet from './Sheet.vue'
import { isClosed, statusNames, type Draft, type Ticket } from '../domain'
import { useDesk, message } from '../store'
const props = defineProps<{ original?: Ticket }>()
const emit = defineEmits<{ close: [] }>()
const desk = useDesk()
const row = props.original
const draft = reactive<Draft>({
  title: row?.title ?? '',
  description: row?.description ?? '',
  status: row?.status ?? 'todo',
  assignee_id: row?.assignee_id ?? null,
  is_urgent: row?.is_urgent ?? false,
  is_private: row?.is_private ?? false,
})
const busy = ref(false)
const removing = ref(false)
const error = ref('')
async function submit(action: 'save' | 'archive' | 'delete') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await desk.save(
      action === 'delete' ? null : draft,
      row,
      action === 'archive' ? !row?.archived : !!row?.archived,
    )
    emit('close')
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Sheet
    :title="removing ? '永久删除需求' : row ? '需求详情' : '新建需求'"
    :busy="busy"
    @close="emit('close')"
  >
    <div v-if="removing">
      <p>删除「{{ row?.title }}」后，空间里的所有成员都将无法恢复它。</p>
      <div class="actions">
        <button @click="removing = false">返回</button
        ><button class="danger" :disabled="busy" @click="submit('delete')">确认删除</button>
      </div>
    </div>
    <form v-else @submit.prevent="submit('save')">
      <label
        >需求标题<input
          v-model="draft.title"
          autofocus
          required
          maxlength="120"
          placeholder="需要团队一起完成什么？"
      /></label>
      <label
        >描述<textarea
          v-model="draft.description"
          maxlength="4000"
          rows="4"
          placeholder="补充背景和期望结果（选填）"
        />
      </label>
      <div class="field-pair">
        <label
          >状态<select v-model="draft.status" :disabled="row?.archived">
            <option v-for="(name, key) in statusNames" :value="key">{{ name }}</option>
          </select></label
        >
        <label
          >处理人<select
            v-model="draft.assignee_id"
            :disabled="row?.is_private && row.author_id !== desk.user"
          >
            <option :value="null">待指派</option>
            <option v-for="m in desk.board.members" :value="m.user_id">{{ m.display_name }}</option>
          </select></label
        >
      </div>
      <label class="privacy-choice">
        <input
          type="checkbox"
          v-model="draft.is_urgent"
          :disabled="!!row && row.author_id !== desk.user"
        />
        紧急需求
      </label>
      <small v-if="draft.is_urgent">指派后，处理人会看到红灯提醒，直到需求完成或驳回。</small>
      <label class="privacy-choice">
        <input
          type="checkbox"
          v-model="draft.is_private"
          :disabled="!!row && row.author_id !== desk.user"
        />
        仅提出人和当前处理人可见
      </label>
      <small v-if="draft.is_private && !draft.assignee_id">请在上方选择处理人。</small>
      <div class="actions">
        <button
          v-if="row && (row.author_id === desk.user || desk.person?.role === 'owner')"
          type="button"
          class="text danger-text"
          :disabled="busy"
          @click="removing = true"
        >
          删除
        </button>
        <button
          v-if="row && isClosed(draft.status)"
          type="button"
          :disabled="busy"
          @click="submit('archive')"
        >
          {{ row.archived ? '移出归档' : '归档' }}
        </button>
        <button class="primary push" :disabled="busy || !desk.ready">
          {{ busy ? '保存中…' : '保存需求' }}
        </button>
      </div>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </Sheet>
</template>
