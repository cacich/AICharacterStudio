<script setup lang="ts">
import '../../shared/assetTiles.css'
import { useGridWindow } from '../../shared/useGridWindow'
import OutputViewer from '../OutputViewer.vue'
import { live } from '../../data/workstation'
import AssetDetailsPanel from "./AssetDetailsPanel.vue"
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { handoff } from '../../data/handoff'
import { outputDraft } from '../../data/referenceRemix'
import { OUTPUT_STATES, outputMarks as marks, useAssetsStore, type OutputBatch, type OutputImage, type OutputState } from '../../data/assetsStore'
import { messages } from '../../i18n'
import FilterMenu from '../../shared/components/FilterMenu.vue'
import { timestamp } from '../jobs/format'
import { fail } from '../../data/production'
import AssetThumbnail from './AssetThumbnail.vue'
import AssetPreview from './AssetPreview.vue'
import MarkStatus from './MarkStatus.vue'
import { mockPicture } from '../refs/art'
import AssetConfirm from './AssetConfirm.vue'
import CullMode from './CullMode.vue'
import AssetMoveDialog from './AssetMoveDialog.vue'
import type { PickItem } from './CharacterPicker.vue'
import { owner, row, rows } from '../../data/production'
import { CHARACTERS } from '../../data/assetsStore'
import { useCharactersStore } from '../../data/charactersStore'
import { usePersisted } from '../../composables/usePersisted'
import { text as tt } from '../../i18n/sections/training'
import { text as nav } from '../../i18n/sections/nav'
import { travel } from '../../composables/subRoute'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const props = defineProps<{
  /** 目前是否在挑片模式（由網址決定） */
  cull: boolean
}>()

const emit = defineEmits<{ notify: [text: string]; cull: [open: boolean] }>()

const m = messages
const { state, setState, setMany, toggleFavorite, deleteOutputs, promote, moveOutputs } = useAssetsStore()

type Item = { image: OutputImage; batch: OutputBatch }

/* ---------- 篩選 ---------- */
const FACETS = ['state', 'character', 'model', 'workflow', 'lora'] as const
const MENUS = ['character', 'model', 'workflow', 'lora'] as const

const filters = reactive({
  q: '',
  fav: false,
  state: [] as OutputState[],
  character: [] as string[],
  model: [] as string[],
  workflow: [] as string[],
  lora: [] as string[],
})

// 角色、模型、工作流與 LoRA 在同一批圖片間相同。一次算好，避免每個選單逐張拆解配方。
const groups = computed(() => state.batches.map(batch => ({
  values: { character: [batch.character], model: [batch.model], workflow: [batch.workflow], lora: batch.loras.map(l => l.name) },
  items: batch.images.map(image => ({ image, batch })),
})))
const items = computed<Item[]>(() => groups.value.flatMap(group => group.items))
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))
const searched = computed(() => {
  const terms = tokens.value
  if (!terms.length && !filters.fav) return groups.value
  return groups.value.map(({ values, items }) => {
    const batch = items[0]?.batch
    const common = terms.length && batch ? [batch.character, batch.prompt, batch.model].join('\n').toLowerCase() : ''
    const remaining = terms.filter(t => !common.includes(t))
    return { values, items: items.filter(({ image }) => (!filters.fav || image.favorite)
      && (!remaining.length || remaining.every(t => image.file.toLowerCase().includes(t)))) }
  })
})
const matched = computed(() => {
  const active = MENUS.filter(key => filters[key].length)
  return searched.value.map(group => ({
    ...group, missed: active.filter(key => !group.values[key].some(value => filters[key].includes(value))),
  }))
})
const candidates = computed(() => matched.value.filter(group => !group.missed.length).flatMap(group => group.items))
const filtered = computed(() => {
  const states = new Set(filters.state)
  return states.size ? candidates.value.filter(item => states.has(item.image.state)) : candidates.value
})

