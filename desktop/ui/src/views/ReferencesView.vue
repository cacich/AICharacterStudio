<script setup lang="ts">
import { travel } from '../composables/subRoute'
import { useToast } from '../composables/useToast'
import { artworkDraft } from '../data/referenceRemix'
import { escapeOwnedByOverlay } from '../composables/escape'
import {live} from '../data/workstation'
import {reload,desk,externalUrl} from '../data/production'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import FilterMenu from '../shared/components/FilterMenu.vue'
import AddArtwork from '../components/refs/AddArtwork.vue'
import { refreshCatalog } from '../data/catalog'
import RefDetail from '../components/refs/RefDetail.vue'
import ImageZoomStage from '../shared/components/ImageZoomStage.vue'
import RefWall, { type WallGroup } from '../components/refs/RefWall.vue'
import WorkflowMenu from '../components/refs/WorkflowMenu.vue'
import { artwork, ratioKind } from '../components/refs/art'
import { usePersisted } from '../composables/usePersisted'
import { handoff } from '../data/handoff'
import { useRefsStore, type RefArt, type RefWorkflow } from '../data/refsStore'
import { TECHNIQUES, type Technique } from '../data/refGraph'
import { messages } from '../i18n'

const m = messages
const { state, workflowOf, toggleFavorite, renameWorkflow, saveWorkflow } = useRefsStore()

/* ---------- 版面偏好 ---------- */
const DEFAULT_WIDTH = 480
const MIN_WIDTH = 320
/** 詳情欄開著時，作品牆至少留這麼寬（中等縮圖約三欄） */
const WALL_MIN = 620
const GROUPS = ['none', 'folder', 'workflow'] as const
const DENSITIES = { s: 132, m: 190, l: 270 } as const
type Density = keyof typeof DENSITIES
const DENSITY_KEYS: Density[] = ['s', 'm', 'l']

const ui = usePersisted('refs-layout', {
  panelWidth: DEFAULT_WIDTH,
  group: 'none' as (typeof GROUPS)[number],
  density: 'm' as Density,
})

/* ---------- 篩選 ---------- */
const FACETS = ['technique', 'workflow', 'model', 'lora', 'sampler', 'ratio', 'meta'] as const
type Facet = (typeof FACETS)[number]
const MENUS = ['model', 'lora', 'sampler', 'ratio', 'meta'] as const

const filters = reactive({
  q: '',
  /** 目前所在的資料夾路徑 */
  scope: [] as string[],
  fav: false,
  /** 「查看相同設定」用的生成設定指紋 */
  setting: null as string | null,
  technique: [] as Technique[],
  workflow: [] as string[],
  model: [] as string[],
  lora: [] as string[],
  sampler: [] as string[],
  ratio: [] as string[],
  meta: [] as string[],
})

/** 每個篩選面向從作品取出的值 */
const pick: Record<Facet, (art: RefArt) => string[]> = {
  technique: (a) => (a.meta ? (workflowOf(a.meta.workflow)?.techniques ?? []) : []),
  workflow: (a) => (a.meta ? [a.meta.workflow] : []),
  model: (a) => a.meta?.models ?? (a.meta ? [a.meta.model] : []),
  lora: (a) => a.meta?.loras.map((l) => l.name) ?? [],
  sampler: (a) => (a.meta ? [a.meta.sampler] : []),
  ratio: (a) => [ratioKind(a)],
  meta: (a) => [a.meta ? 'with' : 'without'],
}

function wfLabel(wf?: RefWorkflow) {
  if (!wf) return ''
  return wf.name ?? wf.techniques.map((t) => m.value.refs.techniques[t]).join(' + ')
}

const inScope = (art: RefArt, scope: string[]) => scope.every((name, i) => art.folder[i] === name)

/** 搜尋：空白分隔的每個詞都要出現在檔名、資料夾、提示詞、模型、LoRA 或工作流名稱裡 */
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

