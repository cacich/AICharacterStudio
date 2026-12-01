<script setup lang="ts">
import { computed } from 'vue'
import { usePersisted } from '../../composables/usePersisted'
import { connection } from '../../data/connection'
import { HARDWARE } from '../../data/jobsStore'
import { messages } from '../../i18n'
import { text as connectionText } from '../../i18n/sections/connection'

const props = defineProps<{
  /** 近期使用率（百分比），由舊到新 */
  gpu: number[]
  vram: number[]
  ram: number[]
  counts: { running: number; queued: number; doneToday: number; failed: number }
}>()

const m = messages

// 固定在節點圖左下角，只記住展開或縮小
// 沒調整過的話，只有寬螢幕才預設展開：1366 這類寬度展開會蓋住節點圖左側，先收成一條
const ui = usePersisted('jobs-hw', { min: window.innerWidth < 1600 })

const last = (series: number[]) => series[series.length - 1] ?? 0
const gpuNow = computed(() => Math.round(last(props.gpu)))
const vramPct = computed(() => last(props.vram))
const ramPct = computed(() => last(props.ram))
const gb = (pct: number, total: number) => ((pct / 100) * total / 1024).toFixed(1)

/* 圓弧儀表：270° 的弧，從左下繞到右下 */
const R = 44
const CIRC = 2 * Math.PI * R
const ARC = CIRC * 0.75
const gpuDash = computed(() => `${(ARC * gpuNow.value) / 100} ${CIRC}`)

const SEGMENTS = 18
const filled = (pct: number) => Math.round((pct / 100) * SEGMENTS)

function sparkline(series: number[]) {
  const n = series.length
  return series
    .map((v, i) => `${((i / Math.max(1, n - 1)) * 100).toFixed(2)},${(33 - (Math.min(100, Math.max(0, v)) / 100) * 32).toFixed(2)}`)
    .join(' ')
}
const gpuLine = computed(() => sparkline(props.gpu))
const vramLine = computed(() => sparkline(props.vram))
</script>

<template>
  <section class="hw" :class="{ 'is-min': ui.min }" :aria-label="m.jobs.hwTitle">
    <header class="hw__head">
      <span class="hw__title">{{ m.jobs.hwTitle }}</span>

      <!-- 縮小時把重點讀數收進標題列 -->
      <span v-if="ui.min" class="hw__mini">
        <span>GPU <b>{{ gpuNow }}%</b></span>
        <span>VRAM <b>{{ gb(vramPct, HARDWARE.vramTotal) }}</b></span>
      </span>

      <button
        class="hw__toggle"
        type="button"
        :aria-label="ui.min ? m.jobs.expand : m.jobs.minimize"
        :title="ui.min ? m.jobs.expand : m.jobs.minimize"
        :aria-expanded="!ui.min"
        @click="ui.min = !ui.min"
      >
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
          <path v-if="ui.min" d="M2 2h8v8H2z" />
          <path v-else d="M2 9.5h8" />
        </svg>
      </button>
    </header>

    <div v-if="!ui.min" class="hw__body">
      <div class="hw__top">
        <!-- GPU 圓弧儀表 -->
        <div class="hw__gauge">
          <svg viewBox="0 0 110 110" aria-hidden="true">
            <circle class="hw__ticks" cx="55" cy="55" r="52" />
            <circle class="hw__track" cx="55" cy="55" :r="R" :stroke-dasharray="`${ARC} ${CIRC}`" />
            <circle class="hw__arc" cx="55" cy="55" :r="R" :stroke-dasharray="gpuDash" />
          </svg>
          <div class="hw__read">
            <b>{{ gpuNow }}</b>
            <span>GPU %</span>
          </div>
        </div>

        <!-- 記憶體：分段條 -->
        <div class="hw__mems">
          <div class="hw__mem">
            <div class="hw__memhead">
              <span>VRAM</span>
              <span><b>{{ gb(vramPct, HARDWARE.vramTotal) }}</b> / {{ (HARDWARE.vramTotal / 1024).toFixed(0) }} GB</span>
            </div>
            <div class="hw__segs"><i v-for="n in SEGMENTS" :key="n" :class="{ 'is-on': n <= filled(vramPct) }" /></div>
          </div>
          <div class="hw__mem">
            <div class="hw__memhead">
              <span>RAM</span>
              <span><b>{{ gb(ramPct, HARDWARE.ramTotal) }}</b> / {{ (HARDWARE.ramTotal / 1024).toFixed(0) }} GB</span>
            </div>
            <div class="hw__segs"><i v-for="n in SEGMENTS" :key="n" :class="{ 'is-on': n <= filled(ramPct) }" /></div>
          </div>
        </div>
      </div>

      <!-- 近期走勢：實線 GPU、虛線 VRAM -->
      <div class="hw__trend">
        <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
          <path class="hw__grid" d="M0 9h100M0 17h100M0 25h100" />
          <polygon :points="`0,34 ${gpuLine} 100,34`" />
          <polyline class="hw__l2" :points="vramLine" />
          <polyline :points="gpuLine" />
        </svg>
        <span class="hw__key"><i />GPU</span>
        <span class="hw__key hw__key--2"><i />VRAM</span>
      </div>

      <dl class="hw__counts">
        <div :class="{ 'is-live': counts.running }">
          <dd>{{ counts.running }}</dd>
          <dt>{{ m.jobs.counts.running }}</dt>
        </div>
        <div>
          <dd>{{ counts.queued }}</dd>
          <dt>{{ m.jobs.counts.queued }}</dt>
        </div>
        <div>
          <dd>{{ counts.doneToday }}</dd>
          <dt>{{ m.jobs.counts.doneToday }}</dt>
        </div>
        <div :class="{ 'is-bad': counts.failed }">
          <dd>{{ counts.failed }}</dd>
          <dt>{{ m.jobs.counts.failed }}</dt>
        </div>
      </dl>

      <footer class="hw__foot">
        <span class="hw__conn" :class="{ 'is-off': !connection.online }"><i />{{ connection.online ? m.jobs.connected : connectionText.offline }}</span>
        <a href="http://127.0.0.1:8189/" target="_blank" rel="noreferrer">
          {{ m.jobs.openComfy }}
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.4">
            <path d="M3 9l6-6M4.5 3H9v4.5" />
          </svg>
        </a>
      </footer>
    </div>
  </section>