const stateCounts = computed(() => {
  const counts = new Map<OutputState, number>()
  for (const { image } of candidates.value) counts.set(image.state, (counts.get(image.state) ?? 0) + 1)
  return counts
})
const menuOptions = computed(() => {
  const states = new Set(filters.state)
  const tally = { character: new Map<string, number>(), model: new Map<string, number>(),
    workflow: new Map<string, number>(), lora: new Map<string, number>() }
  // 每個選單只忽略自己的篩選條件，仍列出目前為零的選項。
  for (const group of matched.value) {
    const count = states.size ? group.items.filter(item => states.has(item.image.state)).length : group.items.length
    for (const key of MENUS) {
      const n = group.missed.length === 0 || (group.missed.length === 1 && group.missed[0] === key) ? count : 0
      for (const value of group.values[key]) tally[key].set(value, (tally[key].get(value) ?? 0) + n)
    }
  }
  const out = {} as Record<(typeof MENUS)[number], { value: string; count: number }[]>
  for (const key of MENUS) out[key] = [...tally[key]].map(([value, count]) => ({ value, count }))
    .sort((a,b) => b.count - a.count || a.value.localeCompare(b.value))
  return out
})

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

const activeChips = computed(() => MENUS.flatMap((key) => filters[key].map((value) => ({ key, value }))))
const hasFilters = computed(() => filters.fav || !!filters.q || FACETS.some((key) => filters[key].length > 0))

function clearFilters() {
  filters.q = ''
  filters.fav = false
  for (const key of FACETS) filters[key].length = 0
}

/* ---------- 批次 ---------- */
/** 這一批還沒決定的全部淘汰 */
function dropRest(batch: OutputBatch) {
  return setMany(batch.images.filter(image => image.state === 'new'), 'trash')
}

/* ---------- 待刪除 ---------- */
const trash = computed(() => items.value.filter((item) => item.image.state === 'trash').map((item) => item.image))
const confirming = ref(false)
const confirmedImages = ref<typeof trash.value>([])
let trashOwners: Record<string,string> = {}
let trashVersions: Record<string,string> = {}
function confirmTrash() {
  confirmedImages.value = [...trash.value]
  trashOwners = Object.fromEntries(confirmedImages.value.map(image => [image.id, owner(image.id)]))
  trashVersions = Object.fromEntries(confirmedImages.value.map(image => [image.id, image.cullVersion ?? '']))
  confirming.value = true
}
const deleteMode = ref(false)
const priorStates = new Map<string, OutputState>()
const marking = reactive(new Set<string>())
function toggleDeleteMode() {
  deleteMode.value = !deleteMode.value
  priorStates.clear()
  selectedId.value = null
  viewing.value = false
}
async function toggleTrash(image: OutputImage) {
  if (marking.has(image.id)) return
  marking.add(image.id)
  const next = image.state === 'trash' ? priorStates.get(image.id) ?? 'new' : 'trash'
  if (next === 'trash') priorStates.set(image.id, image.state)
  try { await setState(image, next) }
  catch (error) { fail(error) }
  finally { marking.delete(image.id) }
}

function restoreAll() {
  return setMany(trash.value, 'new')
}

async function emptyTrash() {
  if (!confirming.value) return
  const ids = confirmedImages.value.map((image) => image.id)
  if (selectedId.value && ids.includes(selectedId.value)) selectedId.value = null
  confirming.value = false
  try {
    const deleted = await deleteOutputs(ids, trashVersions, trashOwners)
    emit('notify', m.value.assets.confirm.deleted(deleted) + (deleted < ids.length ? `（略過已變更或已移除的 ${ids.length - deleted} 張）` : ''))
  } catch (error) { fail(error) }
}

