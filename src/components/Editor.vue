<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import Sheet from './Sheet.vue'
import {
  attachmentAccept,
  attachmentLimit,
  cardMeta,
  describeEvent,
  formatSize,
  formatStamp,
  formatWhen,
  isClosed,
  localDate,
  personName,
  statusNames,
  type Draft,
  type Ticket,
} from '../domain'
import { useDesk, message } from '../store'
const props = defineProps<{ original?: Ticket }>()
const emit = defineEmits<{ close: [] }>()
const desk = useDesk()
const row = props.original
const draft = reactive<Draft>({
  title: row?.title ?? '',
  description: row?.description ?? '',
  status: row?.status ?? 'todo',
  assignee_ids: [...(row?.assignee_ids ?? [])],
  is_urgent: row?.is_urgent ?? false,
  is_private: row?.is_private ?? false,
  due_on: row?.due_on ?? null,
})
const busy = ref(false)
const removing = ref(false)
const error = ref('')
const remark = ref('')
const assignmentChoices = computed(() =>
  desk.orderedMembers.filter((member) => !member.left_at || draft.assignee_ids.includes(member.user_id)),
)
const comments = computed(() =>
  desk.board.comments
    .filter((item) => item.request_id === row?.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at)),
)
const discussion = ref<HTMLElement>()
const unreadCount = computed(() => comments.value.filter((c) => c.unread && c.author_id !== desk.user).length)
const readError = ref('')
let inFlight = false
let timer: number | undefined

