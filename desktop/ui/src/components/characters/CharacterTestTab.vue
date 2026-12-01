<script setup lang="ts">
import { onCatalogChange } from '../../shared/catalogSync'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AssistantOptions, { assistantConfig, defaultChoice } from './AssistantOptions.vue'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'
import type { AppearanceKey, Character } from '../../data/charactersStore'
import { useAssetsStore } from '../../data/assetsStore'
import { imageUrl, jobPreviewUrl, reload, row, rows } from '../../data/production'
import { live } from '../../data/workstation'
import { settings } from '../../composables/useSettings'
import { usePersisted } from '../../composables/usePersisted'
import { closeDialog } from '../../composables/motion'
import {
  addReference, compareTest, loadTest, markApplied, queueTest, setReferences,
  MAX_REFS, MOCK_RENDER_MS, RENDER_FIELDS, VIEWS,
  type ReferenceSource, type TestField, type TestIssue, type TestReference, type TestRound, type TestState, type TestView,
} from '../../data/characterTest'
import { text as ct } from '../../i18n/sections/charTest'
import { text as chars } from '../../i18n/sections/characters'
import { mockPicture } from '../refs/art'
import UiSelect from '../../shared/components/UiSelect.vue'
import { sameText, tagDiff, textDiff } from './promptDiff'

/**
 * 角色檔案的「試產對照」分頁：原作圖 ↔ 三個固定視角的試產圖，加上 AI 比對與修改建議。
 * 每一輪都存在後端，離開分頁或重新整理後讀回；修改建議套用到表單草稿，仍要按「儲存角色」。
 */
const props = defineProps<{
  character: Character
  draft: { trigger: string; corePrompt: string; negative: string; appearance: Record<AppearanceKey, string> }
}>()
const emit = defineEmits<{ apply: [changes: { field: TestField; value: string }[]]; notify: [text: string] }>()

const t = ct
const ch = chars
const state = ref<TestState>({ references: [], rounds: [] })
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const selectedId = ref('')

/* ---------- 讀取與輪詢 ---------- */
const mockPortrait = (): TestReference => ({
  id: 'portrait', name: 'portrait.png', width: 3, height: 4, source: 'Official',
  url: mockPicture(props.character.hue, props.character.art, 600, 800),
})
let readNumber = 0
const unsubscribe = onCatalogChange(ds=>{ if(live && ds.some(d=>['image','meta.characterTest'].includes(d))) void refresh() })
async function refresh() {
  const request=++readNumber, id=props.character.id
  try {
    const next = await loadTest(id, mockPortrait())
    if (request !== readNumber || props.character.id !== id) return
    state.value = next
    if (!state.value.rounds.some((r) => r.id === selectedId.value)) selectedId.value = state.value.rounds.at(-1)?.id ?? ''
  } catch (e) {
    error.value = message(e)
  } finally {
    loaded.value = true
  }
}
const message = (e: unknown) => String(e instanceof Error ? e.message : e)

/** 預覽模式用時間模擬三張依序完成 */
const now = ref(Date.now())
let ticker = 0
let poller = 0
onMounted(() => {
  void refresh()
  ticker = window.setInterval(() => { now.value = Date.now() }, 300)
  // AI 比對在後端執行，這裡定期讀回結果（離開再回來也一樣）
  poller = window.setInterval(() => { if (state.value.rounds.some((r) => r.comparing)) void refresh() }, live ? 4000 : 800)
  window.addEventListener('paste', onPaste)
})
onBeforeUnmount(() => {
  unsubscribe(); readNumber++
  window.clearInterval(ticker)
  window.clearInterval(poller)
  window.removeEventListener('paste', onPaste)
})

const round = computed(() => state.value.rounds.find((r) => r.id === selectedId.value) ?? null)
const roundNo = (r: TestRound) => state.value.rounds.indexOf(r) + 1

/* ---------- 每一輪的試產圖與狀態 ---------- */
type SlotState = 'idle' | 'queued' | 'running' | 'done' | 'failed' | 'gone'
interface Slot { view: TestView; state: SlotState; id?: string; url?: string; message?: string }
function slotsOf(r: TestRound): Slot[] {
  return r.views.map((view, i) => {
    const job = r.jobs[i]
    if (!live) {
      const elapsed = now.value - r.at
      if (elapsed >= MOCK_RENDER_MS * (i + 1)) return { view, state: 'done', id: job, url: mockPicture(props.character.hue, (r.seed % 997) + i * 131, 600, 800) }
      return { view, state: elapsed >= MOCK_RENDER_MS * i ? 'running' : 'queued' }
    }
    const record = row(job)
    if (!record) return { view, state: Date.now() - r.at < 120_000 ? 'queued' : 'gone' }
    const image = record.data.result?.[0] as string | undefined
    if (record.status === 'done' && image) return { view, state: 'done', id: image, url: imageUrl(image) }
    if (['failed', 'cancelled', 'stopped', 'interrupted'].includes(record.status)) return { view, state: 'failed', message: String(record.data.error ?? '') }
    return { view, state: record.status === 'running' ? 'running' : 'queued', url: jobPreviewUrl(job) }
  })
}
type Stage = 'rendering' | 'failed' | 'ready' | 'comparing' | 'compared' | 'error'
function stageOf(r: TestRound): Stage {
  const slots = slotsOf(r)
  if (r.comparing) return 'comparing'
  if (slots.some((s) => s.state === 'queued' || s.state === 'running')) return 'rendering'
  if (r.compare) return 'compared'
  if (r.compareError) return 'error'
  return slots.some((s) => s.state === 'done') ? 'ready' : 'failed'
}
// rows 每 8 秒更新一次；這裡讀 rows 讓狀態跟著重算
const slots = computed(() => (void rows.value, round.value ? slotsOf(round.value) : []))
const stage = computed<Stage | 'empty'>(() => (void rows.value, round.value ? stageOf(round.value) : 'empty'))
/** 還沒有試產時先放三個空格，版面不會跳 */
const tiles = computed<Slot[]>(() => round.value ? slots.value : VIEWS.map((view) => ({ view, state: 'idle' as const })))
const doneCount = computed(() => slots.value.filter((s) => s.state === 'done').length)
const failedCount = computed(() => slots.value.filter((s) => s.state === 'failed' || s.state === 'gone').length)

