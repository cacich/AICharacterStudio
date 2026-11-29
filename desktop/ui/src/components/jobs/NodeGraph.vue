<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { PIN_COLORS, graphColumns, type JobLink, type JobNode, type PinType } from '../../data/jobGraph'
import { messages } from '../../i18n'

const props = defineProps<{
  nodes: JobNode[]
  links: JobLink[]
  /** 採樣預覽示意色塊的色相 */
  hue: number
  /** 訓練節點內嵌的 Loss 走勢 */
  previewUrl?:string
  loss?: number[]
  /** 靜態檢視（參考資源的流程圖）：不顯示執行狀態，預設顯示整張圖 */
  static?: boolean
}>()

const m = messages

/* ---------- 版面：依連線自動分欄 ---------- */
const W = 218
const GAP_X = 66
const GAP_Y = 22
const HEAD = 30
const PAD = 8
const ROW = 22
const WIDGET = 19
const BAR = 20
const PREVIEW = 118

function heightOf(n: JobNode) {
  const rows = Math.max(n.inputs.length, n.outputs.length)
  return (
    HEAD +
    PAD +
    rows * ROW +
    (n.widgets.length ? n.widgets.length * WIDGET + 6 : 0) +
    (n.max > 1 ? BAR : 0) +
    (n.preview ? PREVIEW + 8 : 0) +
    PAD
  )
}

interface Box {
  x: number
  y: number
  h: number
}

const layout = computed(() => {
  const columns = graphColumns(props.nodes, props.links)

  const heights = columns.map((list) => list.reduce((sum, n) => sum + heightOf(n), 0) + GAP_Y * (list.length - 1))
  const height = Math.max(0, ...heights)
  const boxes = new Map<string, Box>()
  columns.forEach((list, c) => {
    let y = (height - heights[c]) / 2
    for (const n of list) {
      const h = heightOf(n)
      boxes.set(n.id, { x: c * (W + GAP_X), y, h })
      y += h + GAP_Y
    }
  })
  return { boxes, width: Math.max(W, columns.length * (W + GAP_X) - GAP_X), height }
})

const pinY = (box: Box, index: number) => box.y + HEAD + PAD + index * ROW + ROW / 2

/* ---------- 連線 ---------- */
type WireState = 'idle' | 'ready' | 'flow' | 'done'

const wires = computed(() =>
  props.links.flatMap((link, i) => {
    const a = layout.value.boxes.get(link.from)
    const b = layout.value.boxes.get(link.to)
    const src = props.nodes.find((n) => n.id === link.from)
    const dst = props.nodes.find((n) => n.id === link.to)
    if (!a || !b || !src || !dst) return []
    const x1 = a.x + W
    const y1 = pinY(a, link.out)
    const x2 = b.x
    const y2 = pinY(b, link.in)
    const bend = Math.max(36, Math.abs(x2 - x1) / 2)
    const sent = src.state === 'done' || src.state === 'cached'
    // 上游有資料、下游正在執行＝資料正在傳輸
    const state: WireState = !sent ? 'idle' : dst.state === 'running' ? 'flow' : dst.state === 'done' ? 'done' : 'ready'
    return [{ key: i, d: `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`, state, color: PIN_COLORS[link.type] }]
  }),
)

/** 輸入接點是否已收到資料 */
function inputLit(node: JobNode, index: number) {
  const link = props.links.find((l) => l.to === node.id && l.in === index)
  const src = link && props.nodes.find((n) => n.id === link.from)
  return !!src && (src.state === 'done' || src.state === 'cached')
}

const outputLit = (node: JobNode) => node.state === 'done' || node.state === 'cached'

const usedTypes = computed(() => [...new Set(props.links.map((l) => l.type))] as PinType[])
const doneCount = computed(() => props.nodes.filter((n) => n.state === 'done' || n.state === 'cached').length)

const lossLine = computed(() => {
  const loss = props.loss ?? []
  if (loss.length < 2) return ''
  const max = Math.max(...loss)
  const span = max - Math.min(...loss) || 1
  return loss.map((v, i) => `${((i / (loss.length - 1)) * 100).toFixed(1)},${(4 + ((max - v) / span) * 52).toFixed(1)}`).join(' ')
})