/* ---------- 整批移到其他角色（例如自由創作的圖其實是某個角色） ---------- */
const movingBatch = ref<OutputBatch | null>(null)
const recent = usePersisted('assets-recent-characters', { keys: [] as string[] })
const characterList = useCharactersStore().state
/** 可以移入的角色：實際的角色，不含自由創作 */
const moveTargets = computed<PickItem[]>(() => {
  const counts = new Map<string, number>()
  for (const b of state.batches) counts.set(b.character, (counts.get(b.character) ?? 0) + b.images.length)
  if (live) {
    return rows.value
      .filter((r) => r.kind === 'character' && !r.data.desktopGeneral)
      .map((r) => ({ key: r.id, name: r.data.name, game: r.data.game ?? '', trigger: r.data.trigger ?? '', count: counts.get(r.data.name) ?? 0 }))
  }
  const known = characterList.characters.filter((c) => !c.id.startsWith('new-'))
  return [...new Set([...CHARACTERS, ...known.map((c) => c.name)])].map((name) => {
    const c = known.find((k) => k.name === name)
    return { key: name, name, game: c?.game ?? '', trigger: c?.trigger ?? '', count: counts.get(name) ?? 0 }
  })
})
const movingCurrent = computed(() => {
  const b = movingBatch.value
  if (!b) return ''
  return live ? owner(b.images[0]?.id ?? '') : b.character
})
async function confirmMoveOutputs(target: string) {
  const b = movingBatch.value
  if (!b) return
  const name = moveTargets.value.find((c) => c.key === target)?.name ?? target
  try {
    await moveOutputs(b.images.map((i) => i.id), target, name)
    recent.keys = [target, ...recent.keys.filter((k) => k !== target)].slice(0, 8)
    emit('notify', tt.value.move.done(b.images.length, name))
  } catch (error) {
    fail(error)
  }
}

/* ---------- 選取與右側面板 ---------- */
const selectedId = ref<string | null>(null)
const selected = computed(() => selectedId.value ? items.value.find(item => item.image.id === selectedId.value) ?? null : null)
const { scroller, grid, visible, space, reset, windowed } = useGridWindow(filtered,
  () => selectedId.value ? filtered.value.findIndex(item => item.image.id === selectedId.value) : -1)
watch(filters, reset)

const viewing = ref(false)
const viewerImages = computed(() => filtered.value.map(item => live ? item.image : { ...item.image, originalUrl: mockPicture(item.image.hue, item.image.art, item.image.width, item.image.height) }))
/** 第一下選取並打開右側資訊欄，再點同一張才放大檢視（和訓練素材一致） */
function select(image: OutputImage) {
  if (deleteMode.value) return toggleTrash(image)
  if (selectedId.value === image.id) viewing.value = true
  else selectedId.value = image.id
}

function step(delta: number) {
  const list = filtered.value
  const i = list.findIndex((item) => item.image.id === selectedId.value)
  if (i < 0 || !list.length) return
  selectedId.value = list[(i + delta + list.length) % list.length].image.id
}

function reuse(item: Item) {
  handoff.generate = outputDraft(item.image.id) ?? {
    source: item.image.file,
    model: item.batch.model,
    workflow: item.batch.workflow,
    loras: item.batch.loras.map((l) => ({ name: l.name, weight: l.weight, clip: l.weight })),
    sampler: item.batch.sampler.split(' / ')[0],
    scheduler: item.batch.sampler.split(' / ')[1] ?? 'simple',
    steps: item.batch.steps,
    cfg: item.batch.cfg,
    seed: item.image.seed,
    denoise: 1,
    width: item.image.width,
    height: item.image.height,
    positive: item.batch.prompt,
    negative: item.batch.negative,
  }
  travel(['generate'], m.value.assets.hub.outputs.title)
}

function addToTraining(image: OutputImage) {
  promote(image)
  emit('notify', m.value.assets.panel.promotedToast)
}

/** 到訓練素材看這張產出加入後的那一張：切到同一個角色並選中它，返回鈕會回到這裡 */
function viewInTraining(item: Item) {
  handoff.assetsCharacter = live ? owner(item.image.id) : item.batch.character
  handoff.assetsFocus = live ? (row(item.image.id)?.data.promoted ?? null) : `asset-p-${item.image.id}`
  travel(['assets', 'training'], m.value.assets.hub.outputs.title)
}

