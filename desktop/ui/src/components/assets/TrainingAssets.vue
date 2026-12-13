<script setup lang="ts">
import '../../shared/controls.css'
import '../../shared/assetTiles.css'
import { useGridWindow } from '../../shared/useGridWindow'
import { splitTags } from '../../data/tags'

import AssetDetailsPanel from "./AssetDetailsPanel.vue"
import {live} from '../../data/workstation'
import {row,rows} from '../../data/production'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { usePersisted } from '../../composables/usePersisted'
import { handoff } from '../../data/handoff'
import {
  ASSET_SOURCES,
  ASSET_STATUSES,
  CHARACTERS,
  canInclude,
  useAssetsStore,
  type AssetSource,
  type AssetStatus,
  type TrainAsset,
} from '../../data/assetsStore'
import { messages } from '../../i18n'
import AssetPreview from './AssetPreview.vue'
import { mockPicture } from '../refs/art'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'
import AssetConfirm from './AssetConfirm.vue'
import AssetThumbnail from './AssetThumbnail.vue'
import AssetImportDialog, { isTrainingImage } from './AssetImportDialog.vue'
import AssetMoveDialog from './AssetMoveDialog.vue'
import CharacterSwitch from './CharacterSwitch.vue'
import type { PickItem } from './CharacterPicker.vue'
import { useCharactersStore } from '../../data/charactersStore'
import { text as tt } from '../../i18n/sections/training'
import { text as nav } from '../../i18n/sections/nav'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'
import { travel } from '../../composables/subRoute'

const emit = defineEmits<{ notify: [text: string]; snapshot: [character: string] }>()

const m = messages
const { state, toggleFavorite, deleteAssets, moveAssets, suggest } = useAssetsStore()

/* ---------- 角色 ---------- */
const ui = usePersisted('assets-training', { character: CHARACTERS[0] as string })
const currentId=usePersisted('assets-character-id',{id:''})
const roster=computed(()=>rows.value.filter(r=>r.kind==='character'))
if(live && !roster.value.some(c=>c.id===currentId.id))currentId.id=roster.value.find(c=>c.data.name===ui.character)?.id||roster.value[0]?.id||''
watch(roster, list => {
  if (!live) return
  const current = list.find(r=>r.id===currentId.id) ?? list[0]
  currentId.id=current?.id || ''; ui.character=current?.data.name || ''
})
const mine = computed(() => state.assets.filter((asset) => live?ownerOf.value(asset)===currentId.id:asset.character === ui.character))
const currentKey = computed(() => (live ? currentId.id : ui.character))
/** 每張素材屬於哪個角色：實際模式看紀錄的角色 ID，示意模式看角色名稱 */
const ownerOf = computed(() => {
  const byId = new Map(rows.value.map((r) => [r.id, r.character]))
  return (asset: TrainAsset) => (live ? byId.get(asset.id) ?? '' : asset.character)
})
const characterList = useCharactersStore().state
const perCharacter = computed<PickItem[]>(() => {
  const tally = new Map<string, number>()
  for (const asset of state.assets) tally.set(ownerOf.value(asset), (tally.get(ownerOf.value(asset)) ?? 0) + 1)
  const known = characterList.characters.filter((c) => !c.id.startsWith('new-'))
  const list = live
    ? roster.value.map((r) => ({ key: r.id, name: r.data.name, game: r.data.game ?? '', trigger: r.data.trigger ?? '' }))
    : [...new Set([...CHARACTERS, ...known.map((c) => c.name)])].map((name) => {
        const c = known.find((k) => k.name === name)
        return { key: name, name, game: c?.game ?? '', trigger: c?.trigger ?? '' }
      })
  return list.map((c) => ({ ...c, count: tally.get(c.key) ?? 0 }))
})
/** 最近切換過的角色；分頁只顯示前幾個，點已經在分頁上的角色不會改變順序 */
const recent = usePersisted('assets-recent-characters', { keys: [] as string[] })
function touchRecent(key: string) {
  if (recent.keys.slice(0, 4).includes(key)) return
  recent.keys = [key, ...recent.keys.filter((k) => k !== key)].slice(0, 8)
}
if (currentKey.value && !recent.keys.includes(currentKey.value)) recent.keys = [currentKey.value, ...recent.keys].slice(0, 8)

// 從角色管理跳過來：直接切到那個角色
watch(
  () => handoff.assetsCharacter,
  (name) => {
    if (!name) return
    if(live && roster.value.some(r=>r.id===name)){currentId.id=name;ui.character=roster.value.find(r=>r.id===name)!.data.name}
    else if ((CHARACTERS as readonly string[]).includes(name)) ui.character = name
    handoff.assetsCharacter = null
  },
  { immediate: true },
)

function switchCharacter(name: string) {
  touchRecent(name)
  if(live){currentId.id=name;ui.character=roster.value.find(c=>c.id===name)?.data.name||""}else ui.character = name
  focusId.value = null
  checked.value = []
}