/* ---------- 視角：平移、縮放、跟隨 ---------- */
const host = ref<HTMLElement>()
const size = reactive({ w: 0, h: 0 })
const view = reactive({ x: 0, y: 0, k: 1 })
const follow = ref(true)
const gliding = ref(false)
let glideTimer = 0

const MIN_K = 0.2
const MAX_K = 1.6
/** 靜態檢視預設的縮放：節點上的字要看得清楚 */
const READABLE = 0.62
/** 靜態檢視時，版面變動後要維持的視角；使用者自己移動過就不再自動調整 */
let auto: 'home' | 'fit' | null = 'home'

function glide() {
  gliding.value = true
  window.clearTimeout(glideTimer)
  glideTimer = window.setTimeout(() => (gliding.value = false), 650)
}

/** 顯示整張圖 */
function fit() {
  follow.value = false
  auto = 'fit'
  const { width, height } = layout.value
  const k = Math.min(1, Math.max(MIN_K, Math.min((size.w - 56) / width, (size.h - 72) / height)))
  view.k = k
  view.x = (size.w - width * k) / 2
  view.y = (size.h - height * k) / 2
  glide()
}

/** 靜態檢視的起始視角：整張圖放得下就全部顯示，放不下就維持看得清楚的大小、從最左邊開始 */
function home() {
  if (!size.w) return
  const { width, height } = layout.value
  if (Math.min((size.w - 56) / width, (size.h - 72) / height) >= READABLE) {
    fit()
  } else {
    follow.value = false
    const k = Math.max(MIN_K, Math.min(READABLE, (size.h - 72) / height))
    view.k = k
    view.x = 26
    view.y = (size.h - height * k) / 2 + 10
    glide()
  }
  auto = 'home'
}

/** 把指定節點帶到畫面中央偏右，左邊留出上游節點 */
function focus(id: string) {
  const box = layout.value.boxes.get(id)
  if (!box || !size.w) return
  const k = Math.min(0.92, Math.max(MIN_K, (size.h - 40) / box.h))
  view.k = k
  view.x = size.w * 0.56 - (box.x + W / 2) * k
  view.y = size.h / 2 - (box.y + box.h / 2) * k
  glide()
}

const runningId = computed(() => props.nodes.find((n) => n.state === 'running')?.id ?? null)

function track() {
  if (!follow.value) return
  const id = runningId.value ?? props.nodes[props.nodes.length - 1]?.id
  if (id) focus(id)
}

function toggleFollow() {
  follow.value = !follow.value
  track()
}

function zoomBy(factor: number, cx = size.w / 2, cy = size.h / 2) {
  auto = null
  const k = Math.min(MAX_K, Math.max(MIN_K, view.k * factor))
  view.x = cx - (cx - view.x) * (k / view.k)
  view.y = cy - (cy - view.y) * (k / view.k)
  view.k = k
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  follow.value = false
  const rect = host.value!.getBoundingClientRect()
  zoomBy(Math.exp(-e.deltaY * 0.0016), e.clientX - rect.left, e.clientY - rect.top)
}

let drag: { x: number; y: number; vx: number; vy: number } | null = null
const dragging = ref(false)

function onDown(e: PointerEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('.bp__tools')) return
  drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
  host.value!.setPointerCapture(e.pointerId)
}

function onMove(e: PointerEvent) {
  if (!drag) return
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (!dragging.value && Math.hypot(dx, dy) < 4) return
  dragging.value = true
  follow.value = false
  auto = null
  view.x = drag.vx + dx
  view.y = drag.vy + dy
}

function onUp() {
  drag = null
  dragging.value = false
}

// 換了任務就重新跟隨；執行到下一個節點時跟過去
watch(() => props.nodes, () => {
  if (props.static) return home()
  follow.value = true
  track()
})
watch(runningId, track)

let ro: ResizeObserver | undefined

onMounted(() => {
  const el = host.value!
  el.addEventListener('wheel', onWheel, { passive: false })
  ro = new ResizeObserver(() => {
    const first = !size.w
    size.w = el.clientWidth
    size.h = el.clientHeight
    if (props.static) {
      if (auto === 'home') home()
      else if (auto === 'fit') fit()
    } else if (first || follow.value) track()
  })
  ro.observe(el)
})