/* ---------- 挑片 ---------- */
// 固定進入時的範圍，挑片中改標記或收藏不會讓目前的圖從清單消失。
const cullIds = shallowRef<Set<string>>()

function startCull(list = filtered.value.map(item => item.image)) {
  if (!list.length) return
  deleteMode.value = false
  cullIds.value = new Set(list.map(image => image.id))
  selectedId.value = null
  emit('cull', true)
}

/** 直接開啟挑片網址時，沿用作品牆的完整清單。 */
const cullItems = computed(() => {
  const wanted = cullIds.value
  return wanted ? items.value.filter(item => wanted.has(item.image.id)) : filtered.value
})

function showMark(id: string) {
  if (props.cull) emit('cull', false)
  if (!filtered.value.some(item => item.image.id === id)) clearFilters()
  deleteMode.value = false
  selectedId.value = id
}

watch(() => props.cull, open => {
  if (!open) cullIds.value = undefined
})

/* ---------- 鍵盤與 Esc ---------- */
function onKeydown(e: KeyboardEvent) {
  if (viewing.value || props.cull || confirming.value || !selected.value) return
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return
  e.preventDefault()
  step(e.key === 'ArrowRight' ? 1 : -1)
}

/** 逐層收起；有東西被收起就回傳 true（外層按 Esc 時先呼叫） */
function dismiss() {
  if (viewing.value) viewing.value = false
  else if (deleteMode.value) toggleDeleteMode()
  else if (selectedId.value) selectedId.value = null
  else return false
  return true
}