function haystack(art: RefArt) {
  const x = art.meta
  return [art.file, ...art.folder, x?.positive, x?.negative, x?.model, x?.sampler, x?.scheduler, ...(x?.loras.map((l) => l.name) ?? []), x && wfLabel(workflowOf(x.workflow))]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
}

const remoteHits=ref<Set<string>|null>(null)
let querySeq=0
watch(()=>[filters.q,state.arts],([term],_,cleanup)=>{const seq=++querySeq;remoteHits.value=null
 if(!live||state.arts.length<1000||!String(term).trim())return
 const timer=window.setTimeout(async()=>{
   try {
     const ids=await desk('searchReferences',{q:String(term)})
     if(seq===querySeq) remoteHits.value=new Set(ids)
   } catch(error) { if(seq===querySeq) notify(String(error)) }
 },180)
 cleanup(()=>clearTimeout(timer))
},{immediate:true})
const searchable = computed(() => new Map(state.arts.map((art) => [art.id, haystack(art)])))

/** 作品是否通過篩選；skip 可略過其中一個面向（統計該面向各選項的數量時使用） */
function passes(art: RefArt, skip?: Facet | 'scope') {
  if (skip !== 'scope' && !inScope(art, filters.scope)) return false
  if (filters.fav && !art.favorite) return false
  if (filters.setting && art.meta?.setting !== filters.setting) return false
  if (tokens.value.length) {
    const text = searchable.value.get(art.id) ?? ''
    if (remoteHits.value ? !remoteHits.value.has(art.id) : !tokens.value.every((t) => text.includes(t))) return false
  }
  return FACETS.every((key) => {
    const chosen: string[] = filters[key]
    return key === skip || !chosen.length || pick[key](art).some((v) => chosen.includes(v))
  })
}

const filtered = computed(() => state.arts.filter((art) => passes(art)))