onBeforeUnmount(() => {
  host.value?.removeEventListener('wheel', onWheel)
  ro?.disconnect()
  window.clearTimeout(glideTimer)
})
</script>

<template>
  <div
    ref="host"
    class="bp"
    :class="{ 'is-dragging': dragging, 'is-static': static }"
    :style="{ '--gx': `${view.x}px`, '--gy': `${view.y}px`, '--gk': view.k }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div
      class="bp__world"
      :class="{ 'is-gliding': gliding }"
      :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, width: `${layout.width}px`, height: `${layout.height}px` }"
    >
      <svg class="bp__wires" :width="layout.width" :height="layout.height" aria-hidden="true">
        <g v-for="wire in wires" :key="wire.key" :class="`is-${wire.state}`" :style="{ '--c': wire.color }">
          <path :d="wire.d" />
          <!-- 傳輸中的連線上有資料點沿線移動 -->
          <template v-if="wire.state === 'flow'">
            <circle r="3.4">
              <animateMotion :path="wire.d" dur="1.1s" repeatCount="indefinite" />
            </circle>
            <circle r="3.4">
              <animateMotion :path="wire.d" dur="1.1s" begin="-0.55s" repeatCount="indefinite" />
            </circle>
          </template>
        </g>
      </svg>

      <article
        v-for="node in nodes"
        :key="node.id"
        class="bpn"
        :class="[`is-${node.state}`, `kind-${node.kind}`]"
        :style="{
          left: `${layout.boxes.get(node.id)?.x ?? 0}px`,
          top: `${layout.boxes.get(node.id)?.y ?? 0}px`,
          width: `${W}px`,
          height: `${layout.boxes.get(node.id)?.h ?? 0}px`,
        }"
      >
        <header class="bpn__head">
          <i class="bpn__dot" />
          <span class="bpn__title">{{ node.title }}</span>
          <em v-if="static" />
          <em v-else-if="node.state === 'cached'">{{ m.jobs.cached }}</em>
          <em v-else-if="node.state === 'running' && node.max > 1">{{ node.value }}/{{ node.max }}</em>
          <em v-else-if="node.state !== 'pending'">{{ node.time.toFixed(1) }}s</em>
        </header>

        <div class="bpn__pins">
          <div v-for="row in Math.max(node.inputs.length, node.outputs.length)" :key="row" class="bpn__row">
            <template v-if="node.inputs[row - 1]">
              <i
                class="bpn__pin bpn__pin--in"
                :class="{ 'is-lit': inputLit(node, row - 1) }"
                :style="{ '--c': PIN_COLORS[node.inputs[row - 1].type] }"
              />
              <span>{{ node.inputs[row - 1].name }}</span>
            </template>
            <template v-if="node.outputs[row - 1]">
              <span class="bpn__out">{{ node.outputs[row - 1].name }}</span>
              <i
                class="bpn__pin bpn__pin--out"
                :class="{ 'is-lit': outputLit(node) }"
                :style="{ '--c': PIN_COLORS[node.outputs[row - 1].type] }"
              />
            </template>
          </div>
        </div>

        <dl v-if="node.widgets.length" class="bpn__widgets">
          <div v-for="[name, value] in node.widgets" :key="name">
            <dt>{{ name }}</dt>
            <dd :title="value">{{ value }}</dd>
          </div>
        </dl>

        <div v-if="node.max > 1" class="bpn__bar"><i :style="{ width: `${(node.value / node.max) * 100}%` }" /></div>

        <div
          v-if="node.preview === 'image'"
          class="bpn__preview"
          :style="{ '--hue': hue, '--p': node.state === 'done' ? 1 : node.value / node.max }"
        >
          <img v-if="previewUrl" :src="previewUrl" style="width:100%;height:100%;object-fit:contain" /><i v-else-if="node.state === 'running' || node.state === 'done'" />
        </div>
        <div v-else-if="node.preview === 'loss'" class="bpn__preview bpn__preview--loss">
          <svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 15h100M0 30h100M0 45h100" />
            <polyline v-if="lossLine" :points="lossLine" />
          </svg>
          <span v-if="loss?.length">loss {{ loss[loss.length - 1].toFixed(4) }}</span>
        </div>
      </article>
    </div>

    <!-- 工具列 -->
    <div class="bp__tools">
      <button type="button" :aria-label="m.jobs.zoomOut" :title="m.jobs.zoomOut" @click="zoomBy(1 / 1.25)">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8h10" /></svg>
      </button>
      <button type="button" :aria-label="m.jobs.zoomIn" :title="m.jobs.zoomIn" @click="zoomBy(1.25)">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8h10M8 3v10" /></svg>
      </button>
      <button type="button" :aria-label="m.jobs.fit" :title="m.jobs.fit" @click="fit">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
        </svg>
      </button>
      <button v-if="!static" type="button" :class="{ 'is-on': follow }" :aria-pressed="follow" :aria-label="m.jobs.follow" :title="m.jobs.follow" @click="toggleFollow">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="8" cy="8" r="4.5" />
          <circle cx="8" cy="8" r="1" fill="currentColor" />
          <path d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15" />
        </svg>
      </button>
    </div>

    <!-- 圖例與節點數 -->
    <div class="bp__legend">
      <span v-for="type in usedTypes" :key="type"><i :style="{ background: PIN_COLORS[type] }" />{{ type }}</span>
    </div>
    <div v-if="!static" class="bp__count">{{ m.jobs.nodeCount(doneCount, nodes.length) }}</div>
  </div>