defineExpose({ dismiss })

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="ao">
    <div class="ao__main" data-popover-bounds :inert="cull" :class="{ 'is-covered': cull }">
      <div class="ao__bar">
        <div class="ao__row">
          <label class="rsearch">
            <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14" />
            </svg>
            <input v-model="filters.q" type="search" :placeholder="m.assets.searchOutputs" :aria-label="m.assets.searchOutputs" spellcheck="false" />
            <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
              </svg>
            </button>
          </label>
          <p class="ao__count">{{ m.assets.count(filtered.length, items.length) }}</p>
          <button type="button" class="btn ao__delete-mode" :aria-pressed="deleteMode" @click="toggleDeleteMode">
            <span>{{ deleteMode ? m.assets.exitDeleteMode : m.assets.deleteMode }}</span>
          </button>
          <button class="btn btn--solid ao__cull" type="button" :disabled="!filtered.length" @click="startCull()">
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 7.5 5.5 11 12 3.5" /></svg>
              {{ m.assets.startCull }}
              <b>{{ filtered.length }}</b>
            </span>
          </button>
        </div>

        <div class="ao__row ao__row--facets">
          <button
            v-for="s in OUTPUT_STATES"
            :key="s"
            class="tchip"
            type="button"
            :class="[`is-${s}`, { 'is-on': filters.state.includes(s), 'is-zero': !stateCounts.get(s) }]"
            :aria-pressed="filters.state.includes(s)"
            @click="toggleIn(filters.state, s)"
          >
            <span><i />{{ m.assets.states[s] }}<em>{{ stateCounts.get(s) ?? 0 }}</em></span>
          </button>
          <button class="tchip" type="button" :class="{ 'is-on': filters.fav }" :aria-pressed="filters.fav" @click="filters.fav = !filters.fav">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" :fill="filters.fav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
              {{ m.assets.favOnly }}
            </span>
          </button>
          <i class="ao__sep" />
          <FilterMenu v-for="key in MENUS" :key="key" v-model="filters[key]" anchored :label="m.assets.filters[key]" :options="menuOptions[key]" />
          <!-- 待刪除：先累積，確定後一次清空。排在篩選列右側，不蓋在圖上 -->
          <div v-if="trash.length" class="abar abar--inline is-danger">
            <b>{{ m.assets.trashBar(trash.length) }}</b>
            <button class="btn" type="button" :disabled="!!marks.pending.size" @click="restoreAll"><span>{{ m.assets.restoreAll }}</span></button>
            <button class="btn btn--danger-solid" type="button" :disabled="!!marks.pending.size" @click="confirmTrash"><span>{{ m.assets.emptyTrash }}</span></button>
          </div>
        </div>

        <div v-if="hasFilters" class="ao__row ao__row--active">
          <button v-for="chip in activeChips" :key="chip.key + chip.value" class="chip chip--on" type="button" @click="toggleIn(filters[chip.key], chip.value)">
            <small>{{ m.assets.filters[chip.key] }}</small>{{ chip.value }}
            <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
          <button class="ao__clear" type="button" @click="clearFilters">{{ m.assets.clear }}</button>
        </div>
      </div>

      <div ref="scroller" class="ao__scroll">
        <div ref="grid" class="ao__tiles output-wall" :style="space" :data-delete-mode="deleteMode || undefined">
          <div
            v-for="{ image } in visible"
            :key="image.id"
            class="otile"
            :data-mark="marks.pending.has(image.id) ? 'saving' : marks.failed.has(image.id) ? 'failed' : undefined"
            :class="[`is-${image.state}`, { 'is-selected': image.id === selectedId, 'is-fav': image.favorite }]"
          >
            <button class="otile__open" type="button" :aria-label="image.file" :aria-pressed="deleteMode ? image.state === 'trash' : image.id === selectedId" @click="select(image)">
              <AssetThumbnail :image="image" :preload="windowed && !cull" :data-asset-id="image.id" />
            </button>
            <span v-if="image.state !== 'new'" class="otile__state">{{ m.assets.states[image.state] }}</span>
            <span v-if="image.promoted" class="otile__promoted" :title="m.assets.panel.promoted">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" /></svg>
            </span>
            <div v-if="!deleteMode" class="otile__quick">
              <button
                class="is-keep"
                type="button"
                :aria-pressed="image.state === 'keep'"
                :aria-label="m.assets.states.keep"
                :title="m.assets.states.keep"
                @click="setState(image, image.state === 'keep' ? 'new' : 'keep')"
              >
                <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 7.5 5.5 11 12 3.5" /></svg>
              </button>
              <button
                class="is-trash"
                type="button"
                :aria-pressed="image.state === 'trash'"
                :aria-label="m.assets.states.trash"
                :title="m.assets.states.trash"
                @click="setState(image, image.state === 'trash' ? 'new' : 'trash')"
              >
                <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3l8 8M11 3l-8 8" /></svg>
              </button>
              <button
                class="is-star"
                type="button"
                :aria-pressed="image.favorite"
                :aria-label="image.favorite ? m.assets.removeFav : m.assets.addFav"
                :title="image.favorite ? m.assets.removeFav : m.assets.addFav"
                @click="toggleFavorite(image)"
              >
                <svg viewBox="0 0 14 14" width="13" height="13" :fill="image.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                  <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <!-- 一張產出都沒有：引導去生成；有產出但都被篩掉：清除搜尋與篩選 -->
        <EmptyState v-if="!items.length" :title="et.outputs.title" :hint="et.outputs.hint">
          <button class="btn btn--solid" type="button" @click="travel(['generate'], m.assets.hub.outputs.title)"><span>{{ et.goGenerate }}</span></button>
        </EmptyState>
        <EmptyState v-else-if="!filtered.length" :title="m.assets.empty" :hint="m.assets.emptyHint">
          <button class="btn" type="button" @click="clearFilters"><span>{{ et.clearFilters }}</span></button>
        </EmptyState>
      </div>

    </div>

    <!-- 右側：選中的圖與生成參數 -->
    <AssetDetailsPanel v-if="selected" section="outputs" :default-width="372">
      <header>
        <h3 :title="selected.image.file">{{ selected.image.file }}</h3>
        <button type="button" :aria-label="m.assets.panel.close" :title="m.assets.panel.close" @click="selectedId = null">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </header>
      <div class="ao__panelbody">
        <button type="button" :aria-label="m.refs.actions.zoom" :title="m.refs.actions.zoom" @click="viewing = true" class="ao__shot" :class="`is-${selected.image.state}`" :style="{ '--ar': selected.image.width / selected.image.height }">
          <AssetPreview :image="selected.image" :covered="viewing" />
        </button>

        <div class="ao__states" role="radiogroup">
          <button
            v-for="s in OUTPUT_STATES"
            :key="s"
            class="tchip"
            type="button"
            role="radio"
            :class="[`is-${s}`, { 'is-on': selected.image.state === s }]"
            :aria-checked="selected.image.state === s"
            @click="setState(selected.image, s)"
          >
            <span><i />{{ m.assets.states[s] }}</span>
          </button>
          <button
            class="tchip"
            type="button"
            :class="{ 'is-on': selected.image.favorite }"
            :aria-pressed="selected.image.favorite"
            :aria-label="selected.image.favorite ? m.assets.removeFav : m.assets.addFav"
            :title="selected.image.favorite ? m.assets.removeFav : m.assets.addFav"
            @click="toggleFavorite(selected.image)"
          >
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" :fill="selected.image.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
            </span>
          </button>
        </div>

        <div class="ao__panelbtns">
          <!-- 已加入之後，這顆按鈕變成前往訓練素材的入口 -->
          <button v-if="selected.image.promoted" class="btn ao__promoted" type="button" :title="m.assets.panel.promoted" @click="viewInTraining(selected)">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 7.500 5.500 11 12 3.500" /></svg>
              {{ nav.viewInTraining }}
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.500" /></svg>
            </span>
          </button>
          <button v-else class="btn btn--solid" type="button" @click="addToTraining(selected.image)">
            <span>{{ m.assets.panel.promote }}</span>
          </button>
          <button class="btn" type="button" @click="reuse(selected)">
            <span>
              {{ m.assets.panel.reuse }}
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
            </span>
          </button>
        </div>

        <dl class="ao__facts">
          <div class="is-wide"><dt>{{ m.assets.filters.character }}</dt><dd>{{ selected.batch.character }}</dd></div>
          <div class="is-wide"><dt>{{ m.assets.filters.model }}</dt><dd>{{ selected.batch.model }}</dd></div>
          <div class="is-wide"><dt>{{ m.assets.filters.workflow }}</dt><dd>{{ selected.batch.workflow }}</dd></div>
          <div><dt>Sampler</dt><dd>{{ selected.batch.sampler }}</dd></div>
          <div><dt>Steps · CFG</dt><dd>{{ selected.batch.steps }} · {{ selected.batch.cfg }}</dd></div>
          <div><dt>Size</dt><dd>{{ selected.image.width }} × {{ selected.image.height }}</dd></div>
          <div><dt>Seed</dt><dd>{{ selected.image.seed }}</dd></div>
        </dl>

        <div class="ao__batchmeta">{{ timestamp(selected.batch.createdAt) }} · {{ m.assets.batch.images(selected.batch.images.length) }}</div>
        <div class="ao__batchbtns">
          <button class="btn" type="button" @click="startCull(selected.batch.images)"><span>{{ m.assets.batch.cull }}</span></button>
          <button class="btn" type="button" :disabled="!!marks.pending.size || !selected.batch.images.some(image => image.state === 'new')" @click="dropRest(selected.batch)"><span>{{ m.assets.batch.dropRest }}</span></button>
          <button class="btn" type="button" @click="movingBatch = selected.batch"><span>{{ tt.move.outputsOpen }}</span></button>
        </div>
        <p v-if="selected.batch.loras.length" class="ao__loras">
          <span v-for="lora in selected.batch.loras" :key="lora.name" class="chip">{{ lora.name }} <em>{{ lora.weight }}</em></span>
        </p>

        <section class="ao__prompt">
          <h4>{{ m.assets.panel.prompt }}</h4>
          <p>{{ selected.batch.prompt }}</p>
        </section>
        <section class="ao__prompt">
          <h4>{{ m.assets.panel.negative }}</h4>
          <p>{{ selected.batch.negative }}</p>
        </section>
      </div>
    </AssetDetailsPanel>

    <OutputViewer v-if="viewing && selectedId" :images="viewerImages" :id="selectedId" @select="selectedId = $event" @close="viewing = false" />

    <MarkStatus v-if="!cull" @show="showMark" />
    <CullMode v-if="cull" :items="cullItems" @close="emit('cull', false)" @show="showMark" />

    <AssetMoveDialog
      v-if="movingBatch"
      outputs
      :assets="movingBatch.images.map((i) => ({ id: i.id, hue: i.hue, art: i.art, thumbnailUrl: i.thumbnailUrl, source: 'own' as const }))"
      :skipped="0"
      :items="moveTargets"
      :current="movingCurrent"
      :recent="recent.keys"
      @close="movingBatch = null"
      :move="confirmMoveOutputs"
    />

    <AssetConfirm v-if="confirming" :items="confirmedImages.map((image) => ({ id: image.id, hue: image.hue, art: image.art, favorite: image.favorite }))" @cancel="confirming = false" @confirm="emptyTrash" />
  </div>
