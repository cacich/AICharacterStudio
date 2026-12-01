<script setup lang="ts">
import { computed, reactive } from 'vue'
import { usePersisted } from '../../composables/usePersisted'
import { useJobsStore } from '../../data/jobsStore'
import { LORA_TYPES, useLorasStore, type Lora, type LoraType } from '../../data/lorasStore'
import { messages } from '../../i18n'
import FilterMenu from '../../shared/components/FilterMenu.vue'
import LoraCard from './LoraCard.vue'
import { goTo } from '../../composables/subRoute'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

defineProps<{ morph: string | null }>()
const emit = defineEmits<{ open: [lora: Lora] }>()

const m = messages
const { state, toggleFavorite } = useLorasStore()
const jobs = useJobsStore()

const GROUPS = ['none', 'author', 'type', 'base'] as const
const SORTS = ['recent', 'name', 'used'] as const
const SOURCES = ['own', 'external'] as const

const ui = usePersisted('lora-layout', {
  group: 'none' as (typeof GROUPS)[number],
  sort: 'recent' as (typeof SORTS)[number],
})

/* ---------- 篩選 ---------- */
const FACETS = ['source', 'type', 'author', 'base'] as const
type Facet = (typeof FACETS)[number]
const MENUS = ['author', 'base'] as const

const filters = reactive({
  q: '',
  fav: false,
  /** 只看還沒整理的檔案 */
  unsorted: false,
  source: [] as string[],
  type: [] as LoraType[],
  author: [] as string[],
  base: [] as string[],
})

const pick: Record<Facet, (lora: Lora) => string[]> = {
  source: (l) => (l.organized ? [l.own ? 'own' : 'external'] : []),
  type: (l) => (l.type ? [l.type] : []),
  author: (l) => (l.author ? [l.author] : []),
  base: (l) => (l.base ? [l.base] : []),
}

const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

const searchable = computed(
  () =>
    new Map(
      state.loras.map((l) => [
        l.id,
        [l.name, l.author, l.base, l.type && m.value.lora.types[l.type], l.own && m.value.lora.own, ...l.triggers, ...l.tags, ...l.versions.map((v) => v.file)]
          .filter(Boolean)
          .join('\n')
          .toLowerCase(),
      ]),
    ),
)

/** 是否通過篩選；skip 可略過其中一個面向（統計該面向各選項的數量時使用） */
function passes(lora: Lora, skip?: Facet | 'unsorted') {
  if (skip !== 'unsorted' && filters.unsorted && lora.organized) return false
  if (filters.fav && !lora.favorite) return false
  if (tokens.value.length) {
    const text = searchable.value.get(lora.id) ?? ''
    if (!tokens.value.every((t) => text.includes(t))) return false
  }
  return FACETS.every((key) => {
    const chosen: string[] = filters[key]
    return key === skip || !chosen.length || pick[key](lora).some((v) => chosen.includes(v))
  })
}