</template>

<style>
.bp {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  user-select: none;
  background-color: var(--bg);
  /* 點狀格線跟著視角平移、縮放 */
  background-image: radial-gradient(circle, var(--line-strong) 1px, transparent 1.4px);
  background-size: calc(26px * var(--gk)) calc(26px * var(--gk));
  background-position: var(--gx) var(--gy);
}

.bp.is-dragging {
  cursor: grabbing;
}

.bp__world {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
}

.bp__world.is-gliding {
  transition: transform 0.6s var(--ease-out);
}

/* ---------- 連線 ---------- */
.bp__wires {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
}

.bp__wires path {
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 1.6;
  transition:
    stroke 0.4s,
    opacity 0.4s;
}

.bp__wires .is-ready path {
  stroke: var(--c);
  opacity: 0.45;
}

.bp__wires .is-done path {
  stroke: var(--c);
  stroke-width: 2;
}

.bp__wires .is-flow path {
  stroke: var(--c);
  stroke-width: 2.4;
  stroke-dasharray: 7 6;
  animation: bp-dash 0.55s linear infinite;
  filter: drop-shadow(0 0 4px var(--c));
}

.bp__wires circle {
  fill: var(--c);
  stroke: var(--bg);
  stroke-width: 1.2;
}

@keyframes bp-dash {
  from {
    stroke-dashoffset: 13;
  }
  to {
    stroke-dashoffset: 0;
  }
}

/* ---------- 節點 ---------- */
.bpn {
  --k: #7d8794;
  position: absolute;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-size: 12px;
  transition:
    border-color 0.3s,
    box-shadow 0.3s,
    opacity 0.3s;
}

.bpn.kind-conditioning {
  --k: #e8872a;
}
.bpn.kind-sampling {
  --k: var(--accent);
}
.bpn.kind-latent {
  --k: #d95fd0;
}
.bpn.kind-image {
  --k: #3d8fe0;
}
.bpn.kind-train {
  --k: #57a639;
}

.bpn__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  border-left: 3px solid var(--k);
  background: color-mix(in srgb, var(--k) 16%, var(--card));
}