function chipState(r: TestRound) {
  void rows.value
  const s = stageOf(r)
  const rs = t.value.roundState
  if (s === 'rendering') return rs.rendering(slotsOf(r).filter((x) => x.state === 'done').length)
  if (s === 'compared') return r.compare?.score != null ? rs.score(r.compare.score) : rs.ready
  return rs[s]
}

/** 三個步驟目前走到哪 */
const steps = computed(() => {
  const s = stage.value
  const r = round.value
  const appliedAll = !!r?.compare && r.compare.issues.length > 0 && r.compare.issues.every((_, i) => r.applied.includes(i))
  return [
    { key: 'render', label: t.value.steps.render, state: s === 'empty' ? 'todo' : s === 'rendering' ? 'active' : 'done' },
    { key: 'compare', label: t.value.steps.compare, state: s === 'comparing' ? 'active' : s === 'compared' ? 'done' : s === 'ready' || s === 'error' ? 'next' : 'todo' },
    { key: 'apply', label: t.value.steps.apply, state: appliedAll ? 'done' : s === 'compared' ? 'next' : 'todo' },
  ]
})
const statusText = computed(() => {
  const st = t.value.status
  switch (stage.value) {
    case 'empty': return st.empty
    case 'rendering': return st.rendering(doneCount.value, VIEWS.length)
    case 'failed': return st.failed(failedCount.value)
    case 'ready': return failedCount.value ? st.failed(failedCount.value) + '｜' + st.ready : st.ready
    case 'comparing': return st.comparing
    case 'compared': return st.compared
    case 'error': return st.error(round.value?.compareError ?? '')
  }
  return ''
})
/** 背景執行中的步驟，提醒可以離開 */
const canLeave = computed(() => stage.value === 'rendering' || stage.value === 'comparing')

/* ---------- 原作圖 ---------- */
const prefs = usePersisted('character-test', { source: 'Official' as ReferenceSource })
/** 新加入的原作圖要存成哪個來源 */
const sourceOptions = computed(() => (['Official', 'Others'] as const).map((value) => ({ value, label: t.value.references.sources[value] })))
const references = computed(() => state.value.references)
const refUrl = (r: TestReference) => r.url ?? imageUrl(r.id)
const uploading = ref(0)
const room = computed(() => MAX_REFS - references.value.length - uploading.value)
const IMAGE = /^image\/(png|jpeg|webp|bmp)$/i

async function upload(files: Iterable<File>) {
  const images = [...files].filter((f) => IMAGE.test(f.type))
  if (!images.length) return
  if (images.length > room.value) emit('notify', t.value.references.full(MAX_REFS))
  for (const file of images.slice(0, Math.max(0, room.value))) {
    uploading.value++
    try {
      const result = await addReference(props.character.id, file, prefs.source)
      state.value = result.state
      emit('notify', result.existing ? t.value.references.reused : t.value.references.saved(t.value.references.sources[prefs.source]))
    } catch (e) {
      emit('notify', message(e))
    } finally {
      uploading.value--
    }
  }
  if (live) reload()
}
const fileInput = ref<HTMLInputElement>()
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  void upload(input.files ?? [])
  input.value = ''
}
async function removeReference(id: string) {
  try {
    state.value = await setReferences(props.character.id, references.value.filter((r) => r.id !== id).map((r) => r.id))
  } catch (e) {
    emit('notify', message(e))
  }
}

/* 從訓練素材挑選 */
const picking = ref(false)
const pickDialog = ref<HTMLDialogElement>()
const assetsStore = useAssetsStore().state
const owned = computed(() => new Set(rows.value.filter((r) => r.kind === 'image' && r.character === props.character.id && !r.data.job).map((r) => r.id)))
const pool = computed(() => {
  const mine = assetsStore.assets.filter((a) => live ? owned.value.has(a.id) : a.character === props.character.name)
  // 預覽模式的示範角色沒有素材時，拿前幾張示範素材來看版面
  return (mine.length || live ? mine : assetsStore.assets.slice(0, 12)).map((a) => ({
    id: a.id, name: a.file, width: a.width, height: a.height, source: a.source,
    thumb: live ? a.thumbnailUrl ?? imageUrl(a.id) : mockPicture(a.hue, a.art, 300, Math.round(300 * a.height / a.width)),
    url: live ? undefined : mockPicture(a.hue, a.art, a.width, a.height),
  }))
})
const inUse = computed(() => new Set(references.value.map((r) => r.id)))
async function openPicker() {
  picking.value = true
  await nextTick()
  pickDialog.value?.showModal()
}
function closePicker() {
  closeDialog(pickDialog.value, () => { picking.value = false })
}
async function togglePick(item: (typeof pool.value)[number]) {
  const ids = references.value.map((r) => r.id)
  const next = inUse.value.has(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]
  if (next.length > MAX_REFS) return emit('notify', t.value.references.full(MAX_REFS))
  try {
    state.value = await setReferences(props.character.id, next, pool.value.map((p) => ({ ...p, width: p.width, height: p.height })))
  } catch (e) {
    emit('notify', message(e))
  }
}

/* 拖曳或貼上圖片：整個分頁都能放 */
const dropping = ref(false)
const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')
const root = ref<HTMLElement>()
function onDragOver(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  dropping.value = true
}
function onDragLeave(e: DragEvent) {
  if (!root.value?.contains(e.relatedTarget as Node | null)) dropping.value = false
}
function onDrop(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault()
  dropping.value = false
  void upload(e.dataTransfer?.files ?? [])
}
function onPaste(e: ClipboardEvent) {
  const target = e.target as HTMLElement | null
  if (target?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])') || document.querySelector('dialog[open]:not(.ctest__pick)')) return
  const files = [...(e.clipboardData?.files ?? [])]
  if (!files.some((f) => IMAGE.test(f.type))) return
  e.preventDefault()
  void upload(files)
}