function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const lora of state.loras) {
    if (!passes(lora, key)) continue
    for (const v of pick[key](lora)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  return tally
}

const sourceCounts = computed(() => facet('source'))
const typeCounts = computed(() => facet('type'))
const unsortedCount = computed(() => state.loras.filter((l) => !l.organized && passes(l, 'unsorted')).length)
const unsortedTotal = computed(() => state.loras.filter((l) => !l.organized).length)

const menuOptions = computed(() => {
  const out = {} as Record<(typeof MENUS)[number], { value: string; count: number }[]>
  for (const key of MENUS) {
    const tally = facet(key)
    const all = new Set(state.loras.flatMap((l) => pick[key](l)))
    out[key] = [...all].map((value) => ({ value, count: tally.get(value) ?? 0 })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  }
  return out
})

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

const activeChips = computed(() => MENUS.flatMap((key) => filters[key].map((value) => ({ key, value }))))
const hasFilters = computed(() => filters.fav || filters.unsorted || !!filters.q || FACETS.some((key) => filters[key].length > 0))

function clearFilters() {
  filters.q = ''
  filters.fav = false
  filters.unsorted = false
  for (const key of FACETS) filters[key].length = 0
}

/* ---------- 排序與分組 ---------- */
const sorters: Record<(typeof SORTS)[number], (a: Lora, b: Lora) => number> = {
  recent: (a, b) => b.addedAt - a.addedAt,
  name: (a, b) => a.name.localeCompare(b.name),
  used: (a, b) => b.uses - a.uses,
}

const filtered = computed(() =>
  state.loras
    .filter((l) => passes(l))
    // 還沒整理的一律排在最後
    .sort((a, b) => Number(!a.organized) - Number(!b.organized) || sorters[ui.sort](a, b)),
)

const groups = computed(() => {
  const list = filtered.value
  if (ui.group === 'none') return list.length ? [{ key: 'all', title: '', own: false, loras: list }] : []

  const t = m.value.lora
  const keyOf = (l: Lora) => {
    if (!l.organized) return '~unsorted'
    if (ui.group === 'author') return l.own ? '!own' : (l.author ?? '')
    if (ui.group === 'type') return l.type ?? ''
    return l.base
  }
  const titleOf = (key: string) =>
    key === '~unsorted' ? t.unsorted : key === '!own' ? t.own : ui.group === 'type' ? t.types[key as LoraType] : key

  const buckets = new Map<string, Lora[]>()
  for (const lora of list) {
    const key = keyOf(lora)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(lora)
  }
  // 自製排最前面，未整理排最後
  const order = ui.group === 'type' ? (key: string) => String(LORA_TYPES.indexOf(key as LoraType)) : (key: string) => key
  return [...buckets]
    .sort(([a], [b]) => (a[0] === '!' || b[0] === '~' ? -1 : b[0] === '!' || a[0] === '~' ? 1 : order(a).localeCompare(order(b))))
    .map(([key, loras]) => ({ key, title: titleOf(key), own: key === '!own', loras }))
})

/* ---------- 訓練任務 ---------- */
const trainJobs = computed(() => [jobs.state.running, ...jobs.state.queue].filter((job) => job?.type === 'train').length)
</script>

<template>
  <div class="llib">
    <div class="llib__bar" data-popover-bounds>
      <div class="llib__row">
        <label class="rsearch">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input v-model="filters.q" type="search" :placeholder="m.lora.search" :aria-label="m.lora.search" spellcheck="false" />
          <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </label>

        <button class="tchip llib__tall" type="button" :class="{ 'is-on': filters.fav }" :aria-pressed="filters.fav" @click="filters.fav = !filters.fav">
          <span>
            <svg viewBox="0 0 14 14" width="12" height="12" :fill="filters.fav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
              <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
            </svg>
            {{ m.lora.favOnly }}
          </span>
        </button>

        <a v-if="trainJobs" class="llib__jobs" href="#/jobs">
          <i />{{ m.lora.trainQueue(trainJobs) }}
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.500M6.500 2.500 10 6 6.500 9.500" /></svg>
        </a>

        <p class="llib__count">{{ m.lora.count(filtered.length, state.loras.length) }}</p>

        <div class="rseg" role="group" :aria-label="m.lora.sortBy">
          <em>{{ m.lora.sortBy }}</em>
          <button v-for="key in SORTS" :key="key" type="button" :class="{ 'is-on': ui.sort === key }" :aria-pressed="ui.sort === key" @click="ui.sort = key">
            <span>{{ m.lora.sorts[key] }}</span>
          </button>
        </div>
      </div>

      <div class="llib__row llib__row--facets">
        <!-- 來源：自製／外部 -->
        <button
          v-for="source in SOURCES"
          :key="source"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.source.includes(source), 'is-zero': !sourceCounts.get(source), 'llib__ownchip': source === 'own' }"
          :aria-pressed="filters.source.includes(source)"
          @click="toggleIn(filters.source, source)"
        >
          <span><i v-if="source === 'own'" />{{ m.lora[source] }}<em>{{ sourceCounts.get(source) ?? 0 }}</em></span>
        </button>
        <i class="llib__sep" />

        <!-- 類型 -->
        <button
          v-for="type in LORA_TYPES"
          :key="type"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.type.includes(type), 'is-zero': !typeCounts.get(type) }"
          :aria-pressed="filters.type.includes(type)"
          @click="toggleIn(filters.type, type)"
        >
          <span>{{ m.lora.types[type] }}<em>{{ typeCounts.get(type) ?? 0 }}</em></span>
        </button>
        <i class="llib__sep" />

        <FilterMenu v-for="key in MENUS" :key="key" v-model="filters[key]" anchored :label="m.lora.filters[key]" :options="menuOptions[key]" />

        <!-- 還沒整理的檔案 -->
        <button
          v-if="unsortedTotal"
          class="tchip llib__unsorted"
          type="button"
          :class="{ 'is-on': filters.unsorted, 'is-zero': !unsortedCount }"
          :aria-pressed="filters.unsorted"
          @click="filters.unsorted = !filters.unsorted"
        >
          <span>{{ m.lora.unsorted }}<em>{{ unsortedCount }}</em></span>
        </button>

        <div class="rseg llib__group" role="group" :aria-label="m.lora.groupBy">
          <em>{{ m.lora.groupBy }}</em>
          <button v-for="key in GROUPS" :key="key" type="button" :class="{ 'is-on': ui.group === key }" :aria-pressed="ui.group === key" @click="ui.group = key">
            <span>{{ m.lora.groups[key] }}</span>
          </button>
        </div>
      </div>

      <div v-if="hasFilters" class="llib__row llib__row--active">
        <button v-for="chip in activeChips" :key="chip.key + chip.value" class="chip chip--on" type="button" @click="toggleIn(filters[chip.key], chip.value)">
          <small>{{ m.lora.filters[chip.key] }}</small>{{ chip.value }}
          <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
        <button class="llib__clear" type="button" @click="clearFilters">{{ m.lora.clear }}</button>
      </div>
    </div>

    <div class="llib__scroll">
      <section v-for="group in groups" :key="group.key" class="llib__group-block">
        <header v-if="ui.group !== 'none'" class="llib__head" :class="{ 'is-own': group.own }">
          <h3>{{ group.title }}</h3>
          <em>{{ m.lora.count(group.loras.length, group.loras.length) }}</em>
        </header>
        <div class="lgrid">
          <LoraCard
            v-for="lora in group.loras"
            :key="lora.id"
            :lora="lora"
            :morph="morph === lora.id"
            @open="emit('open', lora)"
            @fav="toggleFavorite(lora)"
          />
        </div>
      </section>

      <!-- 一個 LoRA 都沒有：引導放檔案或訓練；有 LoRA 但都被篩掉：清除搜尋與篩選 -->
      <EmptyState v-if="!state.loras.length" :title="et.lora.title" :hint="et.lora.hint">
        <button class="btn btn--solid" type="button" @click="goTo('lora', 'train')"><span>{{ et.lora.action }}</span></button>
      </EmptyState>
      <EmptyState v-else-if="!groups.length" :title="m.lora.empty" :hint="m.lora.emptyHint">
        <button class="btn" type="button" @click="clearFilters"><span>{{ et.clearFilters }}</span></button>
      </EmptyState>
    </div>
  </div>
