<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type { PortraitFocus } from '../../data/charactersStore'
import { text as t } from '../../i18n/sections/characters'
import { artwork } from '../refs/art'
import { portraitFit, rosterGeometry, SKEW_TAN } from './shared'
import { closeDialog } from '../../composables/motion'

/**
 * 設定立繪時選擇要保留在畫面中央的位置。
 * 左邊是整張圖，點選或拖曳十字標記；框線標出角色檔案與角色陣容各會露出的範圍。右邊是兩處的即時預覽。
 */
const props = defineProps<{
  /** 圖片網址；預覽模式沒有實際圖片時不給 */
  src?: string
  hue: number
  art: number
  /** 圖片寬高比 */
  ratio: number
  focus?: PortraitFocus
  /** 角色檔案立繪欄的寬高比（開啟當下量到的） */
  stageRatio: number
  confirmLabel: string
}>()
const emit = defineEmits<{ confirm: [focus: PortraitFocus]; cancel: [] }>()

const dialog = ref<HTMLDialogElement>()
const focus = reactive<PortraitFocus>({ x: props.focus?.x ?? 0.5, y: props.focus?.y ?? 0.5 })
onMounted(() => dialog.value?.showModal())

/* 角色陣容裡一條收合的立繪條：外框往右傾斜 10 度，裡面的圖層比外框寬、置中擺放。
   用陣容實際量到的尺寸；還沒開過陣容時，照 CharacterRoster 的 CSS 估算。 */
const strip = (() => {
  if (rosterGeometry.height) {
    const { frame, height, art } = rosterGeometry
    return { frame: frame / height, art: art / height }
  }
  const height = Math.max(320, window.innerHeight * 0.62)
  const frame = Math.min(124, Math.max(84, window.innerWidth * 0.066))
  const wide = Math.min(400, Math.max(300, window.innerWidth * 0.23))
  return { frame: frame / height, art: Math.max(wide * 1.25 + height * 0.18, height * 0.7) / height }
})()

/** 以 cover 裁切、選定位置置中（貼邊時停在邊上）後，容器看得到的範圍（相對於整張圖 0–1） */
function windowOf(boxRatio: number) {
  const w = Math.min(1, boxRatio / props.ratio)
  const h = Math.min(1, props.ratio / boxRatio)
  const clamp = (v: number, size: number) => Math.min(1 - size, Math.max(0, v - size / 2))
  return { left: clamp(focus.x, w), top: clamp(focus.y, h), width: w, height: h }
}

/* 在整張圖上畫出兩處實際看得到的形狀。座標以圖的高度為 1、寬度為 ratio，斜邊角度才不會跟著圖的比例走樣。 */
const shapes = computed(() => {
  const r = props.ratio
  const point = (x: number, y: number) => `${(x * r).toFixed(4)},${y.toFixed(4)}`
  // 角色檔案：整欄，右緣往右傾斜 10 度
  const s = windowOf(props.stageRatio)
  const stageLean = (s.height * SKEW_TAN) / r
  const stage = [point(s.left, s.top), point(s.left + s.width, s.top), point(s.left + s.width - stageLean, s.top + s.height), point(s.left, s.top + s.height)]
  // 角色陣容：圖層置中，看得到的是中間一條往右傾斜 10 度的外框
  const a = windowOf(strip.art)
  const slice = a.width * (strip.frame / strip.art)
  const center = a.left + a.width / 2
  const shift = (a.height * SKEW_TAN) / 2 / r
  const roster = [
    point(center - slice / 2 + shift, a.top), point(center + slice / 2 + shift, a.top),
    point(center + slice / 2 - shift, a.top + a.height), point(center - slice / 2 - shift, a.top + a.height),
  ]
  return {
    stage: stage.join(' '),
    roster: roster.join(' '),
    dim: `M0,0 H${r} V1 H0 Z M${stage.join(' L')} Z`,
    stageTag: { left: pct(s.left), top: pct(s.top) },
    rosterTag: { left: pct(center - slice / 2 - shift), top: pct(a.top + a.height) },
  }
})
const pct = (n: number) => `${(n * 100).toFixed(2)}%`