/* ---------- 放大比對：原作與這一輪的試產圖放在同一個檢視器 ---------- */
const viewing = ref('')
const viewerImages = computed<ViewerImage[]>(() => [
  ...references.value.map((r) => ({ id: 'ref:' + r.id, file: r.name, width: r.width, height: r.height, originalUrl: refUrl(r), caption: t.value.references.title })),
  ...slots.value.filter((s) => s.state === 'done' && s.url).map((s) => ({
    id: 'render:' + s.id, file: t.value.renders.views[s.view], width: s.view === 'portrait' ? 768 : 832, height: s.view === 'portrait' ? 1024 : 1216, originalUrl: s.url,
  })),
])

/* ---------- 提示詞（和表單一致：Trigger、核心 Prompt、服裝、標誌性物件） ---------- */
const prompt = computed(() => {
  const d = props.draft
  const trigger = d.trigger.trim()
  const core = d.corePrompt.trim()
  const hasTrigger = !!trigger && core.split(/[,\n]/).some((tag) => tag.trim().toLowerCase() === trigger.toLowerCase())
  const identity = [hasTrigger ? '' : trigger, core].filter(Boolean).join(', ')
  const looks = [d.appearance.outfit, d.appearance.items].map((v) => v.trim()).filter(Boolean).join(' ')
  return looks ? `${identity}. ${looks}` : identity
})
const FIELDS: TestField[] = ['core', 'negative', 'hair', 'eyes', 'face', 'body', 'outfit', 'items']
const fieldValue = (field: TestField) => field === 'core' ? props.draft.corePrompt : field === 'negative' ? props.draft.negative : props.draft.appearance[field]
const fieldLabel = (field: TestField) => field === 'core' ? ch.value.file.fields.corePrompt : field === 'negative' ? ch.value.file.fields.negative : ch.value.file.appearance[field]
const currentFields = () => Object.fromEntries(FIELDS.map((f) => [f, fieldValue(f)])) as Record<TestField, string>

/* ---------- 使用者提出的疑點 ---------- */
const concernDrafts = reactive(new Map<string, string[]>())
const concernInput = ref('')
const concerns = computed<string[]>(() => {
  const r = round.value
  if (!r) return []
  return concernDrafts.get(r.id) ?? r.comparing?.concerns ?? r.compare?.concerns?.map((c) => c.text) ?? []
})
function setConcerns(list: string[]) {
  if (round.value) concernDrafts.set(round.value.id, list)
}
function addConcern() {
  const text = concernInput.value.trim()
  if (!text || concerns.value.includes(text) || concerns.value.length >= 8) return
  setConcerns([...concerns.value, text])
  concernInput.value = ''
}
const verdictOf = (text: string) => round.value?.compare?.concerns?.find((c) => c.text === text)

/* ---------- AI 比對 ---------- */
const choice = ref(defaultChoice())
const assistant = computed(() => assistantConfig(choice.value))
const compareBlock = computed(() => {
  if (!references.value.length) return t.value.compare.needRefs
  if (!doneCount.value) return t.value.compare.needRenders
  if (live && !assistant.value) return t.value.compare.noAssistant
  return ''
})
async function runCompare() {
  const r = round.value
  if (!r || compareBlock.value || r.comparing) return
  const list = concerns.value
  r.comparing = { at: Date.now(), concerns: list }
  r.compareError = null
  concernDrafts.delete(r.id)
  try {
    state.value = await compareTest(props.character.id, {
      round: r.id, assistant: assistant.value, concerns: list,
      labels: { ...t.value.renders.views }, language: settings.locale,
    }, props.character.name)
  } catch {
    // 錯誤也寫在這一輪，讀回來顯示
    await refresh()
  }
}

/* ---------- 修改建議：預設全勾，和表單目前的內容比對差異 ---------- */
const unchecked = reactive(new Map<string, Set<number>>())
const issues = computed(() => {
  const r = round.value
  if (!r?.compare) return []
  const skip = unchecked.get(r.id) ?? new Set<number>()
  return r.compare.issues.map((issue, i) => {
    const before = fieldValue(issue.field)
    const same = sameText(before, issue.suggestion)
    const applied = r.applied.includes(i)
    const tags = issue.field === 'core' || issue.field === 'negative'
    return {
      i, issue, same, applied, open: !applied && !same,
      checked: !applied && !same && !skip.has(i),
      affects: RENDER_FIELDS.includes(issue.field),
      tags: tags ? tagDiff(before, issue.suggestion) : null,
      words: tags ? null : textDiff(before, issue.suggestion),
    }
  })
})
const checked = computed(() => issues.value.filter((x) => x.checked))
function toggle(i: number) {
  const r = round.value
  if (!r) return
  const set = new Set(unchecked.get(r.id) ?? [])
  if (set.has(i)) set.delete(i)
  else set.add(i)
  unchecked.set(r.id, set)
}
function checkAll(on: boolean) {
  const r = round.value
  if (r) unchecked.set(r.id, on ? new Set() : new Set(issues.value.map((x) => x.i)))
}
const concernRefs = (issue: TestIssue) => (issue.concerns ?? []).map((n) => n + 1).join('、')

/** 把勾選的建議寫進表單草稿 */
function applyChecked() {
  const list = checked.value
  emit('apply', list.map((x) => ({ field: x.issue.field, value: x.issue.suggestion })))
  return list
}
async function applyOnly() {
  const r = round.value
  if (!r || !checked.value.length) return
  const list = applyChecked()
  try {
    state.value = await markApplied(props.character.id, r.id, list.map((x) => x.i))
  } catch (e) {
    emit('notify', message(e))
  }
  emit('notify', t.value.notify.applied(list.length))
}