</template>

<style>
/* 固定在節點圖的左下角 */
.hw {
  position: absolute;
  left: 14px;
  bottom: 14px;
  z-index: 3;
  width: 308px;
  max-width: calc(100% - 28px);
  max-height: calc(100% - 28px);
  overflow-y: auto;
  border: 1px solid var(--line-strong);
  background: color-mix(in srgb, var(--card) 90%, transparent);
  backdrop-filter: blur(14px);
  box-shadow: var(--lift);
  user-select: none;
}

.hw.is-min {
  width: auto;
}

/* 左上角的主色調切角 */
.hw::before {
  content: '';
  position: absolute;
  left: -1px;
  top: -1px;
  width: 26px;
  height: 3px;
  background: var(--accent);
}

.hw__head {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 6px 0 14px;
}

.hw:not(.is-min) .hw__head {
  border-bottom: 1px solid var(--line);
}

.hw__title {
  flex: 1;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.hw__mini {
  display: flex;
  gap: 12px;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.08em;
  white-space: nowrap;
  color: var(--text-3);
}

.hw__mini b {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.hw__toggle {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.hw__toggle:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.hw__top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 14px 10px;
}

/* ---------- 圓弧儀表 ---------- */
.hw__gauge {
  position: relative;
  flex: none;
  width: 108px;
  height: 108px;
}

.hw__gauge svg {
  width: 100%;
  height: 100%;
  rotate: 135deg;
}

.hw__gauge circle {
  fill: none;
}

.hw__ticks {
  stroke: var(--line-strong);
  stroke-width: 3;
  stroke-dasharray: 1 7.17;
}

.hw__track {
  stroke: var(--line);
  stroke-width: 7;
}

.hw__arc {
  stroke: var(--accent);
  stroke-width: 7;
  transition: stroke-dasharray 0.5s linear;
}

.hw__read {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-family: var(--font-display);
}

.hw__read b {
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.hw__read span {
  margin-top: 2px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--text-3);
}

/* ---------- 記憶體 ---------- */
.hw__mems {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.hw__memhead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.08em;
  white-space: nowrap;
  color: var(--text-3);
}

.hw__memhead span:first-child {
  font-weight: 600;
  letter-spacing: 0.18em;
}

.hw__memhead b {
  font-size: 17px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.hw__segs {
  display: flex;
  gap: 2px;
  height: 10px;
  margin-top: 5px;
  padding: 0 1px;
}

.hw__segs i {
  flex: 1;
  background: var(--line);
  transform: skewX(-10deg);
  transition: background-color 0.3s;
}

.hw__segs i.is-on {
  background: var(--accent);
}

/* ---------- 走勢 ---------- */
.hw__trend {
  position: relative;
  height: 46px;
  margin: 0 14px;
  border: 1px solid var(--line);
}

.hw__trend svg {
  display: block;
  width: 100%;
  height: 100%;
}

.hw__grid {
  stroke: var(--line);
  vector-effect: non-scaling-stroke;
}

.hw__trend polygon {
  fill: color-mix(in srgb, var(--accent) 12%, transparent);
}

.hw__trend polyline {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}

.hw__trend .hw__l2 {
  stroke: var(--text-2);
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}

.hw__key {
  position: absolute;
  right: 6px;
  top: 3px;
  display: flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-display);
  font-size: 9.5px;
  letter-spacing: 0.1em;
  color: var(--text-3);
}

.hw__key i {
  width: 10px;
  height: 2px;
  background: var(--accent);
}

.hw__key--2 {
  right: 46px;
}

.hw__key--2 i {
  background: repeating-linear-gradient(90deg, var(--text-2) 0 3px, transparent 3px 5px);
}

/* ---------- 任務數 ---------- */
.hw__counts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 12px 14px 0;
  border: 1px solid var(--line);
}

.hw__counts > div {
  padding: 6px 8px 7px;
  border-right: 1px solid var(--line);
}

.hw__counts > div:last-child {
  border-right: 0;
}

.hw__counts dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.hw__counts dt {
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.hw__counts .is-live dd {
  color: var(--accent);
}

.hw__counts .is-bad dd {
  color: var(--bad);
}

.hw__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px 12px;
  font-size: 12px;
  color: var(--text-2);
}

.hw__conn {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  white-space: nowrap;
}

.hw__conn i {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ok);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 22%, transparent);
}

/* 與工作站斷線：和頂列下方的斷線橫條同一個狀態 */
.hw__conn.is-off {
  font-weight: 700;
  color: var(--bad);
}

.hw__conn.is-off i {
  background: var(--bad);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 22%, transparent);
}

.hw__foot a {
  display: flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  color: var(--text);
  transition: color 0.2s;
}

.hw__foot a:hover {
  color: var(--accent);
}
</style>