</template>

<style>
.ao {
  position: relative;
  display: flex;
  height: 100%;
  min-height: 0;
}

.otile[data-mark]::after, .cm__strip button[data-mark]::before {
  position: absolute;
  content: '…';
  top: 2px;
  left: 2px;
  line-height: 18px;
  padding: 0 6px;
  background: var(--card);
  color: var(--text);
  font-weight: bold;
  pointer-events: none;
}
.otile[data-mark="failed"]::after, .cm__strip button[data-mark="failed"]::before {
  content: '!';
  background: var(--bad);
  color: white;
}
/* 挑片蓋住作品牆時，保留捲動容器，暫停整棵子樹的排版與繪製。 */
.ao__main.is-covered { content-visibility: hidden; transition-property: none; }
.ao__main {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* ---------- 搜尋與篩選（訓練素材共用同一組樣式） ---------- */
.ao__bar {
  position: relative;
  z-index: 3;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px 20px 12px var(--gutter);
  border-bottom: 1px solid var(--line-strong);
  background: var(--card);
}

.ao__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.ao__row--facets {
  gap: 6px;
}

.ao__row--active {
  gap: 5px;
}

.ao__count {
  margin-left: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-2);
}

/* 已加入訓練素材：主色外框，和還沒加入時的實心鈕區分 */
.ao__promoted {
  border-color: var(--accent);
  color: var(--accent);
}