/* ---------- 試產：勾選的修改先套用到表單，再用新的提示詞排入 ---------- */
const newSeed = ref(false)
async function start() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const r = round.value
    const list = r?.compare ? applyChecked() : []
    if (list.length) await nextTick()
    if (!prompt.value.trim()) throw new Error(t.value.actions.noPrompt)
    state.value = await queueTest(props.character.id, {
      prompt: prompt.value, negative: props.draft.negative, fields: currentFields(), newSeed: newSeed.value,
      ...(list.length && r ? {
        applied: { round: r.id, issues: list.map((x) => x.i) },
        changes: list.map((x) => ({ field: x.issue.field, text: x.issue.change || x.issue.problem })),
      } : {}),
    })
    const added = state.value.rounds.at(-1)
    if (added) selectedId.value = added.id
    newSeed.value = false
    if (live) reload()
    const n = state.value.rounds.length
    emit('notify', list.length ? t.value.notify.queuedApplied(list.length, n) : t.value.notify.queued(n))
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
const startLabel = computed(() => {
  if (busy.value) return t.value.actions.queuing
  if (!state.value.rounds.length) return t.value.actions.start
  return checked.value.length ? t.value.actions.rerunApply(checked.value.length) : t.value.actions.rerun
})

// 換到其他輪次時，輸入中的疑點不帶過去
watch(selectedId, () => { concernInput.value = '' })
</script>