/** 這個角色離「可以建立快照」還差多少 */
const ready = computed(() => {
  const approved = mine.value.filter((a) => a.status === 'approved')
  // 已核准、沒有核心特徵錯誤、有 Caption：建立快照時可以被選用
  const usable = approved.filter((a) => canInclude(a) && a.caption.trim())
  return {
    approved: approved.length,
    usable: usable.length,
    noCaption: approved.filter((a) => !a.caption.trim()).length,
    validation: usable.filter((a) => a.validation).length,
  }
})
const READY_KEYS = ['approved', 'usable', 'noCaption', 'validation'] as const

/* ---------- 篩選 ---------- */
const filters = reactive({ q: '', fav: false, source: [] as AssetSource[], status: [] as AssetStatus[] })
type Facet = 'source' | 'status'
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

function passes(asset: TrainAsset, skip?: Facet) {
  if (filters.fav && !asset.favorite) return false
  if (tokens.value.length) {
    const text = [asset.file, asset.caption, asset.origin, ...asset.tags].join('\n').toLowerCase()
    if (!tokens.value.every((t) => text.includes(t))) return false
  }
  if (skip !== 'source' && filters.source.length && !filters.source.includes(asset.source)) return false
  if (skip !== 'status' && filters.status.length && !filters.status.includes(asset.status)) return false
  return true
}

const filtered = computed(() => mine.value.filter((asset) => passes(asset)))

function facet<K extends Facet>(key: K) {
  const tally = new Map<string, number>()
  for (const asset of mine.value) if (passes(asset, key)) tally.set(asset[key], (tally.get(asset[key]) ?? 0) + 1)
  return tally
}

const sourceCounts = computed(() => facet('source'))
const statusCounts = computed(() => facet('status'))
const hasFilters = computed(() => filters.fav || !!filters.q || filters.source.length > 0 || filters.status.length > 0)

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

function clearFilters() {
  filters.q = ''
  filters.fav = false
  filters.source = []
  filters.status = []
}

/* ---------- 單張審核 ---------- */
const captionTip = ref<{ id: string; x: number; y: number; below: boolean } | null>(null)
const captionField = ref<HTMLTextAreaElement>()
function showCaptionTip(event: Event, id: string) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const below = rect.top < 100
  captionTip.value = { id, x: Math.max(10, Math.min(rect.right - 240, window.innerWidth - 250)), y: below ? rect.bottom + 6 : rect.top - 6, below }
}
async function editCaption(id: string) {
  captionTip.value = null
  focusId.value = id
  await nextTick()
  captionField.value?.focus()
}
const focusId = ref<string | null>(null)
const { scroller, grid, visible, space, reset, windowed } = useGridWindow(filtered,
  () => focusId.value ? filtered.value.findIndex(asset => asset.id === focusId.value) : -1)
watch(filters, reset)
watch(currentKey, reset)

// 從我的產出跳過來：選中剛加入的那一張。實際模式要等目錄同步到這張圖，所以先記著，圖出現了才選
const pendingFocus = ref<string | null>(null)
watch(() => handoff.assetsFocus, (id) => {
  if (!id) return
  pendingFocus.value = id
  handoff.assetsFocus = null
}, { immediate: true })
watch([pendingFocus, () => mine.value.length], () => {
  const id = pendingFocus.value
  if (!id || !mine.value.some((asset) => asset.id === id)) return
  pendingFocus.value = null
  focusId.value = id
}, { immediate: true })
const focus = computed(() => state.assets.find((asset) => asset.id === focusId.value) ?? null)
/** 第一下選取並打開右側審核欄，再點同一張或點審核欄的圖才放大檢視 */
const viewing = ref(false)
function pick(asset: TrainAsset) {
  if (focusId.value === asset.id) viewing.value = true
  else focusId.value = asset.id
}
const viewerImages = computed<ViewerImage[]>(() => filtered.value.map((a) => ({
  id: a.id, file: a.file, width: a.width, height: a.height,
  originalUrl: live ? undefined : mockPicture(a.hue, a.art, a.width, a.height),
})))
const captionSuggestion = computed(() => {
  const image = focus.value
  if (!image) return ''
  return live ? row(image.id)?.data.suggestedCaption || '' : image.suggestion
})
const sending = reactive(new Set<string>())
const activeTags = computed(() => new Set<string>(rows.value
  .filter(r => r.kind === 'job' && r.data.task === 'tag' && ['queued', 'running'].includes(r.status))
  .flatMap(r => r.data.ids ?? [])))
const submitted = new Map<string, string[]>()
watch(rows, () => {
  for (const [jobId, ids] of submitted) {
    const job = row(jobId)
    if (!job || ['queued', 'running'].includes(job.status)) continue
    ids.forEach(id => sending.delete(id))
    submitted.delete(jobId)
    if (job.data.error) emit('notify', String(job.data.error))
  }
})
const tagging = (id: string) => sending.has(id) || activeTags.value.has(id)
const showScores = ref(false)


/** 不符合條件時自動取消「加入資料集」 */
function enforce(asset: TrainAsset) {
  if (!canInclude(asset)) asset.include = false
}

function setStatus(asset: TrainAsset, status: AssetStatus) {
  asset.status = status
  enforce(asset)
}