.ao__delete-mode[aria-pressed="true"] { background: var(--bad); border-color: var(--bad); color: white }
.output-wall[data-delete-mode] .otile.is-trash { outline: 2px solid var(--bad); outline-offset: -2px }
.ao__cull {
  height: 40px;
  font-size: 14px;
}

.ao__cull b {
  min-width: 22px;
  padding: 0 6px;
  border: 1px solid currentColor;
  font-family: var(--font-display);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}

.ao__sep {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.ao__clear {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.ao__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

/* 狀態的顏色：保留綠、待刪除紅 */
.tchip.is-keep i {
  background: var(--ok);
}

.tchip.is-trash i {
  background: var(--bad);
}

/* ---------- 批次 ---------- */
.ao__scroll {
  overflow-anchor: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 18px 12px 96px var(--gutter);
}

.otile__open img { display: block; width: 100%; height: 100%; object-fit: cover; }
.output-wall .is-trash img { filter: grayscale(.9) brightness(.5); }

.ao__batchmeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 9px;
  font-size: 12.5px;
  color: var(--text-2);
}

.ao__batchmeta i {
  width: 1px;
  height: 10px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.ao__batchbtns {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.ao__tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr));
  align-content: start;
  gap: 0;
}

/* ---------- 底部浮動列（待刪除、批次操作共用） ---------- */
.abar {
  position: absolute;
  left: 50%;
  bottom: 22px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 10px;
  /* 置中定位時寬度預設只會撐到容器的一半，按鈕一多就被擠成兩行 */
  width: max-content;
  max-width: calc(100% - 40px);
  padding: 10px 16px 10px 22px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  translate: -50% 0;
}

