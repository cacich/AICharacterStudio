<script setup lang="ts">
import {live} from '../data/workstation'
import {jobAction,jobPreviewUrl} from '../data/production'
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import HistoryPanel from '../components/jobs/HistoryPanel.vue'
import HwWindow from '../components/jobs/HwWindow.vue'
import JobIcon from '../components/jobs/JobIcon.vue'
import NodeGraph from '../components/jobs/NodeGraph.vue'
import { clock, swatch } from '../components/jobs/format'
import { usePersisted } from '../composables/usePersisted'
import { goTo, resetSubBar, route, subBar, travel } from '../composables/subRoute'
import { text as et } from '../i18n/sections/empty'
import { escapeOwnedByOverlay } from '../composables/escape'
import { genPrefs, useGenerateStore } from '../data/generateStore'
import { text as generateText } from '../i18n/sections/generate'
import { useJobsStore } from '../data/jobsStore'
import { clearDownloads, downloadTasks, downloadView, formatBytes, isActive, type DownloadTask } from '../data/downloadTasks'
import { handoff } from '../data/handoff'
import DownloadProgress from '../shared/components/DownloadProgress.vue'
import { text as dt } from '../i18n/sections/downloads'
import { messages } from '../i18n'

const m = messages
const { state, counts, start, stop, stopRunning, cancelQueued, rerun } = useJobsStore()

const generation = useGenerateStore()
watchEffect(() => {
  const [feature, origin, sessionId] = route.parts
  if (feature !== 'jobs' || origin !== 'from-generate') {
    resetSubBar()
    return
  }
  subBar.backLabel = generateText.value.side.queue.back
  subBar.back = () => {
    const session = generation.state.sessions.find(item => item.id === sessionId)
    generation.openSession(session?.id ?? null)
    genPrefs.way = 'ai'
    goTo('generate')
  }
})

/* ---------- 正在執行 ---------- */
const run = computed(() => state.running)
const previewUrl = computed(() => live && run.value?.type === 'generate' ? jobPreviewUrl(run.value.id) : undefined)
const progress = computed(() => (run.value ? run.value.step / run.value.total : 0))
// 步數少時一步一格，步數多（訓練）時固定 40 格
const segCount = computed(() => Math.min(run.value?.total ?? 0, 40))
const segFilled = computed(() => Math.round(progress.value * segCount.value))
const eta = computed(() => {
  const r = run.value
  return r && r.step > 0 ? (r.elapsed / r.step) * (r.total - r.step) : null
})

const ckptSent = ref(false)
async function saveCheckpoint() {
  if(live&&run.value)await jobAction("checkpoint",run.value.id)
  ckptSent.value = true
  setTimeout(() => (ckptSent.value = false), 2200)
}

/* ---------- 參考資源的下載：有紀錄才出現 ---------- */
const finishedDownloads = computed(() => downloadTasks.value.some((task) => !isActive(task)))
const clearing = ref(false)
async function clearFinished() {
  clearing.value = true
  try { await clearDownloads() } finally { clearing.value = false }
}
const badge = (task: DownloadTask) => task.status === 'done' ? 'is-done' : task.status === 'failed' || task.status === 'interrupted' ? 'is-failed' : 'is-queued'
/** 沒下載完的：停在多少 */
function amount(task: DownloadTask) {
  const view = downloadView(task)
  return view.total ? dt.value.of(view.received, view.total) : view.received
}
/** 來源只顯示主機名稱，完整的來源頁放在提示裡 */
function sourceLabel(task: DownloadTask) {
  try { return new URL(task.source).host } catch { return task.source || task.file }
}
const sourceTitle = (task: DownloadTask) => [task.target, task.source].filter(Boolean).join(String.fromCharCode(10))
/** 參考圖 ID 是相對路徑；列上只顯示檔名 */
const artLabel = (task: DownloadTask) => task.art.split('/').pop() || task.art
function openReference(task: DownloadTask) {
  handoff.referencesArt = task.art
  travel(['references'], m.value.features.jobs.title)
}

