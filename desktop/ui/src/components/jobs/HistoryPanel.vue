<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { Job, JobStatus, JobType } from '../../data/jobsStore'
import { messages } from '../../i18n'
import FilterMenu from '../../shared/components/FilterMenu.vue'
import JobIcon from './JobIcon.vue'
import JobRow from './JobRow.vue'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const props = defineProps<{ history: Job[]; running: Job | null; previewUrl?: string }>()
const emit = defineEmits<{ rerun: [job: Job]; close: [] }>()

const m = messages

const STATUSES: JobStatus[] = ['done', 'failed', 'cancelled', 'stopped']
const TYPES: JobType[] = ['generate', 'train', 'tag']
const DEEP = ['character', 'model', 'workflow', 'lora'] as const
type DeepKey = (typeof DEEP)[number]
type FilterKey = 'status' | 'type' | DeepKey

const filters = reactive({
  status: [] as JobStatus[],
  type: [] as JobType[],
  character: [] as string[],
  model: [] as string[],
  workflow: [] as string[],
  lora: [] as string[],
})

/** 每個篩選面向從任務取出的值 */
const pick: Record<FilterKey, (job: Job) => string[]> = {
  status: (j) => [j.status],
  type: (j) => [j.type],
  character: (j) => [j.character],
  model: (j) => [j.model],
  workflow: (j) => [j.workflow],
  lora: (j) => j.loras.map((l) => l.name),
}
const KEYS = Object.keys(pick) as FilterKey[]

/** 每筆任務只讀一次篩選欄位。各面向統計時仍忽略自己的勾選條件。 */
const matches = computed(() => {
  const result: Job[] = []
  const tally = Object.fromEntries(KEYS.map(k => [k, new Map<string, number>()])) as Record<FilterKey, Map<string, number>>
  const chosen = Object.fromEntries(KEYS.map(k => [k, new Set<string>(filters[k])])) as Record<FilterKey, Set<string>>
  for (const job of props.history) {
    const values = KEYS.map(k => pick[k](job))
    const missed = KEYS.filter((k, i) => chosen[k].size && !values[i].some(v => chosen[k].has(v)))
    if (!missed.length) result.push(job)
    KEYS.forEach((k, i) => {
      const count = !missed.length || (missed.length === 1 && missed[0] === k) ? 1 : 0
      for (const value of values[i]) tally[k].set(value, (tally[k].get(value) ?? 0) + count)
    })
  }
  return { result, tally }
})
const filtered = computed(() => matches.value.result)
const counts = computed(() => matches.value.tally)
const options = computed(() => {
  const out = {} as Record<DeepKey, { value: string; count: number }[]>
  for (const key of DEEP) {
    out[key] = [...counts.value[key]].map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  }
  return out
})

const activeChips = computed(() => DEEP.flatMap((key) => filters[key].map((value) => ({ key, value }))))
const hasFilters = computed(() => KEYS.some((key) => filters[key].length > 0))

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

function clearFilters() {
  filters.status = []
  filters.type = []
  for (const key of DEEP) filters[key] = []
}

const missingImage = ref(false)
let warningTimer: number
function warnMissing() {
  missingImage.value = true
  window.clearTimeout(warningTimer)
  warningTimer = window.setTimeout(() => { missingImage.value = false }, 3000)
}
onBeforeUnmount(() => window.clearTimeout(warningTimer))

const expanded = ref<string | null>(null)