.abar.is-danger {
  border-color: var(--bad);
}

/* 排在篩選列裡的版本（我的產出的待刪除）：不浮在圖上，靠右、和篩選鈕同高 */
.abar.abar--inline {
  position: static;
  width: auto;
  max-width: none;
  margin-left: auto;
  padding: 0;
  border: 0;
  gap: 6px;
  background: none;
  box-shadow: none;
  translate: none;
}

.abar--inline > b {
  margin-right: 4px;
  font-size: 13px;
}

.abar--inline .btn {
  height: 30px;
  font-size: 12.5px;
}

.abar > b {
  margin-right: 8px;
  font-size: 14.5px;
  white-space: nowrap;
}

.abar.is-danger > b {
  color: var(--bad);
}

.abar > em {
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

.abar > i {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.abar-enter-active,
.abar-leave-active {
  transition:
    opacity 0.25s,
    translate 0.3s var(--ease-out);
}

.abar-enter-from,
.abar-leave-to {
  opacity: 0;
  translate: -50% 16px;
}

/* ---------- 右側面板 ---------- */
.ao__panel {
  position: relative;
  flex: none;
  display: flex;
  flex-direction: column;
  width: 372px;
  min-height: 0;
  border-left: 1px solid var(--line-strong);
  background: var(--card);
  animation: ao-panel 0.3s var(--ease-out);
}

@keyframes ao-panel {
  from {
    opacity: 0;
    translate: 20px 0;
  }
}

.ao__panel > header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 10px 12px 20px;
  border-bottom: 1px solid var(--line);
}

.ao__panel > header h3 {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 15px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ao__panel > header button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.ao__panel > header button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.ao__panelbody {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 20px 28px;
  overflow-y: auto;
}

.ao__panelbody > * {
  flex: none;
}

.ao__shot {
  position: relative;
  align-self: center;
  width: min(100%, calc(36vh * var(--ar)));
  aspect-ratio: var(--ar);
  overflow: hidden;
  outline: 0 solid transparent;
  box-shadow: var(--lift);
}

.ao__shot:enabled { cursor: zoom-in }

.ao__shot i {
  position: absolute;
  inset: 0;
  transition: filter 0.2s;
}

.ao__shot.is-keep {
  outline: 3px solid var(--ok);
}

.ao__shot.is-trash {
  outline: 3px solid var(--bad);
}

.ao__shot.is-trash i {
  filter: grayscale(0.9) brightness(0.55);
}

.ao__states {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.ao__panelbtns {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  padding-left: 4px;
}

.ao__facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin: 0;
  padding: 1px;
}

.ao__facts > div {
  min-width: 0;
  padding: 7px 11px 8px;
  background: var(--card-hover);
  box-shadow: 0 0 0 1px var(--line);
}

.ao__facts > div.is-wide {
  grid-column: 1 / -1;
}

.ao__facts dt {
  font-size: 11px;
  color: var(--text-3);
}

.ao__facts dd {
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ao__loras {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.ao__prompt h4 {
  margin: 0 0 5px;
  font-size: 12.5px;
  font-weight: 700;
}

.ao__prompt p {
  padding: 9px 12px;
  border-left: 2px solid var(--line-strong);
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-2);
  background: var(--card-hover);
  overflow-wrap: anywhere;
  user-select: text;
}

@media (max-width: 900px) {
  /* 窄畫面：面板蓋在圖片上 */
  .ao__panel {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 6;
    max-width: 100%;
    box-shadow: var(--lift);
  }
}
</style>