/* ---------- 歷史紀錄側邊欄：開關與寬度 ---------- */
const DEFAULT_WIDTH = 380
const MIN_WIDTH = 300
const ui = usePersisted('jobs-layout', { historyOpen: true, historyWidth: DEFAULT_WIDTH })

const root = ref<HTMLElement>()
const rootWidth = ref(0)
const resizing = ref(false)

// 側邊欄最多佔七成，主畫面永遠留得住
const sideWidth = computed(() => Math.max(MIN_WIDTH, Math.min(ui.historyWidth, rootWidth.value * 0.7 || ui.historyWidth)))

/**
 * 沒有任務在跑時主區只有一句提示，把寬度讓給歷史紀錄：最近的任務直接以寬版列出，不必擠在側欄裡看。
 * 任務開始後側欄縮回使用者設定的寬度，主區顯示節點圖。
 */
const idleWide = computed(() => !run.value && ui.historyOpen && state.history.length > 0 && rootWidth.value > 720)
const shownWidth = computed(() =>
  idleWide.value ? Math.max(sideWidth.value, rootWidth.value - Math.min(460, Math.max(340, rootWidth.value * 0.34))) : sideWidth.value,
)

function onGripDown(e: PointerEvent) {
  if (e.button !== 0) return
  resizing.value = true
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onGripMove(e: PointerEvent) {
  if (!resizing.value || !root.value) return
  const rect = root.value.getBoundingClientRect()
  ui.historyWidth = Math.round(Math.max(MIN_WIDTH, Math.min(rect.right - e.clientX, rect.width * 0.7)))
}

function onGripKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  e.stopPropagation()
  ui.historyWidth = sideWidth.value + (e.key === 'ArrowLeft' ? 24 : -24)
}

/* ---------- Esc：收起展開的歷史列 ---------- */
const historyPanel = ref<InstanceType<typeof HistoryPanel>>()

function onKeydown(e: KeyboardEvent) {
  // 彈窗、展開的下拉選單與輸入欄位會自己處理 Esc
  if (escapeOwnedByOverlay(e) || e.key !== 'Escape') return
  if ((e.target as Element | null)?.closest?.('.output-viewer, .fmenu.is-open')) return
  if (document.querySelector('.shell.is-muted')) return
  if (historyPanel.value?.dismiss()) e.stopImmediatePropagation()
}

let ro: ResizeObserver | undefined

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  start()
  ro = new ResizeObserver(() => (rootWidth.value = root.value?.clientWidth ?? 0))
  ro.observe(root.value!)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  resetSubBar()
  stop()
  ro?.disconnect()
})
</script>