const fitStyle = computed(() => portraitFit({ hue: props.hue, art: props.art, portraitRatio: props.ratio, portraitFocus: { ...focus } }, props.src))

/* ---------- 點選、拖曳、方向鍵 ---------- */
const board = ref<HTMLElement>()
let dragging = false
function pick(e: PointerEvent) {
  const rect = board.value!.getBoundingClientRect()
  focus.x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
  focus.y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
}
function down(e: PointerEvent) {
  dragging = true
  board.value!.setPointerCapture(e.pointerId)
  pick(e)
}
function move(e: PointerEvent) {
  if (dragging) pick(e)
}
function nudge(e: KeyboardEvent) {
  const step = e.shiftKey ? 0.1 : 0.02
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const delta = moves[e.key]
  if (!delta) return
  e.preventDefault()
  focus.x = Math.min(1, Math.max(0, focus.x + delta[0]))
  focus.y = Math.min(1, Math.max(0, focus.y + delta[1]))
}
function reset() {
  focus.x = focus.y = 0.5
}
/** 收回動畫播完才通知外層關閉 */
const leave = () => closeDialog(dialog.value, () => emit('cancel'))

function confirm() {
  const picked = { x: Math.round(focus.x * 1000) / 1000, y: Math.round(focus.y * 1000) / 1000 }
  closeDialog(dialog.value, () => emit('confirm', picked))
}
</script>

<template>
  <dialog ref="dialog" class="pframe" :aria-label="t.file.viewer.framer.title" @cancel.prevent="leave" @click.self="leave">
    <header class="pframe__head">
      <strong>{{ t.file.viewer.framer.title }}</strong>
      <small>{{ t.file.viewer.framer.hint }}</small>
    </header>
    <div class="pframe__body">
      <div class="pframe__pick">
        <div
          ref="board"
          class="pframe__board"
          role="slider"
          tabindex="0"
          :aria-label="t.file.viewer.framer.title"
          :aria-valuetext="`${Math.round(focus.x * 100)}%, ${Math.round(focus.y * 100)}%`"
          :style="{ '--ar': String(ratio), background: src ? `center / 100% 100% no-repeat url(${JSON.stringify(src)})` : artwork(hue, art, 'cover') }"
          @pointerdown="down"
          @pointermove="move"
          @pointerup="dragging = false"
          @pointercancel="dragging = false"
          @keydown="nudge"
        >
          <svg class="pframe__shapes" :viewBox="`0 0 ${ratio} 1`" preserveAspectRatio="none" aria-hidden="true">
            <path class="pframe__dim" fill-rule="evenodd" :d="shapes.dim" />
            <polygon class="pframe__stage-line" :points="shapes.stage" />
            <polygon class="pframe__roster-line" :points="shapes.roster" />
          </svg>
          <em class="pframe__tag" :style="shapes.stageTag">{{ t.file.viewer.framer.stage }}</em>
          <em class="pframe__tag is-roster" :style="shapes.rosterTag">{{ t.file.viewer.framer.roster }}</em>
          <i class="pframe__dot" :style="{ left: pct(focus.x), top: pct(focus.y) }" />
        </div>
      </div>
      <aside class="pframe__previews" :style="{ '--stage-box': String(stageRatio), '--strip-box': String(strip.frame) }">
        <figure>
          <div class="pframe__stage" :style="{ '--box': String(stageRatio) }"><i class="pfit" :style="fitStyle" /></div>
          <figcaption>{{ t.file.viewer.framer.stage }}</figcaption>
        </figure>
        <figure>
          <div class="pframe__strip" :style="{ '--box': String(strip.frame) }">
            <span :style="{ width: `${(strip.art / strip.frame) * 100}%` }"><i class="pfit" :style="fitStyle" /></span>
          </div>
          <figcaption>{{ t.file.viewer.framer.roster }}</figcaption>
        </figure>
      </aside>
    </div>
    <footer class="pframe__foot">
      <button type="button" class="btn" @click="reset"><span>{{ t.file.viewer.framer.reset }}</span></button>
      <button type="button" class="btn" @click="leave"><span>{{ t.confirm.cancel }}</span></button>
      <button type="button" class="btn btn--solid" @click="confirm"><span>{{ confirmLabel }}</span></button>
    </footer>
  </dialog>
