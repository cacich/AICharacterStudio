<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { usePersisted } from '../../composables/usePersisted'
import { useWorkflowsStore, WF_FORMATS, WF_ORIGINS, type WfGroup } from '../../data/workflowsStore'
import { TECHNIQUES } from '../../data/refGraph'
import { messages } from '../../i18n'
import { text, type WfSort } from '../../i18n/sections/workflows'
import FilterMenu from '../../shared/components/FilterMenu.vue'
import WflCard from './WflCard.vue'
import { text as emptyText } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const props = defineProps<{
  /** 進出詳情頁時要做放大轉場的那個工作流 */
  morph: string | null
  /** 這一層目前是否顯示中（進詳情頁時只是藏起來） */
  active: boolean
}>()

const emit = defineEmits<{
  open: [group: WfGroup]
  /** 空狀態：開啟匯入工作流 */
  import: []
}>()

const m = messages
const t = text
const et = emptyText
const { state, groups, shotsOfGroup } = useWorkflowsStore()

const SORTS: WfSort[] = ['recent', 'name', 'shots']
const ui = usePersisted('workflows-layout', { sort: 'recent' as WfSort })

/* ---------- 篩選：以預設版本（卡片上顯示的那一版）為準 ---------- */
const FACETS = ['technique', 'format', 'origin', 'base'] as const
type Facet = (typeof FACETS)[number]

const filters = reactive({
  q: '',
  technique: [] as string[],
  format: [] as string[],
  origin: [] as string[],
  base: [] as string[],
})

const pick: Record<Facet, (group: WfGroup) => string[]> = {
  technique: (g) => g.head.structure.techniques,
  format: (g) => [g.head.extra.format],
  origin: (g) => [g.head.extra.origin],
  base: (g) => [g.head.extra.params.model],
}

const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

/** 搜尋的範圍：名稱、技法、模型、LoRA，以及每個版本的備註 */
const searchable = computed(
  () =>
    new Map(
      groups.value.map((g) => [
        g.id,
        [
          g.name,
          ...g.head.structure.techniques.flatMap((tech) => [tech, m.value.refs.techniques[tech]]),
          g.head.extra.params.model,
          ...g.head.extra.params.loras.map((l) => l.name),
          ...g.versions.map((v) => v.extra.note),
        ]
          .join('\n')
          .toLowerCase(),
      ]),
    ),
)

/** 是否通過篩選；skip 可略過其中一個面向（統計該面向各選項的數量時使用） */
function passes(group: WfGroup, skip?: Facet) {
  if (tokens.value.length) {
    const haystack = searchable.value.get(group.id) ?? ''
    if (!tokens.value.every((token) => haystack.includes(token))) return false
  }
  return FACETS.every((key) => {
    const chosen = filters[key]
    return key === skip || !chosen.length || pick[key](group).some((v) => chosen.includes(v))
  })
}