<template>
  <!-- 頂列右側：開關歷史紀錄 -->
  <Teleport defer to="#sub-bar-tools">
    <button
      class="btn"
      type="button"
      :class="{ 'btn--solid': ui.historyOpen }"
      :aria-pressed="ui.historyOpen"
      @click="ui.historyOpen = !ui.historyOpen"
    >
      <span>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M2.5 8a5.5 5.5 0 1 0 1.8-4.1M2.5 2.5v2h2M8 5v3.2l2 1.3" />
        </svg>
        {{ m.jobs.historyTitle }}
        <b class="jobs__badge">{{ state.history.length }}</b>
      </span>
    </button>
  </Teleport>

  <div ref="root" class="jobs" :class="{ 'is-resizing': resizing }">
    <div class="jobs__main">
      <!-- 正在執行的任務 -->
      <section v-if="run" class="jobbar reveal" style="--i: 2">
        <div class="jobbar__thumb" :class="{ 'is-live': live }" :style="{ '--hue': run.hue, '--p': progress }">
          <img v-if="previewUrl" data-image-zoom :src="previewUrl" :alt="m.jobs.preview" />
          <span v-else-if="live && run.type === 'generate'">{{ m.jobs.waitPreview }}</span>
          <i v-else-if="!live && !run.train" />
          <JobIcon v-else :type="run.type" />
        </div>

        <div class="jobbar__info">
          <p class="jobbar__kind">
            <span class="badge is-running"><i />{{ m.jobs.status.running }}</span>
            <JobIcon :type="run.type" />{{ m.jobs.types[run.type] }} · {{ run.mode }}
          </p>
          <h2 class="jobbar__name">{{ run.character }}</h2>
          <p class="jobbar__meta">{{ run.model }}<i />{{ run.workflow }}</p>
          <div v-if="run.loras.length" class="jobbar__loras">
            <span v-for="lora in run.loras" :key="lora.name" class="chip">{{ lora.name }} <em>{{ lora.weight }}</em></span>
          </div>
        </div>

        <div class="jobbar__prog">
          <div class="jobbar__steps">
            <b>{{ m.jobs.steps(run.step, run.total) }}</b>
            <span>{{ Math.round(progress * 100) }}%</span>
          </div>
          <div class="segbar" role="progressbar" :aria-valuenow="run.step" aria-valuemin="0" :aria-valuemax="run.total">
            <i v-for="n in segCount" :key="n" :class="{ 'is-on': n <= segFilled }" />
          </div>
          <dl class="jobbar__stats">
            <div>
              <dt>{{ m.jobs.elapsed }}</dt>
              <dd>{{ clock(run.elapsed) }}</dd>
            </div>
            <div>
              <dt>{{ m.jobs.eta }}</dt>
              <dd>{{ eta === null ? '—' : clock(eta) }}</dd>
            </div>
            <template v-if="run.train">
              <div>
                <dt>Epoch</dt>
                <dd>{{ run.train.epoch }} / {{ run.train.epochs }}</dd>
              </div>
              <div>
                <dt>LR</dt>
                <dd>{{ run.train.lr }}</dd>
              </div>
            </template>
          </dl>
        </div>

        <div class="jobbar__actions">
          <button class="btn btn--danger" type="button" @click="stopRunning"><span>{{ m.jobs.stop }}</span></button>
          <button v-if="run.type === 'train'" class="btn" type="button" :disabled="ckptSent" @click="saveCheckpoint">
            <span>{{ ckptSent ? m.jobs.ckptSent : m.jobs.saveCkpt }}</span>
          </button>
        </div>
      </section>

      <!-- 參考資源的模型與 LoRA 下載：不經任務佇列，和生成同時進行 -->
      <section v-if="downloadTasks.length" class="dlbar reveal" style="--i: 3" :aria-label="dt.title">
        <header class="dlbar__head">
          <span>{{ dt.title }}</span>
          <b>{{ downloadTasks.length }}</b>
          <button v-if="finishedDownloads" class="btn dlbar__clear" type="button" :disabled="clearing" @click="clearFinished"><span>{{ dt.clear }}</span></button>
        </header>
        <ol class="dlbar__list">
          <li v-for="task in downloadTasks" :key="task.id" class="dlitem" :class="'is-' + task.status">
            <span class="chip dlitem__kind">{{ dt.resource[task.resource] }}</span>
            <div class="dlitem__text">
              <b :title="task.name">{{ task.name }}</b>
              <small :title="sourceTitle(task)">{{ sourceLabel(task) }}</small>
            </div>
            <div class="dlitem__state">
              <DownloadProgress v-if="isActive(task)" :task="task" />
              <template v-else>
                <p class="dlitem__result">
                  <span class="badge" :class="badge(task)"><i />{{ dt.status[task.status] }}</span>
                  <span v-if="task.status === 'done'">{{ dt.size(formatBytes(task.received)) }}</span>
                  <span v-else-if="task.received">{{ amount(task) }}</span>
                </p>
                <small v-if="task.status === 'failed' && task.error" class="dlitem__error">{{ task.error }}</small>
                <small v-else-if="task.status === 'interrupted'" class="dlitem__error">{{ dt.interruptedNote }}</small>
              </template>
            </div>
            <button class="dlitem__link" type="button" :title="task.art" @click="openReference(task)">
              <span>{{ dt.openReference }}</span><small>{{ artLabel(task) }}</small>
            </button>
          </li>
        </ol>
      </section>

      <!-- 節點圖 -->
      <div class="jobs__canvas reveal" style="--i: 4">
        <NodeGraph v-if="run && (!live||run.nodes.length)" :preview-url="previewUrl" :nodes="run.nodes" :links="run.links" :hue="run.hue" :loss="run.train?.loss" />
        <div v-else-if="run" class="jobs__idle"><h2>{{ run.workflow }}</h2><progress :max="run.total || 1" :value="run.step"></progress><p v-if="run.train?.loss.length">Loss {{ run.train.loss.at(-1) }}</p></div><div v-else class="jobs__idle">
          <p class="eyebrow"><i />{{ m.jobs.now }}</p>
          <h2>{{ m.jobs.idle }}</h2>
          <p>{{ m.jobs.idleHint }}</p>
          <!-- 文案提到的兩個去處：送新任務、從歷史紀錄重現 -->
          <div class="jobs__idleacts">
            <button class="btn btn--solid" type="button" @click="travel(['generate'], m.features.jobs.title)"><span>{{ et.goGenerate }}</span></button>
            <button v-if="!ui.historyOpen" class="btn" type="button" @click="ui.historyOpen = true"><span>{{ et.jobs.history }}</span></button>
          </div>
        </div>

        <!-- 系統監控：固定在節點圖左下角，可縮小 -->
        <HwWindow :gpu="state.hw.gpu" :vram="state.hw.vram" :ram="state.hw.ram" :counts="counts" />
      </div>

      <!-- 等待中 -->
      <section class="queuebar reveal" style="--i: 5">
        <header class="queuebar__head">
          <span>{{ m.jobs.queueTitle }}</span>
          <b>{{ state.queue.length }}</b>
        </header>
        <TransitionGroup v-if="state.queue.length" name="qitem" tag="ol" class="queuebar__list">
          <li v-for="(job, i) in state.queue" :key="job.id" class="qitem">
            <span class="qitem__no">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="qitem__thumb" :style="{ background: swatch(job.hue) }"><JobIcon :type="job.type" /></span>
            <span class="qitem__text">
              <b>{{ job.character }}</b>
              <small>{{ m.jobs.types[job.type] }} · {{ job.model }}</small>
            </span>
            <button class="qitem__x" type="button" :aria-label="m.jobs.cancel" :title="m.jobs.cancel" @click="cancelQueued(job.id)">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
              </svg>
            </button>
          </li>
        </TransitionGroup>
        <p v-else class="queuebar__empty">{{ m.jobs.queueEmpty }}</p>
      </section>
    </div>

    <!-- 歷史紀錄側邊欄 -->
    <aside
      class="jobs__side"
      :class="{ 'is-closed': !ui.historyOpen }"
      :style="{ width: ui.historyOpen ? `${shownWidth}px` : '0px' }"
      :inert="!ui.historyOpen || undefined"
    >
      <div
        v-show="!idleWide"
        class="jobs__grip"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="m.jobs.resize"
        :title="m.jobs.resize"
        @pointerdown="onGripDown"
        @pointermove="onGripMove"
        @pointerup="resizing = false"
        @pointercancel="resizing = false"
        @dblclick="ui.historyWidth = DEFAULT_WIDTH"
        @keydown="onGripKey"
      />
      <div class="jobs__sideinner" :style="{ width: `${shownWidth}px` }">
        <HistoryPanel ref="historyPanel" :running="run" :preview-url="previewUrl" :history="state.history" @rerun="rerun" @close="ui.historyOpen = false" />
      </div>
    </aside>
  </div>