</template>

<style>
.pframe { margin:auto; padding:16px; width:min(1100px,94vw); max-height:94vh; color:var(--text); background:var(--card); border:1px solid var(--line-strong); display:flex; flex-direction:column; gap:12px }
.pframe:not([open]) { display:none }
.pframe::backdrop { background:#0a0d14d9 }
.pframe__head { display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 14px }
.pframe__head small { color:var(--text-2) }
.pframe__body { display:grid; grid-template-columns:minmax(0,1fr) minmax(220px,32%); gap:16px; min-height:0 }
.pframe__pick { display:grid; place-items:center; min-width:0; min-height:0; background:var(--bg) }
/* 寬高都依原圖比例：先以可用高度換算寬度，超過欄寬就整張等比縮小，圖不會被壓扁 */
.pframe__board { --board-h:min(64vh,700px); position:relative; overflow:hidden; width:min(100%, var(--board-h) * var(--ar)); aspect-ratio:var(--ar); height:auto; cursor:crosshair; touch-action:none; user-select:none; outline-offset:3px }
.pframe__shapes { position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none }
.pframe__dim { fill:#0007 }
.pframe__shapes polygon { fill:none; stroke-width:2px; vector-effect:non-scaling-stroke }
.pframe__stage-line { stroke:#fff }
.pframe__roster-line { stroke:var(--accent); stroke-dasharray:6 4 }
.pframe__tag { position:absolute; margin:4px 0 0 4px; padding:1px 6px; font-size:12px; font-style:normal; color:#fff; background:#000a; pointer-events:none; white-space:nowrap }
.pframe__tag.is-roster { translate:0 calc(-100% - 8px); background:var(--accent); color:var(--on-accent) }
.pframe__dot { position:absolute; width:22px; height:22px; margin:-11px 0 0 -11px; border:2px solid #fff; border-radius:50%; box-shadow:0 0 0 1px #000a; pointer-events:none }
.pframe__dot::before,.pframe__dot::after { content:''; position:absolute; background:#fff; box-shadow:0 0 0 1px #0006 }
.pframe__dot::before { left:50%; top:-8px; bottom:-8px; width:2px; margin-left:-1px }
.pframe__dot::after { top:50%; left:-8px; right:-8px; height:2px; margin-top:-1px }
/* 兩張預覽一樣高：高度取「52vh」與「側欄寬度放得下兩張」的較小值，視窗再高也不會一大一小 */
.pframe__previews { container-type:inline-size; display:flex; gap:14px; align-items:flex-start; justify-content:center; min-width:0 }
.pframe__previews figure { flex:none; margin:0; display:grid; gap:6px; justify-items:center; min-width:0;
  --pv-h:min(52vh, (100cqw - 14px) / (var(--stage-box) + var(--strip-box) + 0.1763)) }
.pframe__previews figcaption { font-size:12px; color:var(--text-2) }
/* 和角色檔案的立繪欄一樣：右緣往右傾斜 10 度 */
.pframe__stage { position:relative; width:calc(var(--pv-h) * var(--box)); height:var(--pv-h); overflow:hidden; container-type:size; background:#0c0c10;
  clip-path:polygon(0 0,100% 0,calc(100% - 17.63% / var(--box)) 100%,0 100%) }
/* 和角色陣容的立繪條一樣：外框傾斜，圖層反向擺正、比外框寬並置中 */
/* 外框斜切後上下各往左右多出「高度 × tan(10°) ÷ 2」，左右留出這段空間才不會被切掉 */
.pframe__strip { position:relative; width:calc(var(--pv-h) * var(--box)); height:var(--pv-h); margin-inline:calc(var(--pv-h) * 0.0882); overflow:hidden; background:#0c0c10; transform:skewX(-10deg) }
.pframe__strip > span { position:absolute; top:0; left:50%; height:100%; container-type:size; transform:translateX(-50%) skewX(10deg) }
.pframe__foot { display:flex; justify-content:flex-end; gap:10px }
.pframe__foot .btn:first-child { margin-right:auto }
@media (max-width:760px) { .pframe__body { grid-template-columns:1fr } .pframe__board { --board-h:min(46vh,520px) } }
</style>