.bpn__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bpn__head em {
  font-family: var(--font-display);
  font-size: 11px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.bpn__dot {
  flex: none;
  width: 7px;
  height: 7px;
  border: 1px solid var(--text-3);
  border-radius: 50%;
}

.bpn__pins {
  padding-top: 8px;
}

.bpn__row {
  position: relative;
  display: flex;
  align-items: center;
  height: 22px;
  padding: 0 12px;
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.02em;
  color: var(--text-2);
}

.bpn__out {
  margin-left: auto;
  font-size: 10.5px;
  letter-spacing: 0.06em;
}

/* 接點：壓在節點邊框上的圓點，收到資料後填滿 */
.bpn__pin {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  margin-top: -5px;
  border: 2px solid var(--c);
  border-radius: 50%;
  background: var(--card);
  transition:
    background-color 0.3s,
    box-shadow 0.3s;
}

.bpn__pin--in {
  left: -6px;
}

.bpn__pin--out {
  right: -6px;
}

.bpn__pin.is-lit {
  background: var(--c);
}

.bpn__widgets {
  margin: 6px 0 0;
  padding: 0 10px;
}

.bpn__widgets div {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 19px;
}

.bpn__widgets dt {
  flex: none;
  font-size: 11px;
  color: var(--text-3);
}

.bpn__widgets dd {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 11.5px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}

.bpn__bar {
  flex: none;
  height: 4px;
  margin: 8px 10px;
  background: var(--line);
}

.bpn__bar i {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 0.4s linear;
}

.bpn__preview {
  position: relative;
  flex: none;
  height: 118px;
  margin: 0 10px;
  overflow: hidden;
  background: color-mix(in srgb, var(--text) 8%, var(--card));
}

.bpn__preview > i {
  position: absolute;
  inset: -14%;
  background:
    radial-gradient(circle at 34% 30%, hsl(var(--hue) 85% 74%), transparent 42%),
    radial-gradient(circle at 68% 66%, hsl(calc(var(--hue) + 70) 70% 58%), transparent 48%),
    radial-gradient(circle at 80% 20%, hsl(calc(var(--hue) - 40) 60% 40%), transparent 40%),
    linear-gradient(160deg, hsl(calc(var(--hue) - 30) 50% 30%), hsl(calc(var(--hue) + 20) 45% 12%));
  filter: blur(calc((1 - var(--p)) * 16px + 2px)) saturate(calc(0.5 + var(--p) * 0.7));
  transition: filter 0.5s linear;
}

.bpn__preview--loss svg {
  position: absolute;
  inset: 6px 6px 22px;
  width: calc(100% - 12px);
  height: calc(100% - 28px);
}

.bpn__preview--loss path {
  stroke: var(--line);
  vector-effect: non-scaling-stroke;
}

.bpn__preview--loss polyline {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
  vector-effect: non-scaling-stroke;
}

.bpn__preview--loss span {
  position: absolute;
  right: 6px;
  bottom: 3px;
  font-family: var(--font-display);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

/* 靜態檢視不顯示執行狀態的圓點 */
.bp.is-static .bpn__dot {
  display: none;
}

/* 節點狀態 */
.bpn.is-pending {
  opacity: 0.55;
}

.bpn.is-cached {
  border-style: dashed;
}

.bpn.is-cached .bpn__dot {
  border-style: dashed;
}

.bpn.is-done .bpn__dot {
  border-color: var(--ok);
  background: var(--ok);
}

.bpn.is-running {
  border-color: var(--accent);
  box-shadow:
    0 0 0 1px var(--accent),
    0 0 26px -4px color-mix(in srgb, var(--accent) 70%, transparent);
}

.bpn.is-running .bpn__dot {
  border-color: var(--accent);
  background: var(--accent);
  animation: bpn-pulse 1.1s ease-in-out infinite;
}

.bpn.is-running .bpn__head em {
  font-weight: 700;
  color: var(--accent);
}

@keyframes bpn-pulse {
  50% {
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 25%, transparent);
  }
}

/* ---------- 工具列、圖例 ---------- */
.bp__tools {
  position: absolute;
  top: 12px;
  right: 14px;
  display: flex;
  gap: 4px;
  cursor: default;
}

.bp__tools button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 28px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.bp__tools svg {
  transform: skewX(10deg);
}

.bp__tools button:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.bp__tools button.is-on {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.bp__legend,
.bp__count {
  position: absolute;
  bottom: 10px;
  font-family: var(--font-display);
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--text-3);
  pointer-events: none;
}

.bp__legend {
  top: 14px;
  bottom: auto;
  left: 14px;
  right: 170px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
}

.bp__legend span {
  display: flex;
  align-items: center;
  gap: 5px;
}

.bp__legend i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.bp__count {
  right: 14px;
  font-family: var(--font-sans);
  font-size: 12px;
  letter-spacing: 0;
}
</style>