<template>
  <div ref="root" class="ctest" :class="{ 'is-dropping': dropping }" @dragenter="onDragOver" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <!-- 狀態列：輪次、三個步驟、目前在做什麼 -->
    <header class="ctest__bar">
      <nav v-if="state.rounds.length" class="ctest__rounds" :aria-label="t.tab">
        <button v-for="r in state.rounds" :key="r.id" type="button" class="ctest__round" :aria-pressed="r.id === selectedId" @click="selectedId = r.id">
          <b>{{ t.round(roundNo(r)) }}</b><small>{{ chipState(r) }}</small>
        </button>
      </nav>
      <ol class="ctest__steps">
        <li v-for="(step, i) in steps" :key="step.key" :class="`is-${step.state}`"><i>{{ i + 1 }}</i>{{ step.label }}</li>
      </ol>
      <p class="ctest__status" role="status" :class="`is-${stage}`">
        <span v-if="canLeave" class="ctest__spin" aria-hidden="true" />
        <span>{{ statusText }}</span>
        <em v-if="canLeave">{{ t.status.leave }}</em>
      </p>
    </header>

    <!-- 對照：左邊原作、右邊試產圖，點圖放大比對 -->
    <section class="ctest__board">
      <div class="ctest__group ctest__origin">
        <header class="ctest__h">
          <h3>{{ t.references.title }}<small>{{ t.references.count(references.length, MAX_REFS) }}</small></h3>
          <div class="ctest__tools">
            <label class="ctest__saveas">
              <span>{{ t.references.saveAs }}</span>
              <UiSelect :model-value="prefs.source" class="ctest__source" @update:model-value="prefs.source = $event as ReferenceSource" :label="t.references.saveAs" :options="sourceOptions" />
            </label>
            <button type="button" class="btn" @click="openPicker"><span>{{ t.references.pick }}</span></button>
          </div>
        </header>
        <div class="ctest__tiles is-refs">
          <figure v-for="r in references" :key="r.id" class="ctest__tile">
            <button type="button" class="ctest__zoom" :aria-label="t.details.zoom + '：' + r.name" @click="viewing = 'ref:' + r.id"><img :src="refUrl(r)" :alt="r.name" loading="lazy" /></button>
            <figcaption>{{ r.name }}</figcaption>
            <button type="button" class="ctest__remove" :aria-label="t.references.remove(r.name)" :title="t.references.remove(r.name)" @click="removeReference(r.id)">×</button>
          </figure>
          <button v-if="room > 0" type="button" class="ctest__add" @click="fileInput?.click()">
            <b>＋</b>
            <span>{{ uploading ? t.references.uploading : t.references.upload }}</span>
            <small>{{ t.references.hint }}</small>
          </button>
          <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp,image/bmp" multiple hidden @change="onPick" />
        </div>
        <div v-if="dropping" class="ctest__drop" aria-hidden="true">
          <span><b>＋</b>{{ room > 0 ? t.references.dropHere(t.references.sources[prefs.source]) : t.references.full(MAX_REFS) }}</span>
        </div>
      </div>

      <div class="ctest__group">
        <header class="ctest__h">
          <h3>{{ t.renders.title }}<small v-if="round">{{ t.round(roundNo(round)) }} · {{ t.renders.seed(round.seed) }}</small></h3>
        </header>
        <div class="ctest__tiles is-renders">
          <figure v-for="slot in tiles" :key="slot.view" class="ctest__tile" :class="`is-${slot.state}`">
            <button v-if="slot.state === 'done' && slot.url" type="button" class="ctest__zoom" :aria-label="t.details.zoom + '：' + t.renders.views[slot.view]" @click="viewing = 'render:' + slot.id">
              <img :src="slot.url" :alt="t.renders.views[slot.view]" loading="lazy" />
            </button>
            <img v-else-if="slot.url" class="ctest__preview" :src="slot.url" alt="" />
            <span v-if="slot.state !== 'done' && slot.state !== 'idle'" class="ctest__state">{{ t.renders.states[slot.state] }}</span>
            <figcaption>{{ t.renders.views[slot.view] }}</figcaption>
            <p v-if="slot.message" class="ctest__fail">{{ slot.message }}</p>
          </figure>
        </div>
      </div>
    </section>

    <!-- 這一輪用了什麼 -->
    <div v-if="round" class="ctest__meta">
      <p v-if="round.changes?.length" class="ctest__changes">
        <small>{{ t.details.changes }}</small>
        <span v-for="(c, i) in round.changes" :key="i"><b>{{ fieldLabel(c.field) }}</b>{{ c.text }}</span>
      </p>
      <details class="ctest__prompt">
        <summary>{{ t.details.prompt }}</summary>
        <p>{{ round.prompt }}</p>
        <p v-if="round.negative" class="is-neg">{{ round.negative }}</p>
      </details>
    </div>

    <!-- 比對：左邊寫下疑點並請 AI 比對，右邊是建議修改 -->
    <section v-if="round" class="ctest__review">
      <div class="ctest__card ctest__ask">
        <h3>{{ t.concerns.title }}</h3>
        <p class="ctest__hint">{{ t.concerns.hint }}</p>
        <ul v-if="concerns.length" class="ctest__concerns">
          <li v-for="(c, i) in concerns" :key="c" :class="verdictOf(c) ? `is-${verdictOf(c)!.verdict}` : ''">
            <span class="ctest__no">{{ i + 1 }}</span>
            <div>
              <p>{{ c }}</p>
              <p v-if="verdictOf(c)" class="ctest__verdict"><b>{{ t.concerns.verdicts[verdictOf(c)!.verdict] }}</b>{{ verdictOf(c)!.finding }}</p>
            </div>
            <button v-if="!round.comparing" type="button" class="ctest__x" :aria-label="t.concerns.remove(c)" @click="setConcerns(concerns.filter((x) => x !== c))">×</button>
          </li>
        </ul>
        <div v-if="!round.comparing" class="ctest__input">
          <input v-model="concernInput" type="text" maxlength="300" :placeholder="t.concerns.placeholder" :aria-label="t.concerns.title" @keydown.enter.prevent="addConcern" />
          <button type="button" class="btn" :disabled="!concernInput.trim()" @click="addConcern"><span>{{ t.concerns.add }}</span></button>
        </div>
        <AssistantOptions v-model="choice" />
        <button type="button" class="btn ctest__run" :class="{ 'btn--solid': stage === 'ready' || stage === 'error' }" :disabled="!!compareBlock || !!round.comparing" :title="compareBlock || undefined" @click="runCompare">
          <span>{{ round.comparing ? t.compare.running : round.compare ? t.compare.rerun : t.compare.run }}</span>
        </button>
        <p v-if="compareBlock && !round.comparing" class="ctest__hint">{{ compareBlock }}</p>
      </div>

      <div class="ctest__card ctest__result" aria-live="polite">
        <header class="ctest__rh">
          <h3>{{ t.result.title }}</h3>
          <b v-if="round.compare?.score != null" class="ctest__score">{{ t.result.score(round.compare.score) }}</b>
          <span v-if="issues.some((x) => x.open)" class="ctest__all">
            <button type="button" @click="checkAll(true)">{{ t.result.selectAll }}</button>
            <button type="button" @click="checkAll(false)">{{ t.result.selectNone }}</button>
          </span>
        </header>
        <p v-if="round.comparing" class="ctest__empty is-busy"><span class="ctest__spin" aria-hidden="true" />{{ t.compare.busy }}</p>
        <p v-else-if="round.compareError" class="ctest__error" role="alert">{{ t.status.error(round.compareError) }}</p>
        <template v-if="round.compare && !round.comparing">
          <p class="ctest__summary">{{ round.compare.summary }}</p>
          <ul class="ctest__issues">
            <li v-for="x in issues" :key="x.i" :class="{ 'is-off': !x.checked, 'is-applied': x.applied }">
              <label class="ctest__check">
                <input type="checkbox" :checked="x.checked" :disabled="!x.open" @change="toggle(x.i)" />
                <span class="ctest__field">{{ fieldLabel(x.issue.field) }}</span>
                <strong>{{ x.issue.change || x.issue.problem }}</strong>
                <em v-if="x.applied" class="ctest__tag is-ok">{{ t.result.applied }}</em>
                <em v-else-if="x.same" class="ctest__tag">{{ t.result.same }}</em>
                <em v-if="!x.affects" class="ctest__tag">{{ t.result.noEffect }}</em>
              </label>
              <p class="ctest__problem">
                <span v-if="x.issue.change">{{ x.issue.problem }}</span>
                <span v-if="x.issue.concerns?.length" class="ctest__link">{{ t.result.fromConcern(concernRefs(x.issue)) }}</span>
              </p>
              <div v-if="!x.same && !x.applied" class="ctest__diff">
                <template v-if="x.tags">
                  <p v-if="x.tags.removed.length"><small>{{ t.result.removed }}</small><del v-for="tag in x.tags.removed" :key="'d' + tag">{{ tag }}</del></p>
                  <p v-if="x.tags.added.length"><small>{{ t.result.added }}</small><ins v-for="tag in x.tags.added" :key="'a' + tag">{{ tag }}</ins></p>
                  <p class="ctest__kept">{{ t.result.kept(x.tags.kept) }}</p>
                </template>
                <p v-else class="ctest__words"><template v-for="(part, k) in x.words" :key="k"><del v-if="part.kind === 'del'">{{ part.text }}</del><ins v-else-if="part.kind === 'add'">{{ part.text }}</ins><span v-else :class="{ 'is-skip': part.kind === 'skip' }">{{ part.text }}</span></template></p>
              </div>
              <details class="ctest__full">
                <summary>{{ t.result.full }}</summary>
                <code>{{ x.issue.suggestion }}</code>
              </details>
            </li>
          </ul>
        </template>
        <p v-else-if="!round.comparing && !round.compareError" class="ctest__empty">{{ t.result.empty }}</p>
      </div>
    </section>

    <p v-if="error" class="ctest__error" role="alert">{{ error }}</p>

    <!-- 底部動作列：勾選的修改會在再試產前套用 -->
    <footer class="ctest__foot">
      <label v-if="state.rounds.length" class="ctest__seed"><input v-model="newSeed" type="checkbox" /> {{ t.actions.newSeed }}</label>
      <p class="ctest__foothint">{{ state.rounds.length ? t.actions.hint(checked.length) : '' }}</p>
      <button v-if="checked.length" type="button" class="btn" @click="applyOnly"><span>{{ t.actions.applyOnly(checked.length) }}</span></button>
      <button type="button" class="btn btn--solid" :disabled="busy || !prompt.trim()" :title="!prompt.trim() ? t.actions.noPrompt : undefined" @click="start"><span>{{ startLabel }}</span></button>
    </footer>

    <dialog v-if="picking" ref="pickDialog" class="ctest__pick" :aria-label="t.references.pickTitle" @cancel.prevent="closePicker" @click.self="closePicker">
      <header><h2>{{ t.references.pickTitle }}</h2><small>{{ t.references.count(references.length, MAX_REFS) }}</small></header>
      <div v-if="pool.length" class="ctest__pool">
        <button v-for="item in pool" :key="item.id" type="button" :aria-pressed="inUse.has(item.id)" :title="item.name" @click="togglePick(item)">
          <img :src="item.thumb" :alt="item.name" loading="lazy" />
          <em v-if="inUse.has(item.id)">{{ t.references.inUse }}</em>
        </button>
      </div>
      <p v-else class="ctest__empty">{{ t.references.pickEmpty }}</p>
      <footer>
        <button type="button" class="btn" @click="fileInput?.click()"><span>{{ t.references.upload }}</span></button>
        <button type="button" class="btn btn--solid" @click="closePicker"><span>{{ t.references.close }}</span></button>
      </footer>
    </dialog>

    <OutputViewer v-if="viewing && viewerImages.some((x) => x.id === viewing)" :images="viewerImages" :id="viewing" @select="viewing = $event" @close="viewing = ''" />
  </div>