</template>

<style>
.jobs {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

.jobs__badge {
  min-width: 20px;
  padding: 0 5px;
  font-family: var(--font-display);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
  border: 1px solid currentColor;
  opacity: 0.8;
}

.jobs__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* ---------- 正在執行的任務 ---------- */
.jobbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 22px;
  padding: 14px 20px 14px var(--gutter);
  border-bottom: 1px solid var(--line);
  background: var(--card);
}

/* 採樣預覽的示意：隨進度由模糊變清晰 */
.jobbar__thumb {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  overflow: hidden;
  color: #fff;
  background: hsl(var(--hue) 34% 26%);
  transform: skewX(-10deg);
}

.jobbar__thumb > i {
  position: absolute;
  inset: -20%;
  background:
    radial-gradient(circle at 34% 30%, hsl(var(--hue) 85% 74%), transparent 42%),
    radial-gradient(circle at 68% 66%, hsl(calc(var(--hue) + 70) 70% 58%), transparent 48%),
    linear-gradient(160deg, hsl(calc(var(--hue) - 30) 50% 30%), hsl(calc(var(--hue) + 20) 45% 12%));
  filter: blur(calc((1 - var(--p)) * 12px + 2px)) saturate(calc(0.5 + var(--p) * 0.7));
  transition: filter 0.5s linear;
}

