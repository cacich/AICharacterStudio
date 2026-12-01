<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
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

/** 任務是否通過篩選；skip 可略過其中一個面向 */
function passes(job: Job, skip?: FilterKey) {
  return KEYS.every((key) => {
    const chosen: string[] = filters[key]
    return key === skip || !chosen.length || pick[key](job).some((v) => chosen.includes(v))
  })
}

const filtered = computed(() => props.history.filter((job) => passes(job)))

/**
 * 某個面向各選項的數量：套用「其他」面向的條件後再統計，
 * 所以先選了角色，模型選單上的數字就是該角色用過各模型的任務數。
 */
function facet(key: FilterKey) {
  const tally = new Map<string, number>()
  for (const job of props.history) {
    if (!passes(job, key)) continue
    for (const v of pick[key](job)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  return tally
}

const counts = computed(() => ({ status: facet('status'), type: facet('type') }))

const options = computed(() => {
  const out = {} as Record<DeepKey, { value: string; count: number }[]>
  for (const key of DEEP) {
    const tally = facet(key)
    // 全部出現過的值都列出來；目前條件下沒有的顯示 0
    const all = new Set(props.history.flatMap((job) => pick[key](job)))
    out[key] = [...all]
      .map((value) => ({ value, count: tally.get(value) ?? 0 }))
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

    <div class="hist__list">
      <JobRow
        v-for="job in filtered"
        :key="job.id"
        :job="job"
        :open="expanded === job.id"
        @missing-image="warnMissing"
        @toggle="expanded = expanded === job.id ? null : job.id"
        @rerun="emit('rerun', job)"
        @filter="(key, value) => toggleIn(filters[key], value)"
      />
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

.hist__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