</template>

<style>
.ctest { position:relative; display:flex; flex-direction:column; gap:22px; min-height:100%; padding-bottom:0 }

/* 狀態列 */
.ctest__bar { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:12px 20px; align-items:center }
.ctest__rounds { grid-column:1 / -1; display:flex; flex-wrap:wrap; gap:6px }
.ctest__round { display:flex; align-items:baseline; gap:8px; padding:5px 14px; border:1px solid var(--line); background:var(--card); color:var(--text-2); transform:skewX(-10deg) }
.ctest__round > * { transform:skewX(10deg) }
.ctest__round b { font-size:13px; color:var(--text) }
.ctest__round small { font-size:12px }
.ctest__round[aria-pressed="true"] { border-color:var(--accent); background:var(--accent); color:var(--on-accent) }
.ctest__round[aria-pressed="true"] b { color:var(--on-accent) }
.ctest__steps { display:flex; gap:4px; margin:0; padding:0; list-style:none; grid-row:2; grid-column:2 }
.ctest__steps li { display:flex; align-items:center; gap:7px; padding:5px 14px 5px 10px; font-size:13px; font-weight:700; color:var(--text-3); background:var(--bg); clip-path:polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%, 8px 50%) }
.ctest__steps li:first-child { clip-path:polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%) }
.ctest__steps i { display:grid; place-items:center; width:18px; height:18px; font-style:normal; font-size:11px; border:1px solid currentColor; border-radius:50% }
.ctest__steps .is-done { color:var(--ok) }
.ctest__steps .is-active { color:var(--on-accent); background:var(--accent) }
.ctest__steps .is-next { color:var(--text); background:color-mix(in srgb, var(--accent) 18%, var(--bg)) }
.ctest__status { grid-row:2; grid-column:1; display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; font-size:14px; font-weight:650 }
.ctest__status em { font-style:normal; font-size:12.5px; font-weight:500; color:var(--text-3) }
.ctest__status.is-error { color:var(--bad) }
.ctest__status.is-compared { color:var(--accent) }
.ctest__spin { width:12px; height:12px; border:2px solid var(--accent); border-right-color:transparent; border-radius:50%; animation:ctest-spin .9s linear infinite }
@keyframes ctest-spin { to { rotate:360deg } }