/** 某個面向各選項的數量：套用「其他」條件後再統計 */
function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const art of state.arts) {
    if (!passes(art, key)) continue
    for (const v of pick[key](art)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  return tally
}

const techniqueCounts = computed(() => facet('technique'))

const workflowOptions = computed(() => {
  const tally = facet('workflow')
  return state.workflows
    .map((workflow) => ({ workflow, label: wfLabel(workflow), count: tally.get(workflow.id) ?? 0 }))
    .sort((a, b) => b.count - a.count)
})

const menuOptions = computed(() => {
  const out = {} as Record<(typeof MENUS)[number], { value: string; count: number; label?: string }[]>
  for (const key of MENUS) {
    const tally = facet(key)
    const all = new Set(state.arts.flatMap((art) => pick[key](art)))
    out[key] = [...all]
      .map((value) => ({
        value,
        count: tally.get(value) ?? 0,
        label: key === 'ratio' ? m.value.refs.ratios[value as 'portrait'] : key === 'meta' ? m.value.refs.metaStates[value as 'with'] : undefined,
      }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  }
  return out
})

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

/** 目前套用中的條件（技法已經直接顯示在按鈕上，不重複列） */
const activeChips = computed(() => {
  const chips: { key: string; label: string; value: string; remove: () => void }[] = []
  for (const id of filters.workflow) {
    chips.push({ key: `wf${id}`, label: m.value.refs.filters.workflow, value: wfLabel(workflowOf(id)), remove: () => toggleIn(filters.workflow, id) })
  }
  if (filters.setting) {
    chips.push({ key: 'setting', label: m.value.refs.filters.setting, value: settingLabel(filters.setting), remove: () => (filters.setting = null) })
  }
  for (const key of MENUS) {
    for (const value of filters[key]) {
      const label = menuOptions.value[key].find((o) => o.value === value)?.label ?? value
      chips.push({ key: key + value, label: m.value.refs.filters[key], value: label, remove: () => toggleIn(filters[key], value) })
    }
  }
  return chips
})

const hasFilters = computed(() => filters.fav || !!filters.setting || !!filters.q || FACETS.some((key) => filters[key].length > 0))

function clearFilters() {
  filters.q = ''
  filters.fav = false
  filters.setting = null
  for (const key of FACETS) filters[key].length = 0
}

/** 生成設定的簡短說明：模型＋採樣 */
function settingLabel(key: string) {
  const sample = state.arts.find((a) => a.meta?.setting === key)?.meta
  return sample ? `${sample.model} · ${sample.sampler} · ${sample.steps}` : key
}

/* ---------- 資料夾 ---------- */
/** 目前資料夾底下的子資料夾與張數（套用資料夾以外的條件） */
const childFolders = computed(() => {
  const depth = filters.scope.length
  const tally = new Map<string, number>()
  const known = new Set<string>()
  for (const art of state.arts) {
    if (!inScope(art, filters.scope) || art.folder.length <= depth) continue
    const name = art.folder[depth]
    known.add(name)
    if (passes(art, 'scope')) tally.set(name, (tally.get(name) ?? 0) + 1)
  }
  return [...known].map((name) => ({ name, count: tally.get(name) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
})

function setScope(path: string[]) {
  filters.scope = [...path]
}

/* ---------- 分組 ---------- */
const groups = computed<WallGroup[]>(() => {
  const arts = filtered.value
  if (!arts.length) return []
  if (ui.group === 'none') return [{ key: 'all', title: '', arts }]

  const buckets = new Map<string, RefArt[]>()
  const add = (key: string, art: RefArt) => {
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(art)
  }

  if (ui.group === 'folder') {
    // 依目前所在資料夾的下一層分組
    const depth = filters.scope.length
    for (const art of arts) add(art.folder[depth] ?? '', art)
    return [...buckets]
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
      .map(([name, list]) => ({ key: name, title: name || m.value.refs.here, link: !!name, arts: list }))
  }

  for (const art of arts) add(art.meta?.workflow ?? '', art)
  return [...buckets]
    .sort(([a, x], [b, y]) => (a === '' ? 1 : b === '' ? -1 : y.length - x.length))
    .map(([id, list]) => {
      const wf = workflowOf(id)
      return {
        key: id,
        title: wf ? wfLabel(wf) : m.value.refs.noMeta,
        note: wf ? `#${wf.id} · ${wf.techniques.map((t) => m.value.refs.techniques[t]).join(' · ')} · ${m.value.refs.nodes(wf.nodeCount)}` : undefined,
        link: !!wf,
        arts: list,
      }
    })
})

/** 圖片牆實際的顯示順序（分組後） */
const ordered = computed(() => groups.value.flatMap((g) => g.arts))

function openGroup(key: string) {
  if (ui.group === 'folder') setScope([...filters.scope, key])
  else if (ui.group === 'workflow') filters.workflow = [key]
}

/* ---------- 選取與詳情面板 ---------- */
const selectedId = ref<string | null>(null)
const detail = ref<InstanceType<typeof RefDetail>>()
const full = ref(false)
const zoomed = ref(false)
const adding = ref(false)
async function artworkSaved(id: string) {
  adding.value = false
  await refreshCatalog()
  clearFilters()
  selectedId.value = id
}

const selected = computed(() => state.arts.find((a) => a.id === selectedId.value) ?? null)
watch(selected, art=>{ if (!art && selectedId.value) closePanel() })
const selectedIndex = computed(() => ordered.value.findIndex((a) => a.id === selectedId.value))
const selectedWorkflow = computed(() => (selected.value?.meta ? workflowOf(selected.value.meta.workflow) : undefined))
const sameWorkflow = computed(() => state.arts.filter((a) => a.meta && a.meta.workflow === selected.value?.meta?.workflow).length)
const sameSetting = computed(() => {
  const art = selected.value
  if (!art?.meta?.setting) return 0
  return state.arts.filter(other => other.id !== art.id && other.meta?.setting === art.meta?.setting).length
})

function select(art: RefArt) {
  selectedId.value = selectedId.value === art.id && !full.value ? null : art.id
}

function step(delta: number) {
  const list = ordered.value
  if (!list.length) return
  const i = selectedIndex.value
  selectedId.value = list[i < 0 ? 0 : (i + delta + list.length) % list.length].id
}

function closePanel() {
  selectedId.value = null
  full.value = false
  zoomed.value = false
}

/** 從面板套用條件時，先清掉其他條件，確保看得到結果 */
function showOnly(apply: () => void) {
  clearFilters()
  filters.scope = []
  apply()
  full.value = false
}

function onPanelFilter(key: 'model' | 'lora' | 'sampler', value: string) {
  if (!filters[key].includes(value)) filters[key].push(value)
  full.value = false
}

// 從工作流管理跳過來：只看那個工作流結構的作品
watch(
  () => handoff.referencesWorkflow,
  (fingerprint) => {
    if (!fingerprint) return
    clearFilters()
    filters.scope = []
    filters.workflow = [fingerprint]
    handoff.referencesWorkflow = null
  },
  { immediate: true },
)

// 從 LoRA 一覽跳過來：只看用到那個 LoRA 的作品
watch(
  () => handoff.referencesLora,
  (name) => {
    if (!name) return
    clearFilters()
    filters.scope = []
    filters.lora = [name]
    handoff.referencesLora = null
  },
  { immediate: true },
)

// 從任務監控的下載列跳過來：清掉條件，直接開那張參考圖的詳情
watch(
  () => handoff.referencesArt,
  (id) => {
    if (!id) return
    handoff.referencesArt = null
    if (!state.arts.some((art) => art.id === id)) return
    clearFilters()
    filters.scope = []
    full.value = false
    selectedId.value = id
  },
  { immediate: true },
)

/** 帶入圖片生成：把這張圖的參數交給圖片生成頁，然後跳過去 */
function sendToGenerate(art: RefArt) {
  const x = art.meta
  if (!x) return
  handoff.generate = artworkDraft(art, wfLabel(workflowOf(x.workflow)))
  travel(['generate'], m.value.features.references.title)
}

function onSearchTag(tag: string) {
  filters.q = tag
  full.value = false
}

/* ---------- 回饋訊息 ---------- */
const { toast, notify } = useToast()

async function copyPrompt(art: RefArt) {
  try {
    await navigator.clipboard.writeText(art.meta?.positive ?? '')
  } catch {
    /* 原型：剪貼簿不可用時仍顯示回饋 */
  }
  notify(m.value.refs.copied)
}

/* ---------- 來源資料夾選單 ---------- */
const sourceOpen = ref(false)
const sourceRoot = ref<HTMLElement>()

function onOutside(e: PointerEvent) {
  if (sourceOpen.value && !sourceRoot.value?.contains(e.target as Node)) sourceOpen.value = false
}

async function sourceAction(text: string) {
  if(live){if(text===m.value.refs.openFolder){const response=await fetch('/api/artworks/open-folder',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw Error(await response.text())}else reload()}
  sourceOpen.value = false
  notify(text)
}

/* ---------- 面板寬度 ---------- */
const root = ref<HTMLElement>()
const rootWidth = ref(0)
const resizing = ref(false)

// 視窗窄的時候詳情欄讓出寬度，作品牆才不會只剩兩欄；使用者拖出來的寬度在寬視窗照舊
const panelWidth = computed(() => {
  const room = rootWidth.value ? Math.max(MIN_WIDTH, rootWidth.value - WALL_MIN) : ui.panelWidth
  return Math.max(MIN_WIDTH, Math.min(ui.panelWidth, rootWidth.value * 0.7 || ui.panelWidth, room))
})
const sideWidth = computed(() => (!selected.value ? '0px' : full.value ? '100%' : `${panelWidth.value}px`))

function onGripDown(e: PointerEvent) {
  if (e.button !== 0) return
  resizing.value = true
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onGripMove(e: PointerEvent) {
  if (!resizing.value || !root.value) return
  const rect = root.value.getBoundingClientRect()
  ui.panelWidth = Math.round(Math.max(MIN_WIDTH, Math.min(rect.right - e.clientX, rect.width * 0.7)))
}

function onGripKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  ui.panelWidth = panelWidth.value + (e.key === 'ArrowLeft' ? 24 : -24)
}

/* ---------- 鍵盤：← → 換圖，Esc 逐層關閉 ---------- */
function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  // 設定面板開著時交給它處理
  if (adding.value) {
    if (e.key === 'Escape') e.stopImmediatePropagation()
    return
  }
  if (document.querySelector('.shell.is-muted')) return
  const target = e.target as HTMLElement | null
  if (e.key === 'Escape') {
    // 下拉選單、表單自己會處理 Esc
    if (sourceOpen.value) sourceOpen.value = false
    else if (target?.closest?.('.fmenu.is-open')) return
    else if (zoomed.value) zoomed.value = false
    else if (detail.value?.dismiss()) void 0
    else if (full.value) full.value = false
    else if (selected.value) closePanel()
    else if (filters.q && target?.matches?.('.rsearch input')) filters.q = ''
    else return
    e.stopImmediatePropagation()
    return
  }
  if (!selected.value || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (target?.closest?.('input, textarea, [role="separator"], [contenteditable]')) return
  e.preventDefault()
  step(e.key === 'ArrowRight' ? 1 : -1)
}

let ro: ResizeObserver | undefined

onMounted(() => {
  ro = new ResizeObserver(() => (rootWidth.value = root.value?.clientWidth ?? 0))
  ro.observe(root.value!)
  // 用捕獲階段搶在 App 的 Esc（回功能大廳）之前
  window.addEventListener('keydown', onKeydown, true)
  document.addEventListener('pointerdown', onOutside)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('keydown', onKeydown, true)
  document.removeEventListener('pointerdown', onOutside)
})
</script>

<template>
  <!-- 頂列右側：來源資料夾 -->
  <AddArtwork v-if="adding" :folder="filters.scope" @saved="artworkSaved" @close="adding = false" />
  <Teleport defer to="#sub-bar-tools">
    <button v-if="live" class="btn btn--solid" type="button" @click="sourceOpen = false; adding = true"><span>＋ {{ m.refs.addArtwork }}</span></button>
    <div ref="sourceRoot" class="rsource">
      <button class="btn" type="button" aria-haspopup="menu" :aria-expanded="sourceOpen" @click="sourceOpen = !sourceOpen">
        <span>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
            <path d="M1.5 4h5l1.5 2h6.5v7h-13z" />
          </svg>
          {{ m.refs.source }}
        </span>
      </button>
      <div v-if="sourceOpen" class="rsource__pop" role="menu">
        <p class="rsource__path">…\external_artworks</p>
        <p class="rsource__note">{{ m.refs.count(state.arts.length, state.arts.length) }}<template v-if="!live"> · {{ m.jobs.mockNote }}</template></p>
        <button type="button" role="menuitem" @click="sourceAction(m.refs.openFolder)">{{ m.refs.openFolder }}</button>
        <button type="button" role="menuitem" @click="sourceAction(m.refs.refreshed)">{{ m.refs.refresh }}</button>
      </div>
    </div>
  </Teleport>

  <div ref="root" class="refs" :class="{ 'is-resizing': resizing, 'is-full': full && selected }">
    <div class="refs__main" data-popover-bounds :inert="(full && !!selected) || undefined">
      <!-- 固定在上方的搜尋與篩選 -->
      <div class="refs__bar reveal" style="--i: 2">
        <div class="refs__row">
          <label class="rsearch">
            <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14" />
            </svg>
            <input v-model="filters.q" type="search" :placeholder="m.refs.search" :aria-label="m.refs.search" spellcheck="false" />
            <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
              </svg>
            </button>
          </label>

          <button class="tchip rfav" type="button" :class="{ 'is-on': filters.fav }" :aria-pressed="filters.fav" @click="filters.fav = !filters.fav">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" :fill="filters.fav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
              {{ m.refs.favOnly }}
            </span>
          </button>

          <p class="refs__count">{{ m.refs.count(filtered.length, state.arts.length) }}</p>

          <div class="rseg" role="group" :aria-label="m.refs.groupBy">
            <em>{{ m.refs.groupBy }}</em>
            <button v-for="key in GROUPS" :key="key" type="button" :class="{ 'is-on': ui.group === key }" :aria-pressed="ui.group === key" @click="ui.group = key">
              <span>{{ m.refs.groups[key] }}</span>
            </button>
          </div>

          <div class="rseg rseg--icons" role="group" :aria-label="m.refs.density">
            <button
              v-for="key in DENSITY_KEYS"
              :key="key"
              type="button"
              :class="{ 'is-on': ui.density === key }"
              :aria-pressed="ui.density === key"
              :aria-label="`${m.refs.density} ${key.toUpperCase()}`"
              :title="`${m.refs.density} ${key.toUpperCase()}`"
              @click="ui.density = key"
            >
              <span>
                <svg v-if="key === 's'" viewBox="0 0 14 14" width="13" height="13" fill="currentColor">
                  <path d="M1 1h3v3H1zM5.5 1h3v3h-3zM10 1h3v3h-3zM1 5.5h3v3H1zM5.5 5.5h3v3h-3zM10 5.5h3v3h-3zM1 10h3v3H1zM5.5 10h3v3h-3zM10 10h3v3h-3z" />
                </svg>
                <svg v-else-if="key === 'm'" viewBox="0 0 14 14" width="13" height="13" fill="currentColor">
                  <path d="M1 1h5.2v5.2H1zM7.8 1H13v5.2H7.8zM1 7.8h5.2V13H1zM7.8 7.8H13V13H7.8z" />
                </svg>
                <svg v-else viewBox="0 0 14 14" width="13" height="13" fill="currentColor"><path d="M1 1h12v12H1z" /></svg>
              </span>
            </button>
          </div>
        </div>

        <!-- 資料夾：路徑＋子資料夾 -->
        <div class="refs__row refs__row--folders">
          <nav class="rcrumbs" :aria-label="m.refs.source">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
              <path d="M1.5 4h5l1.5 2h6.5v7h-13z" />
            </svg>
            <button type="button" :class="{ 'is-here': !filters.scope.length }" @click="setScope([])">{{ m.refs.root }}</button>
            <template v-for="(name, i) in filters.scope" :key="i">
              <i>›</i>
              <button type="button" :class="{ 'is-here': i === filters.scope.length - 1 }" @click="setScope(filters.scope.slice(0, i + 1))">{{ name }}</button>
            </template>
          </nav>
          <div v-if="childFolders.length" class="rfolders">
            <button
              v-for="folder in childFolders"
              :key="folder.name"
              class="chip"
              type="button"
              :class="{ 'is-zero': !folder.count }"
              @click="setScope([...filters.scope, folder.name])"
            >
              {{ folder.name }}<em>{{ folder.count }}</em>
            </button>
          </div>
        </div>

        <!-- 怎麼做出來的：工作流、技法，再來是其他條件 -->
        <div class="refs__row refs__row--how">
          <WorkflowMenu v-model="filters.workflow" :options="workflowOptions" @rename="renameWorkflow" />
          <i class="refs__sep" />
          <div class="tchips">
            <button
              v-for="t in TECHNIQUES"
              :key="t"
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.technique.includes(t), 'is-zero': !techniqueCounts.get(t) }"
              :aria-pressed="filters.technique.includes(t)"
              @click="toggleIn(filters.technique, t)"
            >
              <span>{{ m.refs.techniques[t] }}<em>{{ techniqueCounts.get(t) ?? 0 }}</em></span>
            </button>
          </div>
          <i class="refs__sep" />
          <div class="refs__menus">
            <FilterMenu v-for="key in MENUS" :key="key" v-model="filters[key]" anchored :label="m.refs.filters[key]" :options="menuOptions[key]" />
          </div>
        </div>

        <div v-if="activeChips.length || hasFilters" class="refs__row refs__row--active">
          <button v-for="chip in activeChips" :key="chip.key" class="chip chip--on" type="button" @click="chip.remove()">
            <small>{{ chip.label }}</small>{{ chip.value }}
            <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
          <button class="refs__clear" type="button" @click="clearFilters">{{ m.refs.clear }}</button>
        </div>
      </div>

      <RefWall
        class="reveal"
        style="--i: 3"
        :groups="groups"
        :grouped="ui.group !== 'none'"
        :row-height="DENSITIES[ui.density]"
        :selected="selectedId"
        :workflows="state.workflows"
        :total="state.arts.length"
        :can-add="live"
        @select="select"
        @fav="toggleFavorite"
        @copy="copyPrompt"
        @group="openGroup"
        @clear="clearFilters(); setScope([])"
        @add="sourceOpen = false; adding = true"
        @source="sourceOpen = true"
      />
    </div>

    <!-- 詳情面板 -->
    <aside class="refs__side" :class="{ 'is-closed': !selected }" :style="{ width: sideWidth }" :inert="!selected || undefined">
      <div
        v-if="!full"
        class="refs__grip"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="m.jobs.resize"
        :title="m.jobs.resize"
        @pointerdown="onGripDown"
        @pointermove="onGripMove"
        @pointerup="resizing = false"
        @pointercancel="resizing = false"
        @dblclick="ui.panelWidth = DEFAULT_WIDTH"
        @keydown="onGripKey"
      />
      <div class="refs__sideinner" :style="{ width: full ? '100%' : `${panelWidth}px` }">
        <RefDetail
          v-if="selected"
          ref="detail"
          :art="selected"
          :workflow="selectedWorkflow"
          :workflow-label="wfLabel(selectedWorkflow)"
          :index="selectedIndex + 1"
          :total="ordered.length"
          :full="full"
          :same-workflow="sameWorkflow"
          :same-setting="sameSetting"
          :library="state.library"
          @close="closePanel"
          @prev="step(-1)"
          @next="step(1)"
          @toggle-full="full = !full"
          @zoom="zoomed = true"
          @fav="toggleFavorite(selected)"
          @filter="onPanelFilter"
          @scope="(path) => ((full = false), setScope(path))"
          @search="onSearchTag"
          @notify="notify"
          @rename="renameWorkflow"
          @save="(name, version, dropLoras) => saveWorkflow(selected!, name, version, dropLoras)"
          @send="sendToGenerate(selected!)"
          @same-workflow="showOnly(() => (filters.workflow = [selected!.meta!.workflow]))"
          @same-setting="showOnly(() => (filters.setting = selected!.meta!.setting))"
        />
      </div>
    </aside>

    <!-- 放大檢視 -->
    <Transition name="rzoom">
      <div v-if="zoomed && selected" class="rzoom" @click.self="zoomed = false">
        <ImageZoomStage :key="selected.id" :src="live ? externalUrl(selected.id) : undefined" :alt="selected.file"
          :thumbnail="live ? externalUrl(selected.id, 'thumb') : undefined" :ratio="selected.width / selected.height"
          :placeholder="live ? undefined : { background: artwork(selected.hue, selected.seed), ratio: selected.width / selected.height }"
          @backdrop="zoomed = false" />
        <button class="rzoom__close" type="button" @click="zoomed = false">{{ m.refs.close }}</button>
      </div>
    </Transition>

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.refs {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

.refs__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  container: refs-main / inline-size;
}

/* ---------- 搜尋與篩選 ---------- */
.refs__bar {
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

.refs__row {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.rfav {
  height: 40px;
  padding: 0 14px;
}

.refs__count {
  margin-left: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-2);
}

/* 資料夾 */
.refs__row--folders {
  flex-wrap: nowrap;
  gap: 14px;
  min-height: 26px;
}

.rcrumbs {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  color: var(--text-3);
}

.rcrumbs i {
  font-style: normal;
}

.rcrumbs button {
  min-height: 24px;
  color: var(--text-2);
  border-bottom: 1px solid transparent;
  white-space: nowrap;
  transition:
    color 0.15s,
    border-color 0.15s;
}

.rcrumbs button:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.rcrumbs button.is-here {
  font-weight: 700;
  color: var(--text);
}

.rfolders {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 5px;
  padding-left: 14px;
  overflow-x: auto;
  border-left: 1px solid var(--line-strong);
  scrollbar-width: none;
}

.rfolders .chip {
  flex: none;
}

.rfolders .chip.is-zero {
  opacity: 0.45;
}

/* 做法 */
.refs__sep {
  width: 1px;
  height: 18px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

/* 技法與下拉選單各自換行，不要整組一起掉到下一列 */
.refs__row--how .tchips,
.refs__menus {
  display: contents;
}

.refs__row--how {
  gap: 6px;
}

.refs__row--how .refs__sep {
  margin: 0 4px;
}

@container refs-main (max-width: 1040px) {
  .rseg em {
    display: none;
  }
}

.refs__row--active {
  gap: 5px;
}

.refs__clear {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.refs__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

/* ---------- 來源資料夾 ---------- */
.rsource {
  position: relative;
}

.rsource__pop {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 6;
  min-width: 250px;
  padding: 10px 6px 6px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  animation: fmenu-in 0.22s var(--ease-out);
}

.rsource__path {
  padding: 0 10px;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.rsource__note {
  margin-bottom: 6px;
  padding: 0 10px 8px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
  color: var(--text-3);
}

.rsource__pop button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  text-align: left;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.rsource__pop button:hover {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

/* ---------- 詳情面板 ---------- */
.refs__side {
  position: relative;
  flex: none;
  overflow: hidden;
  border-left: 1px solid var(--line-strong);
  background: var(--card);
  transition: width 0.4s var(--ease-out);
}

.refs__side.is-closed {
  border-left-width: 0;
}

.refs.is-resizing .refs__side {
  transition: none;
}

.refs.is-resizing {
  cursor: col-resize;
  user-select: none;
}

.refs__sideinner {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
}

/* 展開成全畫面：圖片牆讓出整個寬度 */
.refs.is-full .refs__main {
  flex: 0 0 0;
  overflow: hidden;
}

.refs.is-full .refs__side {
  border-left-width: 0;
}

.refs__grip {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 3;
  width: 9px;
  cursor: col-resize;
  touch-action: none;
}

.refs__grip::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background: var(--accent);
  opacity: 0;
  transition: opacity 0.2s;
}

.refs__grip:hover::after,
.refs__grip:focus-visible::after,
.refs.is-resizing .refs__grip::after {
  opacity: 1;
}

.refs__grip:focus-visible {
  outline: none;
}

/* ---------- 放大檢視 ---------- */
.rzoom {
  position: absolute;
  inset: 0;
  z-index: 8;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  padding: 28px;
  background: rgba(6, 6, 9, 0.9);
}

.rzoom__close {
  position: absolute;
  top: 8px;
  right: 12px;
  padding: 4px 12px;
  color: white;
  background: #222;
  border: 1px solid #777;
}

.rzoom-enter-active,
.rzoom-leave-active {
  transition: opacity var(--dur-base);
}

.rzoom-enter-from,
.rzoom-leave-to {
  opacity: 0;
}

@media (max-width: 900px) {
  /* 窄畫面：面板改為蓋在圖片牆上 */
  .refs__side {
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