function setCoreError(asset: TrainAsset, value: boolean) {
  asset.coreError = value
  enforce(asset)
}

/** 送出 WD14 標註；完成時建議會直接填進還是空白的 caption（已有內容的不覆蓋） */
async function makeSuggestions(images: TrainAsset[], notice = m.value.assets.review.wd14Queued) {
  const pending = images.filter(image => !tagging(image.id))
  if (!pending.length) return
  pending.forEach(image => sending.add(image.id))
  try {
    const jobs = await suggest(pending, true)
    for (const { job, ids } of jobs) submitted.set(job, ids)
    if (!jobs.length) pending.forEach(image => sending.delete(image.id))
    emit('notify', notice)
  } catch (error) {
    pending.forEach(image => sending.delete(image.id))
    emit('notify', String(error))
  }
}

/* ---------- 批次補齊 caption ---------- */
const suggestionOf = (asset: TrainAsset) => (live ? row(asset.id)?.data.suggestedCaption || '' : asset.suggestion).trim()
/** 把已有的 WD14 建議填進空白的 caption，回傳填了幾張 */
function adoptSuggestions(list: TrainAsset[]) {
  let n = 0
  for (const asset of list) {
    const text = suggestionOf(asset)
    if (text && !asset.caption.trim()) {
      asset.caption = text
      n++
    }
  }
  return n
}
/** 這個角色還沒有 caption、也還沒被淘汰的圖 */
const captionless = computed(() => mine.value.filter((a) => a.status !== 'rejected' && !a.caption.trim()))
const fillable = computed(() => captionless.value.filter((a) => !tagging(a.id)))
/** 一鍵補齊：有建議的直接填入，其餘送出 WD14，完成後自動填入 */
async function fillCaptions(list: TrainAsset[]) {
  const targets = list.filter((a) => !a.caption.trim() && !tagging(a.id))
  if (!targets.length) return emit('notify', tt.value.caption.nothing)
  const adopted = adoptSuggestions(targets)
  const rest = targets.filter((a) => !a.caption.trim())
  if (rest.length) await makeSuggestions(rest, tt.value.caption.queued(rest.length))
  else emit('notify', tt.value.caption.adopted(adopted))
}
/** 勾選的圖裡，有建議而 caption 還空白的 */
const checkedAdoptable = computed(() => checkedAssets.value.filter((a) => !a.caption.trim() && suggestionOf(a)))

/* ---------- 多選與批次操作 ---------- */
const checked = ref<string[]>([])
const checkedSet = computed(() => new Set(checked.value))
const checkedAssets = computed(() => state.assets.filter(asset => checkedSet.value.has(asset.id)))
/** 目前篩選出來的圖都勾了：全選按鈕顯示為填滿，再按一次就清除 */
const allChecked = computed(() => filtered.value.length > 0 && filtered.value.every(a => checkedSet.value.has(a.id)))
function toggleAll() {
  checked.value = allChecked.value ? [] : [...new Set([...checked.value, ...filtered.value.map((a) => a.id)])]
}

/* ---------- 移動到其他角色或來源 ---------- */
const moving = ref<string[]>([])
/** 生成產出屬於生成任務，要先加入素材才能移動 */
const isGenerated = (asset: TrainAsset) => live && !!row(asset.id)?.data.job
const movingAssets = computed(() => {
  const ids = new Set(moving.value)
  return state.assets.filter(a => ids.has(a.id) && !isGenerated(a))
})
const movingSkipped = computed(() => moving.value.length - movingAssets.value.length)
async function confirmMove(target: string, source: AssetSource | undefined) {
  const ids = movingAssets.value.map((a) => a.id)
  const name = perCharacter.value.find((c) => c.key === target)?.name ?? ''
  try {
    await moveAssets(ids, target, source)
  } catch (error) {
    emit('notify', String(error))
    return
  }
  if (target !== currentKey.value) {
    checked.value = checked.value.filter((id) => !ids.includes(id))
    if (focusId.value && ids.includes(focusId.value)) focusId.value = null
  }
  emit('notify', tt.value.move.done(ids.length, name))
}

function bulkStatus(status: AssetStatus) {
  for (const asset of checkedAssets.value) setStatus(asset, status)
}

/* ---------- 刪除 ---------- */
const deleting = ref<string[]>([])
const deletingAssets = computed(() => {
  const ids = new Set(deleting.value)
  return state.assets.filter(asset => ids.has(asset.id))
})

function confirmDelete() {
  const ids = deleting.value
  deleteAssets(ids)
  checked.value = checked.value.filter((id) => !ids.includes(id))
  if (focusId.value && ids.includes(focusId.value)) focusId.value = null
  deleting.value = []
  emit('notify', m.value.assets.confirm.deleted(ids.length))
}

/* ---------- 匯入 ---------- */
/** 開著匯入彈窗時是要帶進去的檔案；null 表示沒開 */
const importFiles = ref<File[] | null>(null)
function openImport(files: File[] = []) {
  if (importFiles.value) return
  importFiles.value = files
}
function imported(count: number, character: string) {
  importFiles.value = null
  if (character !== currentKey.value) switchCharacter(character)
  emit('notify', m.value.assets.importer.done(count))
}