// 收合的列等高。展開的那一列保留在 DOM，日誌和詳情載入後只調整其後的座標。
const ROW = 64
const list = ref<HTMLElement>()
const top = ref(0)
const height = ref(0)
const extra = ref(0)
const opened = computed(() => expanded.value ? filtered.value.findIndex(job => job.id === expanded.value) : -1)
const content = computed(() => ({ height: (filtered.value.length * ROW + extra.value) + 'px', '--history-row': ROW + 'px' }))
function indexAt(y: number) {
  if (opened.value >= 0 && y > opened.value * ROW) y = Math.max(opened.value * ROW, y - extra.value)
  return Math.floor(y / ROW)
}
const visible = computed(() => {
  const rows = filtered.value
  const start = Math.max(0, indexAt(top.value) - 6)
  const end = Math.min(rows.length, indexAt(top.value + height.value) + 7)
  const indices: number[] = []
  if (opened.value >= 0 && opened.value < start) indices.push(opened.value)
  for (let i = start; i < end; i++) indices.push(i)
  if (opened.value >= end) indices.push(opened.value)
  return indices.map(i => ({
    job: rows[i], y: i * ROW + (opened.value >= 0 && i > opened.value ? extra.value : 0),
  }))
})
function scroll() { top.value = list.value?.scrollTop ?? 0 }
watch(filters, () => {
  if (list.value) list.value.scrollTop = 0
  scroll()
})
const resize = new ResizeObserver(() => { height.value = list.value?.clientHeight ?? 0 })
onMounted(() => { if (list.value) resize.observe(list.value) })
onBeforeUnmount(() => resize.disconnect())
watch([opened, expanded], (_, __, cleanup) => {
  const article = list.value?.querySelector<HTMLElement>('.jrow.is-open')
  if (!article) { extra.value = 0; return }
  const measure = () => { extra.value = Math.max(0, article.offsetHeight - ROW) }
  const observer = new ResizeObserver(measure)
  observer.observe(article)
  measure()
  cleanup(() => observer.disconnect())
}, { flush: 'post' })

/** Esc：先收起展開的那一筆。有東西可收時回傳 true */
function dismiss() {
  if (!expanded.value) return false
  expanded.value = null
  return true
}

defineExpose({ dismiss })
</script>

<template>
  <section class="hist">
    <header class="hist__head">
      <h2>{{ m.jobs.historyTitle }}</h2>
      <span>{{ m.jobs.showing(filtered.length, history.length) }}</span>
      <button class="hist__close" type="button" :aria-label="m.jobs.close" :title="m.jobs.close" @click="emit('close')">
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
        </svg>
      </button>
    </header>

    <article v-if="running?.type === 'generate'" class="hist__running">
      <div class="hist__run-thumb">
        <img v-if="previewUrl" data-image-zoom :src="previewUrl" :alt="m.jobs.preview" />
        <JobIcon v-else type="generate" />
      </div>
      <div class="hist__run-name">
        <strong>{{ running.character }}</strong>
        <small :title="running.model + ' / ' + running.workflow">{{ running.model }} / {{ running.workflow }}</small>
      </div>
      <div class="hist__run-status">
        <span class="badge is-running"><i />{{ m.jobs.generating }}</span>
        <small v-if="running.total > 0">{{ m.jobs.steps(running.step, running.total) }}</small>
      </div>
    </article>

    <div class="hist__filters">
      <div class="tchips">
        <button
          v-for="status in STATUSES"
          :key="status"
          class="tchip"
          type="button"
          :class="[`is-${status}`, { 'is-on': filters.status.includes(status), 'is-zero': !counts.status.get(status) }]"
          :aria-pressed="filters.status.includes(status)"
          @click="toggleIn(filters.status, status)"
        >
          <span><i />{{ m.jobs.status[status] }}<em>{{ counts.status.get(status) ?? 0 }}</em></span>
        </button>
      </div>
      <div class="tchips">
        <button
          v-for="type in TYPES"
          :key="type"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.type.includes(type), 'is-zero': !counts.type.get(type) }"
          :aria-pressed="filters.type.includes(type)"
          @click="toggleIn(filters.type, type)"
        >
          <span><JobIcon :type="type" />{{ m.jobs.types[type] }}<em>{{ counts.type.get(type) ?? 0 }}</em></span>
        </button>
      </div>
      <div class="hist__menus">
        <FilterMenu v-for="key in DEEP" :key="key" v-model="filters[key]" :label="m.jobs.filters[key]" :options="options[key]" />
      </div>

      <div v-if="hasFilters" class="hist__active">
        <button
          v-for="chip in activeChips"
          :key="chip.key + chip.value"
          class="chip chip--on"
          type="button"
          @click="toggleIn(filters[chip.key], chip.value)"
        >
          <small>{{ m.jobs.filters[chip.key] }}</small>{{ chip.value }}
          <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
        <button class="hist__clear" type="button" @click="clearFilters">{{ m.jobs.clear }}</button>
      </div>
    </div>

    <div ref="list" class="hist__list" @scroll.passive="scroll">
      <div v-if="filtered.length" class="hist__rows" :style="content">
      <JobRow
        v-for="{ job, y } in visible"
        :key="job.id"
        :style="{ top: y + 'px' }"
        :job="job"
        :open="expanded === job.id"
        @missing-image="warnMissing"
        @toggle="expanded = expanded === job.id ? null : job.id"
        @rerun="emit('rerun', job)"
        @filter="(key, value) => toggleIn(filters[key], value)"
      />
      </div>
      <!-- 一筆紀錄都沒有；有紀錄但都被篩掉：清除篩選 -->
      <EmptyState v-if="!history.length" compact :title="et.history.title" />
      <EmptyState v-else-if="!filtered.length" compact :title="m.jobs.empty">
        <button class="btn" type="button" @click="clearFilters"><span>{{ m.jobs.clear }}</span></button>
      </EmptyState>
    </div>
    <Teleport to="body">
      <Transition name="hist-toast">
        <p v-if="missingImage" class="hist__warning" role="status">{{ m.jobs.imageDeleted }}</p>
      </Transition>
    </Teleport>
  </section>