.jobbar__thumb.is-live { color: var(--text-2); background: var(--bg); border: 1px solid var(--line-strong) }
/* 圖鋪滿斜框：反向擺正後左右要多出一段才蓋得到斜邊的角 */
.jobbar__thumb img { width: 136%; max-width: none; height: 100%; object-fit: cover; transform: skewX(10deg) }
.jobbar__thumb span { padding: 4px; font-size: 12px; text-align: center; transform: skewX(10deg) }

.jobbar__thumb .job-icon {
  width: 26px;
  height: 26px;
  transform: skewX(10deg);
}

.jobbar__info {
  flex: 1 1 220px;
  min-width: 0;
}

.jobbar__kind {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--accent);
}

.jobbar__kind .badge {
  margin-right: 4px;
  font-family: var(--font-sans);
  font-weight: 400;
  letter-spacing: 0;
}

.jobbar__name {
  margin-top: 3px;
  overflow: hidden;
  font-size: clamp(20px, 2vw, 26px);
  font-weight: 900;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.jobbar__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  font-size: 13px;
  color: var(--text-2);
}

.jobbar__meta i {
  width: 1px;
  height: 11px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.jobbar__loras {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
}

.jobbar__prog {
  flex: 1 1 260px;
  min-width: 0;
}

.jobbar__steps {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-family: var(--font-display);
  font-variant-numeric: tabular-nums;
}

.jobbar__steps b {
  font-size: 13px;
  font-weight: 600;
}

.jobbar__steps span {
  font-size: 28px;
  font-weight: 700;
  line-height: 1;
  color: var(--accent);
}

/* 斜向分段進度條 */
.segbar {
  display: flex;
  gap: 3px;
  height: 12px;
  margin-top: 7px;
  padding: 0 2px;
}

.segbar i {
  flex: 1;
  background: var(--line);
  transform: skewX(-10deg);
  transition: background-color 0.3s;
}

.segbar i.is-on {
  background: var(--accent);
}

.jobbar__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 22px;
  margin: 9px 0 0;
}

.jobbar__stats > div {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.jobbar__stats dt {
  font-size: 12px;
  color: var(--text-3);
}

.jobbar__stats dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.jobbar__actions {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 0 4px;
}

/* ---------- 下載 ---------- */
.dlbar {
  flex: none;
  display: flex;
  flex-direction: column;
  max-height: 42%;
  min-height: 0;
  border-bottom: 1px solid var(--line);
  background: var(--card);
}

.dlbar__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 20px 8px var(--gutter);
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  font-weight: 700;
}

.dlbar__head b {
  font-family: var(--font-display);
  font-size: 18px;
  color: var(--accent);
}

.dlbar__clear {
  height: 28px;
  margin-left: auto;
  font-weight: 400;
}