function onPaste(event: ClipboardEvent) {
  const data = event.clipboardData
  if (!data || event.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, [contenteditable]')) return
  const files = data.files.length ? Array.from(data.files) : Array.from(data.items)
    .map(item => item.getAsFile()).filter((file): file is File => file !== null)
  const images = files.filter(isTrainingImage)
  if (!images.length) return
  event.preventDefault()
  openImport(images)
}
onMounted(() => window.addEventListener('paste', onPaste))
onBeforeUnmount(() => window.removeEventListener('paste', onPaste))

/* 整個畫面都能拖放：拖進檔案時蓋上提示，放開後打開匯入彈窗 */
const dragDepth = ref(0)
const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
function onDragEnter(e: DragEvent) {
  if (!hasFiles(e) || importFiles.value || moving.value.length || deleting.value.length) return
  e.preventDefault()
  dragDepth.value++
}
function onDragOver(e: DragEvent) {
  if (!dragDepth.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onDragLeave() {
  if (dragDepth.value) dragDepth.value--
}
function onDrop(e: DragEvent) {
  if (!dragDepth.value) return
  e.preventDefault()
  dragDepth.value = 0
  const files = Array.from(e.dataTransfer?.files ?? [])
  const images = files.filter(isTrainingImage)
  if (files.length > images.length) emit('notify', tt.value.importer.skipped(files.length - images.length))
  if (images.length) openImport(images)
}

/** 逐層收起；有東西被收起就回傳 true（外層按 Esc 時先呼叫） */
function dismiss() {
  if (viewing.value) viewing.value = false
  else if (focusId.value) focusId.value = null
  else if (checked.value.length) checked.value = []
  else return false
  return true
}

defineExpose({ dismiss })
</script>

<template>
  <div class="ao ta" @dragenter="onDragEnter" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <div class="ao__main">
      <div class="ao__bar">
        <!-- 角色與準備狀況 -->
        <div class="ao__row ta__top">
          <CharacterSwitch :items="perCharacter" :model-value="currentKey" :recent="recent.keys" :label="m.assets.filters.character" @update:model-value="switchCharacter" />

          <!-- 準備訓練：這個角色離建快照還差多少，以及通往訓練的下一步。整組一起換行，不會拆開 -->
          <div class="ta__prep" role="group" :aria-label="nav.readyLabel">
            <dl class="ta__ready">
              <div v-for="key in READY_KEYS" :key="key" :class="{ 'is-warn': key === 'noCaption' && ready.noCaption > 0, 'is-main': key === 'usable' }">
                <dt>{{ m.assets.ready[key] }}</dt>
                <dd>{{ ready[key] }}</dd>
              </div>
            </dl>
            <button v-if="captionless.length" class="btn ta__fill" type="button" :disabled="!fillable.length" :title="tt.caption.fillHint" @click="fillCaptions(captionless)">
              <span>{{ fillable.length ? tt.caption.fillAll(fillable.length) : m.assets.review.wd14Working }}</span>
            </button>
            <button class="btn" type="button" :class="{ 'btn--solid': ready.usable > 0 }" :disabled="!ready.usable" :title="ready.usable ? undefined : nav.snapshotNeed" @click="emit('snapshot', currentKey)">
              <span>
                {{ m.assets.ready.snapshot }}
                <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
              </span>
            </button>
            <p v-if="!ready.usable" class="ta__need">{{ nav.snapshotNeed }}</p>
          </div>
        </div>

        <div class="ao__row">
          <label class="rsearch">
            <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14" />
            </svg>
            <input v-model="filters.q" type="search" :placeholder="m.assets.searchTraining" :aria-label="m.assets.searchTraining" spellcheck="false" />
            <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
              </svg>
            </button>
          </label>
          <p class="ao__count">{{ m.assets.count(filtered.length, mine.length) }}</p>
          <button class="btn" type="button" :class="{ 'btn--solid': allChecked }" :aria-pressed="allChecked" :title="allChecked ? tt.selectAll.off : undefined" :disabled="!filtered.length" @click="toggleAll"><span>{{ m.assets.bulk.selectAll }}</span></button>
          <button class="btn" type="button" :class="{ 'btn--solid': !ready.usable }" aria-haspopup="dialog" @click="openImport()">
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 9.500V2M4 5l3-3 3 3M2 9.500v2.500h10V9.500" /></svg>
              {{ m.assets.importer.open }}
            </span>
          </button>
        </div>

        <div class="ao__row ao__row--facets">
          <button
            v-for="s in ASSET_SOURCES"
            :key="s"
            class="tchip"
            type="button"
            :class="{ 'is-on': filters.source.includes(s), 'is-zero': !sourceCounts.get(s) }"
            :aria-pressed="filters.source.includes(s)"
            @click="toggleIn(filters.source, s)"
          >
            <span>{{ m.assets.sources[s] }}<em>{{ sourceCounts.get(s) ?? 0 }}</em></span>
          </button>
          <i class="ao__sep" />
          <button
            v-for="s in ASSET_STATUSES"
            :key="s"
            class="tchip"
            type="button"
            :class="[`is-${s}`, { 'is-on': filters.status.includes(s), 'is-zero': !statusCounts.get(s) }]"
            :aria-pressed="filters.status.includes(s)"
            @click="toggleIn(filters.status, s)"
          >
            <span><i />{{ m.assets.statuses[s] }}<em>{{ statusCounts.get(s) ?? 0 }}</em></span>
          </button>
          <i class="ao__sep" />
          <button class="tchip" type="button" :class="{ 'is-on': filters.fav }" :aria-pressed="filters.fav" @click="filters.fav = !filters.fav">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" :fill="filters.fav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
              {{ m.assets.favOnly }}
            </span>
          </button>
          <button v-if="hasFilters" class="ao__clear" type="button" @click="clearFilters">{{ m.assets.clear }}</button>
        </div>
      </div>

      <div ref="scroller" class="ao__scroll" @scroll.passive="captionTip = null">
        <div ref="grid" class="ao__tiles" :style="space">
          <div
            v-for="asset in visible"
            :key="asset.id"
            class="otile ttile"
            :class="[`is-${asset.status}`, { 'is-selected': asset.id === focusId, 'is-checked': checkedSet.has(asset.id) }]"
          >
            <button class="otile__open" type="button" :aria-label="asset.file" :aria-pressed="asset.id === focusId" @click="pick(asset)">
              <AssetThumbnail :image="asset" :preload="windowed" :data-asset-id="asset.id" />
            </button>
            <span class="ttile__source" :class="`is-${asset.source}`">{{ m.assets.sources[asset.source] }}</span>
            <span class="ttile__status"><i />{{ m.assets.statuses[asset.status] }}</span>
            <button v-if="asset.status === 'approved' && !asset.caption.trim()" type="button" class="ttile__ds is-warn"
              :aria-label="m.assets.ready.noCaption" :aria-describedby="captionTip?.id === asset.id ? 'training-caption-tip' : undefined"
              @mouseenter="showCaptionTip($event, asset.id)" @mouseleave="captionTip = null"
              @focus="showCaptionTip($event, asset.id)" @blur="captionTip = null"
              @keydown.esc.stop="captionTip = null" @click="editCaption(asset.id)">!</button>
            <label class="ttile__check" :title="m.assets.bulk.selected(checked.length)">
              <input v-model="checked" type="checkbox" :value="asset.id" :aria-label="asset.file" />
              <i />
            </label>
          </div>
        </div>

        <!-- 一個角色都沒有 → 先去建立角色；目前角色沒有素材 → 匯入；有素材但都被篩掉 → 清除搜尋與篩選 -->
        <EmptyState v-if="!perCharacter.length" :title="et.trainingNoCharacter.title" :hint="et.trainingNoCharacter.hint">
          <button class="btn btn--solid" type="button" @click="travel(['characters'], m.assets.hub.training.title)"><span>{{ et.trainingNoCharacter.action }}</span></button>
        </EmptyState>
        <EmptyState v-else-if="!mine.length" :title="et.training.title" :hint="et.training.hint">
          <button class="btn btn--solid" type="button" aria-haspopup="dialog" @click="openImport()"><span>{{ et.training.action }}</span></button>
        </EmptyState>
        <EmptyState v-else-if="!filtered.length" :title="m.assets.empty" :hint="m.assets.emptyHint">
          <button class="btn" type="button" @click="clearFilters"><span>{{ et.clearFilters }}</span></button>
        </EmptyState>
      </div>

      <!-- 批次操作 -->
      <Transition name="abar">
        <div v-if="checked.length" class="abar">
          <b>{{ m.assets.bulk.selected(checked.length) }}</b>
          <em>{{ m.assets.bulk.setStatus }}</em>
          <button v-for="s in ASSET_STATUSES" :key="s" class="tchip" type="button" :class="`is-${s}`" @click="bulkStatus(s)">
            <span><i />{{ m.assets.statuses[s] }}</span>
          </button>
          <i />
          <button class="btn" type="button" :disabled="checkedAssets.every(a => tagging(a.id))" @click="makeSuggestions(checkedAssets)"><span>{{ m.assets.bulk.wd14 }}</span></button>
          <button v-if="checkedAdoptable.length" class="btn" type="button" :title="tt.caption.adoptHint" @click="emit('notify', tt.caption.adopted(adoptSuggestions(checkedAdoptable)))"><span>{{ tt.caption.adopt(checkedAdoptable.length) }}</span></button>
          <i />
          <button class="btn" type="button" @click="moving = [...checked]"><span>{{ tt.move.open }}</span></button>
          <button class="btn btn--danger" type="button" @click="deleting = [...checked]"><span>{{ m.assets.bulk.delete }}</span></button>
          <button class="ao__clear" type="button" @click="checked = []">{{ m.assets.bulk.clear }}</button>
        </div>
      </Transition>
    </div>

    <!-- 右側：單張審核 -->
    <AssetDetailsPanel v-if="focus" section="training" :default-width="396" class="ta__panel">
      <header>
        <h3 :title="focus.file">{{ focus.file }}</h3>
        <button type="button" :aria-label="m.assets.panel.close" :title="m.assets.panel.close" @click="focusId = null">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </header>
      <div class="ao__panelbody">
        <button type="button" :aria-label="m.refs.actions.zoom" :title="m.refs.actions.zoom" class="ao__shot" :style="{ '--ar': focus.width / focus.height }" @click="viewing = true">
          <AssetPreview :image="focus" :covered="viewing" />
        </button>

        <p class="ta__meta">
          <b :class="`is-${focus.source}`">{{ m.assets.sources[focus.source] }}</b>
          <span v-if="focus.medium">{{ m.assets.media[focus.medium] }}</span>
          <span>{{ focus.width }} × {{ focus.height }}</span>
          <button v-if="!isGenerated(focus)" class="ta__link ta__move" type="button" @click="moving = [focus.id]">{{ tt.move.open }}</button>
          <button
            type="button"
            :class="{ 'is-on': focus.favorite }"
            :aria-pressed="focus.favorite"
            :aria-label="focus.favorite ? m.assets.removeFav : m.assets.addFav"
            :title="focus.favorite ? m.assets.removeFav : m.assets.addFav"
            @click="toggleFavorite(focus)"
          >
            <svg viewBox="0 0 14 14" width="15" height="15" :fill="focus.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
              <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
            </svg>
          </button>
        </p>

        <div class="ta__field">
          <span>{{ m.assets.review.status }}</span>
          <div class="ta__chips" role="radiogroup" :aria-label="m.assets.review.status">
            <button v-for="s in ASSET_STATUSES" :key="s" class="tchip" type="button" role="radio" :class="[`is-${s}`, { 'is-on': focus.status === s }]" :aria-checked="focus.status === s" @click="setStatus(focus, s)">
              <span><i />{{ m.assets.statuses[s] }}</span>
            </button>
          </div>
        </div>

        <div class="ta__field">
          <span>{{ m.assets.review.rating }}</span>
          <div class="ta__pips is-big" role="radiogroup" :aria-label="m.assets.review.rating">
            <button v-for="n in 5" :key="n" type="button" role="radio" :class="{ 'is-on': n <= focus.rating }" :aria-checked="n === focus.rating" :aria-label="String(n)" @click="focus.rating = focus.rating === n ? n - 1 : n" />
            <b>{{ focus.rating }}</b>
          </div>
        </div>

        <label class="lform__check ta__core">
          <input type="checkbox" :checked="focus.coreError" @change="setCoreError(focus, ($event.target as HTMLInputElement).checked)" />
          <i />
          <span>{{ m.assets.review.coreError }}</span>
        </label>

        <!-- 七項細評：需要時再展開 -->
        <div class="ta__scores">
          <button class="ta__toggle" type="button" :aria-expanded="showScores" @click="showScores = !showScores">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
            {{ m.assets.review.detail }}
          </button>
          <ul v-if="showScores">
            <li v-for="(label, i) in m.assets.review.scores" :key="i">
              <span>{{ label }}</span>
              <div class="ta__pips" role="radiogroup" :aria-label="label">
                <button
                  v-for="n in 5"
                  :key="n"
                  type="button"
                  role="radio"
                  :class="{ 'is-on': n <= focus.scores[i] }"
                  :aria-checked="n === focus.scores[i]"
                  :aria-label="String(n)"
                  @click="focus.scores[i] = focus.scores[i] === n ? n - 1 : n"
                />
                <b>{{ focus.scores[i] }}</b>
              </div>
            </li>
          </ul>
        </div>

        <label class="ta__field">
          <span>{{ m.assets.review.tags }}<small>{{ m.assets.review.listHint }}</small></span>
          <input type="text" :value="focus.tags.join(', ')" maxlength="200" spellcheck="false" @change="focus.tags = splitTags(($event.target as HTMLInputElement).value)" />
        </label>

        <div class="ta__field">
          <span>
            {{ m.assets.review.caption }}
            <button class="ta__link" type="button" :disabled="tagging(focus.id)" @click="makeSuggestions([focus])">{{ tagging(focus.id) ? m.assets.review.wd14Working : m.assets.review.wd14 }}</button>
          </span>
          <textarea ref="captionField" v-model="focus.caption" :aria-label="m.assets.review.caption" rows="4" maxlength="800" spellcheck="false" />
          <p v-if="captionSuggestion && captionSuggestion !== focus.caption" class="ta__suggest" role="status">
            <span>{{ captionSuggestion }}</span>
            <button class="ta__link" type="button" @click="focus.caption = captionSuggestion">{{ m.assets.review.useSuggestion }}</button>
          </p>
        </div>

        <div class="ta__flags">
          <label class="lform__check">
            <input v-model="focus.validation" type="checkbox" />
            <i />
            <span>{{ m.assets.review.validation }}</span>
          </label>
        </div>

        <label class="ta__field">
          <span>{{ m.assets.review.origin }}</span>
          <input v-model="focus.origin" type="text" maxlength="120" />
        </label>
        <label class="ta__field">
          <span>{{ m.assets.review.license }}</span>
          <input v-model="focus.license" type="text" maxlength="80" />
        </label>

        <button class="btn btn--danger ta__delete" type="button" @click="deleting = [focus.id]"><span>{{ m.assets.bulk.delete }}</span></button>
      </div>
    </AssetDetailsPanel>

    <div v-if="dragDepth" class="ta__dropzone" aria-hidden="true">
      <div>
        <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>
        <b>{{ tt.importer.dropHere(perCharacter.find((c) => c.key === currentKey)?.name ?? '') }}</b>
        <span>{{ tt.importer.dropHint }}</span>
      </div>
    </div>

    <OutputViewer v-if="viewing && focus" :images="viewerImages" :id="focus.id" @select="focusId = $event" @close="viewing = false" />

    <AssetImportDialog
      v-if="importFiles"
      :files="importFiles"
      :items="perCharacter"
      :current="currentKey"
      :recent="recent.keys"
      @close="importFiles = null"
      @done="imported"
      @notify="(text) => emit('notify', text)"
    />
    <AssetMoveDialog
      v-if="moving.length"
      :assets="movingAssets"
      :skipped="movingSkipped"
      :items="perCharacter"
      :current="currentKey"
      :recent="recent.keys"
      @close="moving = []"
      :move="confirmMove"
    />

    <AssetConfirm
      v-if="deleting.length"
      :items="deletingAssets.map((a) => ({ id: a.id, hue: a.hue, art: a.art, favorite: a.favorite }))"
      @cancel="deleting = []"
      @confirm="confirmDelete"
    />
  </div>
  <Teleport to="body">
    <div v-if="captionTip && filtered.some(a => a.id === captionTip?.id && a.status === 'approved' && !a.caption.trim())"
      id="training-caption-tip" role="tooltip" class="ttile-tip"
      :style="{left: captionTip.x + 'px', top: captionTip.y + 'px', transform: captionTip.below ? undefined : 'translateY(-100%)'}">
      {{ m.assets.captionWarning }}
    </div>
  </Teleport>
</template>

<style>
/* ---------- 角色與準備狀況 ---------- */
.ta__top {
  gap: 10px 18px;
}

.ta__chars {
  display: flex;
  flex-wrap: wrap;
  margin-right: auto;
  padding-left: 4px;
}

.ta__chars button {
  height: 40px;
  margin-left: -1px;
  padding: 0 16px;
  border: 1px solid var(--line-strong);
  font-size: 14.5px;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    color 0.2s,
    border-color 0.2s;
}

.ta__chars button span {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
  transform: skewX(10deg);
}

.ta__chars em {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  opacity: 0.7;
}

.ta__chars button:hover {
  color: var(--text);
}

.ta__chars button.is-on {
  position: relative;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 900;
}

/* 準備狀況與「建立快照」綁在一起靠右，寬度不夠時整組換到下一行 */
.ta__prep {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 14px;
  margin-left: auto;
}

.ta__need {
  flex-basis: 100%;
  font-size: 12px;
  text-align: right;
  color: var(--text-2);
}

.ta__ready {
  display: flex;
  gap: 20px;
  margin: 0;
}

.ta__ready dt {
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.ta__ready dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.ta__ready .is-main dd {
  color: var(--accent);
}

.ta__ready .is-warn dd {
  color: var(--warn);
}

/* 主區變窄（窄視窗，或右側審核面板開著）：角色分頁只留目前這個與「全部角色」，其餘從選單切換，工具列少佔兩列 */
.ta .ao__main {
  container: ta-main / inline-size;
}

@container ta-main (max-width: 760px) {
  .chsw:has(.chsw__all) .ta__chars > button:not(.is-on) {
    display: none;
  }

  .ta__prep {
    gap: 8px 10px;
  }

  .ta__ready {
    gap: 12px;
  }
}

/* ---------- 拖放匯入 ---------- */
.ta {
  position: relative;
}

.ta__dropzone {
  position: absolute;
  inset: 10px;
  z-index: 20;
  display: grid;
  place-items: center;
  border: 2px dashed var(--accent);
  background: color-mix(in srgb, var(--bg) 78%, transparent);
  backdrop-filter: blur(3px);
  pointer-events: none;
  animation: vt-fade-in 0.18s;
}

.ta__dropzone div {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--accent);
}

.ta__dropzone b {
  font-size: 22px;
  font-weight: 900;
  color: var(--text);
  transform: skewX(-8deg);
}

.ta__dropzone span {
  font-size: 13px;
  color: var(--text-2);
}

.ta__meta .ta__move {
  display: inline;
  width: auto;
  height: auto;
  margin-left: 4px;
  color: var(--accent);
}

.ta .is-wide {
  grid-column: 1 / -1;
}

/* ---------- 欄位 ---------- */
.ta__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.ta__field > span:first-child {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.ta__field small {
  font-size: 11px;
  color: var(--text-3);
}

.ta__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.ta input[type='text'],
.ta textarea {
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card-hover);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.ta textarea {
  resize: vertical;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.7;
}

.ta input[type='text']:focus,
.ta textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

/* 狀態的顏色 */
.tchip.is-pending i {
  background: var(--warn);
}

.tchip.is-approved i {
  background: var(--ok);
}

.tchip.is-fix i {
  background: var(--accent);
}

.tchip.is-rejected i {
  background: var(--bad);
}

/* ---------- 縮圖上的標記 ---------- */
.ttile.is-rejected .otile__open i {
  filter: grayscale(0.9) brightness(0.55);
}

.ttile.is-checked {
  z-index: 1;
  outline: 3px solid var(--accent);
}

.ttile__status {
  position: absolute;
  left: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px 0 7px;
  font-size: 11.5px;
  line-height: 21px;
  color: #fff;
  background: rgba(8, 8, 12, 0.66);
  pointer-events: none;
}

.ttile__status i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warn);
}

.ttile.is-approved .ttile__status i {
  background: #3ecf8e;
}

.ttile.is-fix .ttile__status i {
  background: var(--accent);
}

.ttile.is-rejected .ttile__status i {
  background: #ff6b6b;
}

.ttile__ds {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 700;
  /* 可點範圍至少 24px */
  min-width: 24px;
  line-height: 24px;
  text-align: center;
  color: #fff;
  background: var(--ok);
  cursor: help;
  border: 0;
}
.ttile__ds:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.ttile-tip { position: fixed; z-index: 1000; pointer-events: none; width: min(240px, calc(100vw - 20px)); box-sizing: border-box; padding: 8px 12px; background: #24242a; border-left: 3px solid #f2b84b; color: #fff; font-size: 13px; line-height: 1.5; border-radius: 2px }

.ttile__ds.is-warn {
  color: #1c1300;
  background: #f2b84b;
}

.ttile__check {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  cursor: pointer;
  background: rgba(8, 8, 12, 0.55);
  opacity: 0;
  transition: opacity 0.15s;
}

.ttile:hover .ttile__check,
.ttile.is-checked .ttile__check,
.ttile__check:focus-within {
  opacity: 1;
}

.ttile__check input {
  position: absolute;
  opacity: 0;
}

.ttile__check i {
  position: relative;
  width: 14px;
  height: 14px;
  border: 1.5px solid #fff;
}

.ttile__check input:checked + i {
  border-color: var(--accent);
  background: var(--accent);
}

.ttile__check input:checked + i::after {
  content: '';
  position: absolute;
  left: 3.5px;
  top: 0;
  width: 4px;
  height: 8px;
  border: solid var(--on-accent);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

/* ---------- 審核面板 ---------- */
.ta__panel {
  width: 396px;
}

.ta__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 12.5px;
  color: var(--text-2);
}

.ta__meta b {
  padding: 0 9px;
  font-size: 12px;
  line-height: 21px;
  transform: skewX(-10deg);
}

.ta__meta button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  color: var(--text-3);
  transition: color 0.15s;
}

.ta__meta button:hover,
.ta__meta button.is-on {
  color: #d9a400;
}

/* 評分：斜向的格子 */
.ta__pips {
  display: flex;
  align-items: center;
  gap: 3px;
  padding-left: 3px;
}

.ta__pips button {
  width: 22px;
  height: 10px;
  background: var(--line);
  transform: skewX(-10deg);
  transition: background-color 0.15s;
}

.ta__pips.is-big button {
  width: 38px;
  height: 16px;
}

.ta__pips button:hover {
  background: var(--line-strong);
}

.ta__pips button.is-on {
  background: var(--accent);
}

.ta__pips b {
  margin-left: 8px;
  font-family: var(--font-display);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.ta__pips.is-big b {
  font-size: 20px;
}

.ta__core {
  font-size: 13.5px;
}

.ta__toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  transition: color 0.15s;
}

.ta__toggle:hover {
  color: var(--accent);
}

.ta__toggle svg {
  transition: rotate 0.25s var(--ease-out);
}

.ta__toggle[aria-expanded='true'] svg {
  rotate: 90deg;
}

.ta__scores ul {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.ta__scores li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: var(--text-2);
}

.ta__link {
  margin-left: auto;
  font-size: 12px;
  white-space: nowrap;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  transition: border-color 0.15s;
}

.ta__link:hover {
  border-color: var(--accent);
}

.ta__suggest {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 7px 10px;
  border-left: 2px solid var(--accent);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  color: var(--text-2);
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.ta__suggest span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.ta__flags {
  display: flex;
  flex-wrap: wrap;
  gap: 9px 22px;
  padding: 12px 14px;
  border: 1px solid var(--line-strong);
  font-size: 13.5px;
  background: var(--card-hover);
}

.ta__flags .is-disabled {
  opacity: 0.45;
  cursor: default;
}

.ta__hint {
  flex: 1 1 100%;
  font-size: 12px;
  color: var(--text-3);
}

.ta__delete {
  align-self: flex-start;
  margin: 4px 0 0 4px;
}

@media (max-width: 900px) {
  .ta__ready {
    gap: 14px;
  }
}
</style>