function jumpToUnread() {
  const first = discussion.value?.querySelector<HTMLElement>('[data-unread-id]')
  first?.focus({ preventScroll: true })
  first?.scrollIntoView({ block: 'center' })
  scheduleRead()
}
function scheduleRead() {
  window.clearTimeout(timer)
  timer = window.setTimeout(markVisibleComments, 180)
}
async function markVisibleComments() {
  const dialog = discussion.value?.closest('dialog')
  if (!row || inFlight || !desk.ready || !dialog?.open ||
      document.visibilityState !== 'visible' || !document.hasFocus()) return
  const bounds = dialog.getBoundingClientRect()
  const header = dialog.querySelector('.sheet-head')?.getBoundingClientRect()
  const top = Math.max(0, bounds.top, header?.bottom ?? 0)
  const bottom = Math.min(window.innerHeight, bounds.bottom)
  const seen: string[] = []
  for (const item of discussion.value!.querySelectorAll<HTMLElement>('[data-unread-id]')) {
    const box = item.getBoundingClientRect()
    if (box.height && Math.min(bottom, box.bottom) - Math.max(top, box.top) >= Math.min(24, box.height / 2))
      seen.push(item.dataset.unreadId!)
  }
  if (!seen.length) return
  inFlight = true
  try {
    await desk.readDiscussion(row.id, seen)
    readError.value = ''
    // Another comment may have arrived or scrolled into view during this write.
    if (discussion.value && comments.value.some((c) => c.unread && !seen.includes(c.id))) scheduleRead()
  } catch (cause) {
    readError.value = message(cause)
  } finally {
    inFlight = false
  }
}
watch([comments, discussion, () => desk.ready], scheduleRead, { flush: 'post' })
onMounted(() => {
  document.addEventListener('scroll', scheduleRead, true)
  document.addEventListener('visibilitychange', scheduleRead)
  window.addEventListener('focus', scheduleRead)
  window.addEventListener('resize', scheduleRead)
  scheduleRead()
})
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  document.removeEventListener('scroll', scheduleRead, true)
  document.removeEventListener('visibilitychange', scheduleRead)
  window.removeEventListener('focus', scheduleRead)
  window.removeEventListener('resize', scheduleRead)
})
const history = computed(() =>
  desk.board.events
    .filter((item) => item.request_id === row?.id)
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at) || b.version - a.version),
)
const files = computed(() =>
  desk.board.attachments
    .filter((item) => item.request_id === row?.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at)),
)
const overdue = computed(
  () =>
    !!draft.due_on &&
    draft.due_on < localDate() &&
    !(row?.archived ?? false) &&
    !isClosed(draft.status),
)
const dueValue = computed({
  get: () => draft.due_on ?? '',
  set: (value: string) => {
    draft.due_on = value || null
  },
})
const nameOf = (id: string | null) => personName(desk.board.members, id)
const metaLine = computed(() => (row ? cardMeta({ ...row, due_on: draft.due_on }) : ''))
function eventActor(actorId: string, actorName: string) {
  const live = nameOf(actorId)
  if (live === '已离开的成员') return `${actorName}（已离开）`
  return live
}
function canRemove(file: { author_id: string }) {
  return (
    file.author_id === desk.user || row?.author_id === desk.user || desk.person?.role === 'owner'
  )
}
async function run(operation: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await operation()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busy.value = false
  }
}
async function submit(action: 'save' | 'archive' | 'delete') {
  await run(async () => {
    await desk.save(
      action === 'delete' ? null : draft,
      row,
      action === 'archive' ? !row?.archived : !!row?.archived,
    )
    emit('close')
  })
}
async function sendRemark() {
  if (!row) return
  await run(async () => {
    await desk.comment(row.id, remark.value)
    remark.value = ''
  })
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !row) return
  await run(() => desk.attach(row.id, file))
}
</script>
<template>
  <Sheet
    :title="removing ? '永久删除需求' : row ? '需求详情' : '新建需求'"
    :busy="busy"
    @close="emit('close')"
  >
    <div v-if="removing">
      <p>
        删除「{{
          row?.title
        }}」后，空间里的所有成员都将无法恢复它。备注、变更记录和附件也会一并删除。
      </p>
      <div class="actions">
        <button @click="removing = false">返回</button
        ><button class="danger" :disabled="busy" @click="submit('delete')">确认删除</button>
      </div>
    </div>
    <template v-else>
      <button v-if="unreadCount" type="button" @click="jumpToUnread">查看未读讨论（{{ unreadCount }}）</button>
      <form @submit.prevent="submit('save')">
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
          <p class="date-readout">
            <span>提交日期</span>
            <b>{{ row ? formatStamp(row.created_at, true) : '保存时自动记录' }}</b>
          </p>
          <label
            >截止日期<input
              v-model="dueValue"
              type="date"
              :disabled="!!row && row.author_id !== desk.user"
          /></label>
        </div>
        <small v-if="!draft.due_on">截止日期可以留空。</small>
        <small v-if="overdue" class="overdue-note">已超过截止日期。</small>
        <label>状态
          <select v-model="draft.status" :disabled="row?.archived">
            <option v-for="(name, key) in statusNames" :value="key">{{ name }}</option>
          </select>
        </label>
        <fieldset class="assignees" :disabled="row?.is_private && row.author_id !== desk.user">
          <legend>处理人（可多选）</legend>
          <div class="assignee-choices">
            <label v-for="member in assignmentChoices" :key="member.user_id">
              <input type="checkbox" v-model="draft.assignee_ids" :value="member.user_id" />
              {{ nameOf(member.user_id) }}
            </label>
          </div>
          <small>{{ draft.assignee_ids.length ? '已选 ' + draft.assignee_ids.length + ' 人' : '待指派' }}</small>
        </fieldset>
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
        <small v-if="draft.is_private && !draft.assignee_ids.length && !row?.released_private_assignment">请在上方选择处理人。</small>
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
      <section v-if="row" class="detail-block" aria-labelledby="files-title">
        <h3 id="files-title">附件</h3>
        <p v-if="!files.length" class="hint">还没有附件。</p>
        <div v-for="file in files" :key="file.id" class="file-row">
          <span
            ><b>{{ file.file_name }}</b
            ><small>{{ formatSize(file.byte_size) }} · {{ file.author_name }}</small></span
          >
          <button type="button" :disabled="busy" @click="run(() => desk.download(file))">
            下载 {{ file.file_name }}
          </button>
          <button
            v-if="canRemove(file)"
            type="button"
            class="text"
            :disabled="busy"
            @click="run(() => desk.removeFile(file))"
          >
            移除
          </button>
        </div>
        <label
          >添加附件<input type="file" :accept="attachmentAccept" :disabled="busy" @change="upload"
        /></label>
        <small
          >单个文件不超过
          {{
            attachmentLimit / 1024 / 1024
          }}
          MB。支持图片（JPG、PNG、GIF、WEBP）和常见文档（PDF、TXT、CSV、Word、Excel、PPT）。私密需求的附件只有提出人和当前处理人能看到。</small
        >
      </section>
      <section v-if="row" ref="discussion" class="detail-block" aria-labelledby="comments-title">
        <h3 id="comments-title">讨论</h3>
        <p class="hint">备注不会改写上面的描述。只有能看到这条需求的成员能查看和发表。</p>
        <p v-if="readError" role="alert">同步已读状态失败：{{ readError }} <button @click="scheduleRead">重试</button></p>
        <p v-if="!comments.length" class="hint">还没有备注。</p>
        <article v-for="item in comments" :key="item.id" class="thread-item" tabindex="-1"
          :data-unread-id="item.unread && item.author_id !== desk.user ? item.id : undefined">
          <header>
            <b>{{ item.author_name }}</b><small>{{ formatWhen(item.created_at) }}</small>
          </header>
          <p>{{ item.body }}</p>
        </article>
        <label
          >备注<textarea
            v-model="remark"
            maxlength="2000"
            rows="3"
            placeholder="补充意见、问题或决定"
          />
        </label>
        <button type="button" :disabled="busy || !remark.trim()" @click="sendRemark">
          发表备注
        </button>
      </section>
      <section v-if="row" class="detail-block" aria-labelledby="history-title">
        <h3 id="history-title">变更记录</h3>
        <p v-if="!history.length" class="hint">
          {{ nameOf(row.updated_by) }} · {{ formatWhen(row.updated_at) }} · 最近一次更新
        </p>
        <article v-for="item in history" :key="item.id" class="thread-item">
          <header>
            <b>{{ eventActor(item.actor_id, item.actor_name) }}</b>
            ><small>{{ formatWhen(item.changed_at) }}</small>
          </header>
          <p>{{ describeEvent(item, nameOf) }}</p>
        </article>
        <small>清单上显示为 {{ metaLine }}。</small>
      </section>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </Sheet>
</template>