.dlbar__list {
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.dlitem {
  display: grid;
  grid-template-columns: auto minmax(140px, 1fr) minmax(220px, 1.6fr) minmax(0, auto);
  align-items: center;
  gap: 8px 16px;
  padding: 9px 20px 9px var(--gutter);
  border-bottom: 1px solid var(--line);
}

.dlitem:last-child {
  border-bottom: 0;
}

.dlitem__kind {
  transform: skewX(-10deg);
}

.dlitem__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dlitem__text b,
.dlitem__text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dlitem__text b {
  font-size: 13px;
}

.dlitem__text small {
  font-size: 11.5px;
  color: var(--text-3);
}

.dlitem__state {
  min-width: 0;
}

.dlitem__result {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin: 0;
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.dlitem__error {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--bad);
  overflow-wrap: anywhere;
}

.dlitem__link {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 0;
  max-width: 220px;
  font-size: 12px;
  color: var(--accent);
  text-align: right;
}

.dlitem__link small {
  max-width: 100%;
  overflow: hidden;
  font-size: 11px;
  color: var(--text-3);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dlitem__link:hover span {
  text-decoration: underline;
}

@media (max-width: 900px) {
  .dlitem {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .dlitem__state,
  .dlitem__link {
    grid-column: 1 / -1;
  }

  .dlitem__link {
    align-items: flex-start;
    max-width: none;
    text-align: left;
  }
}

/* ---------- 節點圖 ---------- */
.jobs__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
}

.jobs__idle {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  text-align: center;
  background-image: radial-gradient(circle, var(--line-strong) 1px, transparent 1.4px);
  background-size: 26px 26px;
}

.jobs__idle h2 {
  font-size: 24px;
  font-weight: 900;
  transform: skewX(-10deg);
}

.jobs__idle p:last-of-type {
  font-size: 13px;
  color: var(--text-2);
}

.jobs__idleacts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 10px;
}

/* ---------- 等待中 ---------- */
.queuebar {
  flex: none;
  display: flex;
  align-items: stretch;
  height: 62px;
  border-top: 1px solid var(--line);
  background: var(--card);
}

.queuebar__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px 0 var(--gutter);
  border-right: 1px solid var(--line);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.queuebar__head b {
  font-family: var(--font-display);
  font-size: 20px;
  color: var(--warn);
}

.queuebar__list {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  margin: 0;
  padding: 0;
  overflow-x: auto;
  overflow-y: hidden;
  list-style: none;
  scrollbar-width: none;
}

.qitem {
  flex: none;
  display: grid;
  grid-template-columns: auto 32px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 9px;
  width: 238px;
  padding: 0 8px 0 14px;
  border-right: 1px solid var(--line);
}

.qitem__no {
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
}

.qitem__thumb {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: #fff;
  transform: skewX(-10deg);
}

.qitem__thumb .job-icon {
  transform: skewX(10deg);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));
}

.qitem__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.qitem__text b,
.qitem__text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.qitem__text b {
  font-size: 13px;
}

.qitem__text small {
  font-size: 11.5px;
  color: var(--text-3);
}

.qitem__x {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  color: var(--text-3);
  transition:
    color 0.15s,
    background-color 0.15s;
}

.qitem__x:hover {
  color: #fff;
  background: var(--bad);
}

.qitem-move,
.qitem-enter-active,
.qitem-leave-active {
  transition:
    transform 0.4s var(--ease-out),
    opacity 0.3s;
}

.qitem-enter-from,
.qitem-leave-to {
  opacity: 0;
  transform: translateY(14px);
}

.qitem-leave-active {
  position: absolute;
}

.queuebar__empty {
  display: flex;
  align-items: center;
  padding: 0 18px;
  font-size: 13px;
  color: var(--text-3);
}

/* ---------- 歷史紀錄側邊欄 ---------- */
.jobs__side {
  position: relative;
  flex: none;
  overflow: hidden;
  border-left: 1px solid var(--line-strong);
  background: var(--card);
  transition: width 0.4s var(--ease-out);
}

.jobs__side.is-closed {
  border-left-width: 0;
}

/* 拖曳時寬度要即時跟手 */
.jobs.is-resizing .jobs__side {
  transition: none;
}

.jobs.is-resizing {
  cursor: col-resize;
  user-select: none;
}

.jobs__sideinner {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
}

/* 調整寬度的把手：貼在側邊欄左緣 */
.jobs__grip {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 3;
  width: 9px;
  cursor: col-resize;
  touch-action: none;
}

.jobs__grip::after {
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

.jobs__grip:hover::after,
.jobs__grip:focus-visible::after,
.jobs.is-resizing .jobs__grip::after {
  opacity: 1;
}

.jobs__grip:focus-visible {
  outline: none;
}

@media (max-width: 720px) {
  /* 窄畫面：側邊欄改為蓋在主畫面上 */
  .jobs__side {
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