</template>

<style>
.llib {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.llib__bar {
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

.llib__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.llib__tall {
  height: 40px;
  padding: 0 14px;
}

.llib__count {
  margin-left: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-2);
}

/* 進行中的訓練任務：點了跳到任務監控 */
.llib__jobs {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.llib__jobs i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warn);
  animation: badge-pulse 1.1s ease-in-out infinite;
}

.llib__jobs:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.llib__row--facets {
  gap: 6px;
}

.llib__sep {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

/* 自製：圓點用主色，和卡片左側的色條對應 */
.llib__ownchip i {
  background: var(--accent);
}

.llib__unsorted:not(.is-on) {
  border-color: var(--warn);
  color: var(--warn);
}

.llib__unsorted.is-on {
  border-color: var(--warn);
  background: var(--warn);
  color: #fff;
}

.llib__group {
  margin-left: auto;
}

.llib__row--active {
  gap: 5px;
}

.llib__clear {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.llib__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.llib__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 18px calc(var(--gutter) - 8px) 48px var(--gutter);
}

.llib__group-block + .llib__group-block {
  margin-top: 28px;
}

.llib__head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 11px;
  padding-left: 4px;
}

.llib__head h3 {
  font-size: 18px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.llib__head.is-own h3 {
  padding: 0 10px;
  color: var(--on-accent);
  background: var(--accent);
}

.llib__head em {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.lgrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(216px, 1fr));
  gap: 16px 14px;
}
</style>