/* 對照板 */
.ctest__board { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.5fr); gap:28px }
.ctest__group { position:relative; min-width:0 }
.ctest__h { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:34px; margin-bottom:10px }
.ctest__h h3 { display:flex; align-items:baseline; gap:10px; font-size:15px; font-weight:850 }
.ctest__h h3 small { font-family:var(--font-display); font-size:12.5px; font-weight:400; color:var(--text-3) }
.ctest__tools { display:flex; align-items:center; gap:8px }
.ctest__saveas { display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--text-2) }
.ctest__saveas .usel { min-width:120px }
.ctest__source { height:34px; padding:0 10px; color:var(--text); background:var(--card); border:1px solid var(--line-strong); font:inherit; font-size:13px }
.ctest__source:focus-visible { outline-offset:-2px }
.ctest__tiles { display:grid; gap:10px }
.ctest__tiles.is-refs { grid-template-columns:repeat(2,minmax(0,1fr)) }
.ctest__tiles.is-renders { grid-template-columns:repeat(3,minmax(0,1fr)) }
.ctest__tile { position:relative; margin:0; aspect-ratio:3/4; overflow:hidden; background:#fff; border:1px solid var(--line) }
.ctest__zoom { display:block; width:100%; height:100%; padding:0; cursor:zoom-in }
.ctest__tile img { display:block; width:100%; height:100%; object-fit:contain }
.ctest__preview { opacity:.55; filter:blur(1px) }
.ctest__tile figcaption { position:absolute; left:0; right:0; bottom:0; padding:4px 9px; overflow:hidden; font-size:12px; color:#fff; white-space:nowrap; text-overflow:ellipsis; background:#000a; pointer-events:none }
.ctest__tile.is-idle, .ctest__tile.is-queued, .ctest__tile.is-running, .ctest__tile.is-gone { background:var(--bg) }
.ctest__tile.is-running, .ctest__tile.is-queued { border-color:var(--accent) }
.ctest__tile.is-running::after { content:''; position:absolute; left:0; right:0; top:0; height:3px; background:linear-gradient(90deg, transparent, var(--accent), transparent); background-size:50% 100%; background-repeat:no-repeat; animation:ctest-sweep 1.4s linear infinite }
@keyframes ctest-sweep { from { background-position:-50% 0 } to { background-position:150% 0 } }
.ctest__tile.is-failed { border-color:var(--bad); background:var(--bg) }
.ctest__state { position:absolute; inset:0; display:grid; place-items:center; font-size:13.5px; font-weight:650; color:var(--text-3) }
.ctest__tile.is-running .ctest__state { color:var(--accent) }
.ctest__fail { position:absolute; left:8px; right:8px; top:8px; font-size:11.5px; color:var(--bad); background:var(--card); padding:4px 6px }
.ctest__remove { position:absolute; top:6px; right:6px; width:26px; height:26px; color:#fff; background:#000a; font-size:16px; line-height:1; opacity:.8 }
.ctest__remove:hover { opacity:1; background:var(--bad) }
.ctest__add { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; aspect-ratio:3/4; padding:12px; border:1px dashed var(--line-strong); color:var(--text-2); background:var(--bg); font-size:13.5px; text-align:center }
.ctest__add b { font-size:26px; color:var(--accent) }
.ctest__add small { font-size:11.5px; color:var(--text-3) }
.ctest__add:hover { border-color:var(--accent); color:var(--text) }
.ctest__drop { position:absolute; inset:0; z-index:3; display:flex; align-items:center; justify-content:center; padding:16px; text-align:center; font-size:15px; font-weight:750; color:var(--text); background:color-mix(in srgb, var(--card) 85%, transparent); border:2px dashed var(--accent); pointer-events:none }
.ctest__drop span { display:flex; flex-direction:column; align-items:center; gap:8px }
.ctest__drop b { font-size:32px; color:var(--accent) }

/* 這一輪的資訊 */
.ctest__meta { display:grid; gap:8px; margin-top:-8px }
.ctest__changes { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; font-size:13px; color:var(--text-2) }
.ctest__changes small { color:var(--text-3) }
.ctest__changes b { margin-right:6px; color:var(--accent); font-weight:750 }
.ctest__prompt summary { cursor:pointer; font-size:13px; color:var(--text-3) }
.ctest__prompt p { margin-top:6px; font-family:ui-monospace,'Cascadia Mono',Consolas,monospace; font-size:12px; line-height:1.65; color:var(--text-2) }
.ctest__prompt p.is-neg { color:var(--text-3) }

/* 比對區 */
.ctest__review { display:grid; grid-template-columns:minmax(300px,.85fr) minmax(0,1.5fr); gap:20px; align-items:start }
.ctest__card { display:grid; gap:12px; padding:16px 18px; background:var(--card); border:1px solid var(--line) }
.ctest__card h3 { font-size:15px; font-weight:850 }
.ctest__hint { font-size:12.5px; line-height:1.6; color:var(--text-3) }
.ctest__concerns { display:grid; gap:8px; margin:0; padding:0; list-style:none }
.ctest__concerns li { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:10px; align-items:start; padding:8px 10px; background:var(--bg); border-left:3px solid var(--line-strong) }
.ctest__concerns li.is-confirmed { border-left-color:var(--bad) }
.ctest__concerns li.is-partly { border-left-color:var(--warn) }
.ctest__concerns li.is-rejected { border-left-color:var(--ok) }
.ctest__concerns p { font-size:13.5px }
.ctest__no { display:grid; place-items:center; width:20px; height:20px; font-size:11.5px; font-weight:800; color:var(--on-accent); background:var(--accent) }
.ctest__verdict { margin-top:4px; font-size:12.5px !important; color:var(--text-2) }
.ctest__verdict b { margin-right:8px; font-weight:800 }
.is-confirmed .ctest__verdict b { color:var(--bad) }
.is-partly .ctest__verdict b { color:var(--warn) }
.is-rejected .ctest__verdict b { color:var(--ok) }
.ctest__x { width:22px; height:22px; color:var(--text-3); font-size:15px }
.ctest__x:hover { color:var(--bad) }
.ctest__input { display:flex; gap:8px }
.ctest__input input { flex:1; min-width:0; padding:7px 10px; color:var(--text); background:var(--bg); border:1px solid var(--line-strong); font:inherit; font-size:13.5px }
.ctest__input input:focus { outline:none; border-color:var(--accent) }
.ctest__ask .aopt, .ctest__ask > :where(div):has(select) { margin:0 }
.ctest__run { justify-self:stretch }
.ctest__run > span { justify-content:center }

.ctest__rh { display:flex; align-items:center; gap:12px }
.ctest__score { padding:1px 10px; font-size:14px; color:var(--on-accent); background:var(--accent); transform:skewX(-10deg) }
.ctest__all { margin-left:auto; display:flex; gap:12px; font-size:12.5px }
.ctest__all button { color:var(--text-2) }
.ctest__all button:hover { color:var(--accent) }
.ctest__summary { font-size:14px; line-height:1.65 }
.ctest__empty { padding:22px 8px; font-size:13.5px; color:var(--text-3); text-align:center }
.ctest__empty.is-busy { display:flex; align-items:center; justify-content:center; gap:10px; color:var(--text-2) }
.ctest__issues { display:grid; margin:0; padding:0; list-style:none }
.ctest__issues li { display:grid; gap:6px; padding:12px 0; border-top:1px solid var(--line) }
.ctest__issues li.is-off { opacity:.55 }
.ctest__issues li.is-applied { opacity:.7 }
.ctest__check { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; cursor:pointer }
.ctest__check input { width:16px; height:16px; accent-color:var(--accent) }
.ctest__field { padding:1px 8px; font-size:12px; font-weight:800; color:var(--accent); border:1px solid var(--accent) }
.ctest__check strong { font-size:14px; font-weight:750 }
.ctest__tag { font-style:normal; font-size:11.5px; padding:1px 7px; color:var(--text-3); background:var(--bg) }
.ctest__tag.is-ok { color:var(--ok) }
.ctest__problem { display:flex; flex-wrap:wrap; gap:4px 12px; padding-left:26px; font-size:13px; color:var(--text-2) }
.ctest__link { color:var(--accent) }
.ctest__diff { display:grid; gap:6px; margin-left:26px; padding:10px 12px; background:var(--bg); font-size:12.5px; line-height:1.7 }
.ctest__diff p { display:flex; flex-wrap:wrap; align-items:baseline; gap:5px }
.ctest__diff small { flex:none; width:34px; font-size:11.5px; color:var(--text-3) }
.ctest__diff del, .ctest__diff ins { padding:0 5px; font-family:ui-monospace,'Cascadia Mono',Consolas,monospace; text-decoration:none }
.ctest__diff del { color:var(--bad); background:color-mix(in srgb, var(--bad) 12%, transparent); text-decoration:line-through }
.ctest__diff ins { color:var(--ok); background:color-mix(in srgb, var(--ok) 14%, transparent) }
.ctest__kept { font-size:11.5px; color:var(--text-3) }
.ctest__words { display:block !important; white-space:pre-wrap; color:var(--text-2) }
.ctest__words del, .ctest__words ins { padding:0 1px; font-family:inherit }
.ctest__words .is-skip { color:var(--text-3) }
.ctest__full { margin-left:26px }
.ctest__full summary { cursor:pointer; font-size:12px; color:var(--text-3) }
.ctest__full code { display:block; margin-top:6px; font-size:12px; color:var(--text-2); white-space:pre-wrap; overflow-wrap:anywhere }
.ctest__error { font-size:13px; color:var(--bad) }

/* 底部動作列 */
.ctest__foot { position:sticky; bottom:-30px; z-index:4; display:flex; align-items:center; gap:10px; margin:auto calc(-1 * var(--gutter)) -30px -36px; padding:12px var(--gutter) 16px 36px; background:color-mix(in srgb, var(--card) 94%, transparent); border-top:1px solid var(--line); backdrop-filter:blur(6px) }
.ctest__seed { display:flex; align-items:center; gap:6px; font-size:13px; color:var(--text-2); white-space:nowrap }
.ctest__seed input { accent-color:var(--accent) }
.ctest__foothint { flex:1; min-width:0; font-size:12.5px; color:var(--text-3) }

/* 從訓練素材挑選 */
.ctest__pick { margin:auto; padding:18px 20px; width:min(860px,92vw); max-height:86vh; display:flex; flex-direction:column; gap:14px; color:var(--text); background:var(--card); border:1px solid var(--line-strong); border-top:3px solid var(--accent) }
.ctest__pick:not([open]) { display:none }
.ctest__pick::backdrop { background:#0a0d14cc }
.ctest__pick > header { display:flex; align-items:baseline; gap:10px }
.ctest__pick h2 { font-size:18px; font-weight:900 }
.ctest__pick > header small { color:var(--text-3) }
.ctest__pool { display:grid; grid-template-columns:repeat(auto-fill,minmax(120px,1fr)); gap:8px; overflow-y:auto; min-height:0 }
.ctest__pool button { position:relative; aspect-ratio:3/4; padding:0; overflow:hidden; background:var(--bg); border:2px solid transparent }
.ctest__pool button[aria-pressed="true"] { border-color:var(--accent) }
.ctest__pool img { width:100%; height:100%; object-fit:cover }
.ctest__pool em { position:absolute; left:0; right:0; bottom:0; padding:2px 6px; font-style:normal; font-size:11.5px; color:var(--on-accent); background:var(--accent) }
.ctest__pick > footer { display:flex; justify-content:flex-end; gap:8px }

/* ---------- 沿斜邊排版 ----------
   角色檔案的捲動區整塊斜切 10 度（窄畫面除外）。圖格、卡片、清單底色與動作列的外框跟著斜，
   成為平行四邊形；文字與控制項各自依所在高度擺正，和「基本設定」「角色作品」一致。 */
@media (min-width:901px) {
  .chrf__scroll .ctest :is(
    .ctest__bar, .ctest__h, .ctest__meta > *, .ctest__card > :not(.ctest__concerns, .ctest__issues),
    .ctest__concerns li > *, .ctest__issues li > :not(.ctest__diff), .ctest__diff > *,
    .ctest__foot > *, .ctest__add > *, .ctest__drop > span, .ctest__fail, .ctest__remove
  ),
  .chrf__scroll .ctest > .ctest__error {
    transform:skewX(10deg);
    transform-origin:0 0;
  }
  /* 圖格：圖反向擺正，寬度扣掉斜邊吃掉的「高 × tan 10°」，整張圖都看得到 */
  /* 圖格加寬：扣掉斜邊後的擺正區域仍是 3:4，試產圖剛好填滿 */
  .chrf__scroll .ctest :is(.ctest__tile, .ctest__add) { aspect-ratio:0.926 }
  .chrf__scroll .ctest__tile { container-type:size }
  .chrf__scroll .ctest__tile :is(.ctest__zoom, .ctest__preview) { position:absolute; top:0; bottom:0; left:8.815cqh; width:calc(100cqw - 17.63cqh); transform:skewX(10deg) }
  .chrf__scroll .ctest__state { transform:skewX(10deg) }
  /* 圖說：擺正後左右加長，蓋滿平行四邊形的底邊 */
  .chrf__scroll .ctest__tile figcaption { left:-9cqh; right:-9cqh; padding-left:calc(9cqh + 9px); transform:skewX(10deg); transform-origin:50% 100% }
  .chrf__scroll .ctest__tile.is-running::after { transform:skewX(10deg) }
  /* 擺正後較高的區塊右側會往外凸，留一點空間 */
  .chrf__scroll .ctest__diff { padding-right:26px }
  .chrf__scroll .ctest__full code, .chrf__scroll .ctest__prompt p { margin-right:48px }
  .chrf__scroll .ctest__card { padding-right:26px }
}

@media (max-width:1100px) {
  .ctest__board, .ctest__review { grid-template-columns:minmax(0,1fr) }
  .ctest__bar { grid-template-columns:minmax(0,1fr) }
  .ctest__steps, .ctest__status { grid-column:1; grid-row:auto }
}
</style>