function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const group of groups.value) {
    if (!passes(group, key)) continue
    for (const v of pick[key](group)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  return tally
}

const techniqueCounts = computed(() => facet('technique'))
const formatCounts = computed(() => facet('format'))
const originCounts = computed(() => facet('origin'))

/** 只列出至少有一個工作流用到的技法 */
const techniques = computed(() => TECHNIQUES.filter((tech) => groups.value.some((g) => g.head.structure.techniques.includes(tech))))

const baseOptions = computed(() => {
  const tally = facet('base')
  const all = new Set(groups.value.flatMap(pick.base))
  return [...all].map((value) => ({ value, count: tally.get(value) ?? 0 })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
})

function toggleIn(list: string[], value: string) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

const hasFilters = computed(() => !!filters.q || FACETS.some((key) => filters[key].length > 0))

function clearFilters() {
  filters.q = ''
  for (const key of FACETS) filters[key].length = 0
}

/* ---------- 排序 ---------- */
const shotCounts = computed(() => new Map(groups.value.map((g) => [g.id, shotsOfGroup(g).length])))
const touchedAt = (g: WfGroup) => Math.max(...g.versions.map((v) => v.extra.createdAt))

const sorters: Record<WfSort, (a: WfGroup, b: WfGroup) => number> = {
  recent: (a, b) => touchedAt(b) - touchedAt(a),
  name: (a, b) => a.name.localeCompare(b.name),
  shots: (a, b) => (shotCounts.value.get(b.id) ?? 0) - (shotCounts.value.get(a.id) ?? 0) || touchedAt(b) - touchedAt(a),
}

const filtered = computed(() => groups.value.filter((g) => passes(g)).sort(sorters[ui.sort]))

/* ---------- 剛加進來的工作流：捲到看得到的地方，亮幾下 ---------- */
const scroller = ref<HTMLElement>()
let freshTimer = 0

watch(
  () => [state.fresh, props.active] as const,
  async ([fresh, active]) => {
    if (!fresh || !active) return
    // 被目前的篩選條件擋住就看不到剛加進來的東西，乾脆清掉
    const group = groups.value.find((g) => g.id === fresh)
    if (group && !passes(group)) clearFilters()
    await nextTick()
    scroller.value?.querySelector(`[data-wfl="${fresh}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    window.clearTimeout(freshTimer)
    freshTimer = window.setTimeout(() => (state.fresh = null), 3000)
  },
  { immediate: true },
)

onBeforeUnmount(() => window.clearTimeout(freshTimer))
</script>

<template>
  <div class="wfll">
    <div class="wfll__bar" data-popover-bounds>
      <div class="wfll__row">
        <label class="rsearch">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input v-model="filters.q" type="search" :placeholder="t.search" :aria-label="t.search" spellcheck="false" />
          <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </label>

        <p class="wfll__count" aria-live="polite">{{ t.count(filtered.length, groups.length) }}</p>

        <div class="rseg" role="group" :aria-label="t.sortBy">
          <em>{{ t.sortBy }}</em>
          <button v-for="key in SORTS" :key="key" type="button" :class="{ 'is-on': ui.sort === key }" :aria-pressed="ui.sort === key" @click="ui.sort = key">
            <span>{{ t.sorts[key] }}</span>
          </button>
        </div>
      </div>

      <div class="wfll__row wfll__row--facets">
        <!-- 技法 -->
        <em class="wfll__label">{{ t.filters.technique }}</em>
        <button
          v-for="tech in techniques"
          :key="tech"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.technique.includes(tech), 'is-zero': !techniqueCounts.get(tech) }"
          :aria-pressed="filters.technique.includes(tech)"
          @click="toggleIn(filters.technique, tech)"
        >
          <span>{{ m.refs.techniques[tech] }}<em>{{ techniqueCounts.get(tech) ?? 0 }}</em></span>
        </button>
        <i class="wfll__sep" />

        <FilterMenu v-model="filters.base" anchored :label="t.filters.base" :options="baseOptions" />
        <i class="wfll__sep" />

        <!-- 格式 -->
        <em class="wfll__label">{{ t.filters.format }}</em>
        <button
          v-for="format in WF_FORMATS"
          :key="format"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.format.includes(format), 'is-zero': !formatCounts.get(format) }"
          :aria-pressed="filters.format.includes(format)"
          @click="toggleIn(filters.format, format)"
        >
          <span>{{ t.formats[format] }}<em>{{ formatCounts.get(format) ?? 0 }}</em></span>
        </button>
        <i class="wfll__sep" />

        <!-- 來源 -->
        <em class="wfll__label">{{ t.filters.origin }}</em>
        <button
          v-for="origin in WF_ORIGINS"
          :key="origin"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.origin.includes(origin), 'is-zero': !originCounts.get(origin) }"
          :aria-pressed="filters.origin.includes(origin)"
          @click="toggleIn(filters.origin, origin)"
        >
          <span>{{ t.origins[origin] }}<em>{{ originCounts.get(origin) ?? 0 }}</em></span>
        </button>

        <button v-if="hasFilters" class="wfll__clear" type="button" @click="clearFilters">{{ t.clear }}</button>
      </div>

      <div v-if="filters.base.length" class="wfll__row wfll__row--active">
        <button v-for="value in filters.base" :key="value" class="chip chip--on" type="button" @click="toggleIn(filters.base, value)">
          <small>{{ t.filters.base }}</small>{{ value }}
          <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </div>
    </div>

    <div ref="scroller" class="wfll__scroll">
      <div v-if="filtered.length" class="wfll__grid">
        <WflCard
          v-for="group in filtered"
          :key="group.id"
          :group="group"
          :count="shotCounts.get(group.id) ?? 0"
          :morph="morph === group.id"
          :fresh="state.fresh === group.id"
          @open="emit('open', group)"
        />
      </div>

      <!-- 一個工作流都沒有：引導匯入；有工作流但都被篩掉：清除搜尋與篩選 -->
      <EmptyState v-else-if="!groups.length" :title="et.workflows.title" :hint="et.workflows.hint">
        <button class="btn btn--solid" type="button" aria-haspopup="dialog" @click="emit('import')"><span>{{ et.workflows.action }}</span></button>
      </EmptyState>
      <EmptyState v-else :title="t.empty" :hint="t.emptyHint">
        <button class="btn" type="button" @click="clearFilters"><span>{{ t.clear }}</span></button>
      </EmptyState>
    </div>
  </div>
</template>

<style>
.wfll {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.wfll__bar {
  position: relative;
  z-index: 3;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px var(--gutter) 12px;
  border-bottom: 1px solid var(--line-strong);
  background: var(--card);
}

.wfll__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.wfll__count {
  margin-left: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-2);
}

.wfll__row--facets {
  gap: 6px;
}

.wfll__label {
  margin-right: 2px;
  font-size: 12px;
  font-style: normal;
  white-space: nowrap;
  color: var(--text-3);
}

.wfll__sep {
  width: 1px;
  height: 18px;
  margin: 0 6px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.wfll__clear {
  margin-left: auto;
  font-size: 12px;
  white-space: nowrap;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.wfll__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.wfll__row--active {
  gap: 5px;
}

.wfll__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 22px calc(var(--gutter) - 8px) 56px var(--gutter);
}

/* 間距要留給疊在後面的版本層 */
.wfll__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(276px, 1fr));
  gap: 30px 26px;
  padding-right: 14px;
}
</style>