</template>

<style>
.hist {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* 內部元件依側邊欄寬度自行調整版面 */
  container: hist / inline-size;
}

.hist__warning {
  position: fixed;
  z-index: 99990;
  inset: auto auto max(32px, env(safe-area-inset-bottom)) 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  margin: 0;
  padding: 10px 18px;
  border-left: 3px solid var(--warn);
  background: var(--card);
  color: var(--text);
  box-shadow: var(--lift);
  pointer-events: none;
}
/* 精簡動態（含跟隨系統）時由 style.css 的全域規則縮短 */
.hist-toast-enter-active, .hist-toast-leave-active { transition: opacity var(--dur-base) ease }
.hist-toast-enter-from, .hist-toast-leave-to { opacity: 0 }


.hist__head {
  flex: none;
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 14px 10px 0 18px;
}

.hist__head h2 {
  font-size: 19px;
  font-weight: 900;
  white-space: nowrap;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.hist__head span {
  flex: 1;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.06em;
  white-space: nowrap;
  color: var(--text-3);
}

.hist__close {
  align-self: center;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.hist__close:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.hist__running {
  flex: none;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-inline-start: 3px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--card));
}
.hist__run-thumb { display: grid; place-items: center; height: 38px; color: var(--accent) }
.hist__run-thumb img { width: 100%; height: 100%; object-fit: contain }
.hist__run-name, .hist__run-status { display: grid; gap: 3px }
.hist__run-name > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.hist__run-status { justify-items: end }
.hist__running small { color: var(--text-2); font-variant-numeric: tabular-nums }

.hist__filters {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 18px 12px 22px;
  border-bottom: 1px solid var(--line-strong);
}

/* 下拉選單展開時以這一列為寬度基準，窄側邊欄也不會被裁掉 */
.hist__menus {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.hist__active {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding-top: 2px;
  margin-left: -4px;
}

.hist__clear {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.hist__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.hist__rows { position: relative }
.hist__rows > .jrow { position: absolute; left: 0; right: 0 }
.hist__list {
  overflow-anchor: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
