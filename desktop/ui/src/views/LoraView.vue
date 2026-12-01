<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import LoraDetail from '../components/lora/LoraDetail.vue'
import LoraLibrary from '../components/lora/LoraLibrary.vue'
import TrainBench from '../components/lora/TrainBench.vue'
import { DURATION, EASE, viewMorph, wait } from '../composables/motion'
import { isReducedMotion } from '../composables/useSettings'
import { goTo, resetSubBar, route, subBar, travel } from '../composables/subRoute'
import { useToast } from '../composables/useToast'
import ConfirmationDialog from '../components/ConfirmationDialog.vue'
import { text as nav } from '../i18n/sections/nav'
import { handoff } from '../data/handoff'
import { useLorasStore, type Lora } from '../data/lorasStore'
import { messages } from '../i18n'

const m = messages
const { state } = useLorasStore()

/* ---------- 第三層路由：#/lora、#/lora/<id>、#/lora/train[/<id>] ---------- */
const sub = computed(() => (route.parts[0] === 'lora' ? route.parts.slice(1) : []))
const lora = computed(() => (sub.value[0] && sub.value[0] !== 'train' ? (state.loras.find((l) => l.id === sub.value[0]) ?? null) : null))
const mode = computed(() => (sub.value[0] === 'train' ? 'train' : lora.value ? 'detail' : 'library'))
/** 接續訓練的來源 */
const trainFrom = computed(() => (mode.value === 'train' && sub.value[1] ? (state.loras.find((l) => l.id === sub.value[1]) ?? null) : null))

/** 進出詳情頁時要做放大轉場的那張卡片 */
const morph = ref<string | null>(null)

function navigate(parts: string[], morphId?: string, back = false) {
  const go = () => goTo('lora', ...parts)
  if (!morphId) return go()
  // 封面從卡片放大成詳情頁的封面（回來時縮回卡片）
  viewMorph(go, { back, begin: () => (morph.value = morphId), end: () => (morph.value = null) })
}

const openLora = (item: Lora) => navigate([item.id], item.id)

/* ---------- 一覽／詳情 ↔ 訓練工作台：收線再展開 ----------
   離開的畫面每一塊上下收成一條主色線、線往左收掉；換頁後新畫面的每一塊先拉出一條線，再上下張開。
   和彈窗「一條線張開成視窗」是同一個語彙。返回時較快。 */
const root = ref<HTMLElement>()
let folding = false

const FOLD = {
  enter: { fold: 200, span: 140, retract: 150, extend: 140, open: 260, step: 30 },
  back: { fold: 150, span: 90, retract: 110, extend: 120, open: 220, step: 16 },
}
const LINE = 'inset(calc(50% - 1px) 0)'

/** 畫面上看得到的那幾塊（捲到外面的不必動） */
function onScreen(selector: string, limit = 40) {
  const host = root.value
  if (!host) return []
  const box = host.getBoundingClientRect()
  return [...host.querySelectorAll<HTMLElement>(selector)]
    .filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.bottom > box.top && r.top < box.bottom
    })
    .slice(0, limit)
}

async function fold(apply: () => void, back: boolean, outs: HTMLElement[], fades: Element[], pickIns: () => { blocks: HTMLElement[]; fades: Element[] }) {
  if (folding) return
  const host = root.value
  if (!host || isReducedMotion()) return apply()
  folding = true
  const T = back ? FOLD.back : FOLD.enter
  const layer = document.createElement('div')
  layer.className = 'lora__lines'
  host.append(layer)
  const running: Animation[] = []
  const run = (el: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) => running.push(el.animate(frames, { fill: 'both', easing: EASE.io, ...timing }))
  /** 在這一塊的正中間放一條主色線 */
  const lineOf = (el: HTMLElement) => {
    const box = host.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const line = document.createElement('i')
    line.style.cssText = `left:${r.left - box.left}px;top:${r.top - box.top + r.height / 2 - 1}px;width:${r.width}px`
    layer.append(line)
    return line
  }
  try {
    // 收：每一塊收成線，線再往左收掉
    const outStep = outs.length > 1 ? Math.min(24, T.span / (outs.length - 1)) : 0
    outs.forEach((el, i) => {
      const delay = i * outStep
      const line = lineOf(el)
      run(el, [{ clipPath: 'inset(0)' }, { clipPath: LINE, offset: 0.92 }, { clipPath: 'inset(50% 0)' }], { duration: T.fold, delay })
      run(line, [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: T.fold, delay, easing: 'linear' })
      run(line, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: T.retract, delay: delay + T.fold })
    })
    for (const el of fades) run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION.fast, easing: 'linear' })
    await wait(outs.length ? (outs.length - 1) * outStep + T.fold : DURATION.fast)

    apply()
    await nextTick()

    // 展：先拉出一條線，再上下張開
    const next = pickIns()
    const inStep = next.blocks.length > 1 ? Math.min(T.step, (T.step * 7) / (next.blocks.length - 1)) : 0
    next.blocks.forEach((el, i) => {
      const delay = i * inStep
      const line = lineOf(el)
      run(line, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: T.extend, delay, easing: EASE.out })
      run(line, [{ opacity: 1 }, { opacity: 0 }], { duration: T.open * 0.5, delay: delay + T.extend, easing: 'linear' })
      run(el, [{ clipPath: LINE, opacity: 0 }, { clipPath: LINE, opacity: 1, offset: 0.06 }, { clipPath: 'inset(0)', opacity: 1 }], { duration: T.open, delay: delay + T.extend, easing: EASE.out })
    })
    for (const el of next.fades) run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: DURATION.base, delay: T.extend, easing: 'linear' })
    await wait((next.blocks.length ? (next.blocks.length - 1) * inStep + T.extend + T.open : DURATION.base + T.extend) + 20)
  } finally {
    // 收尾：動畫全部放掉，clip-path 不留在元件上
    for (const animation of running) animation.cancel()
    layer.remove()
    folding = false
  }
}

const benchParts = () => ({ blocks: onScreen('.tb__steps li, .tb__sec, .tb__summary'), fades: [] })
const libraryParts = () => ({ blocks: onScreen('.lcard'), fades: onScreen('.llib__bar, .llib__head') })

/** 進訓練工作台；from 是接續訓練的來源 LoRA（從詳情頁進來） */
function openTrain(from?: string) {
  const go = () => goTo('lora', 'train', ...(from ? [from] : []))
  if (mode.value === 'library') return fold(go, false, onScreen('.lcard'), onScreen('.llib__bar, .llib__head'), benchParts)
  // 詳情頁沒有成排的卡片可收：整頁淡出，再展開工作台
  fold(go, false, [], onScreen('.ld').slice(0, 1), benchParts)
}

function backToLibrary() {
  if (mode.value === 'train') return fold(() => goTo('lora'), true, onScreen('.tb__steps li, .tb__sec, .tb__summary'), [], libraryParts)
  navigate([], lora.value?.id, true)
}

/* ---------- 訓練工作台：設定到一半要離開時先問 ---------- */
const bench = ref<InstanceType<typeof TrainBench>>()
const leaving = ref<(() => void) | null>(null)

function guard(action: () => void) {
  if (mode.value === 'train' && bench.value?.dirty) leaving.value = action
  else action()
}

function confirmLeave() {
  const action = leaving.value
  leaving.value = null
  action?.()
}

// 第三層改寫頂列：標題換成名稱，返回鈕回 LoRA 一覽
watchEffect(() => {
  if (mode.value === 'library') return resetSubBar()
  subBar.title = mode.value === 'train' ? m.value.lora.trainPage.title : (lora.value?.name ?? null)
  subBar.backLabel = m.value.features.lora.title
  subBar.back = () => guard(backToLibrary)
  subBar.guardLeave = mode.value === 'train' ? guard : null
})

/* ---------- 跨功能：目的頁的返回鈕會回到這裡 ---------- */
function sendToGenerate(item: Lora) {
  handoff.generateLora = { name: item.name, weight: item.strength, clip: item.clip, triggers: [...item.triggers] }
  travel(['generate'], item.name)
}

/** 訓練送出後到任務監控看進度；工作台已經沒有東西可回，返回鈕回 LoRA 一覽 */
function openJobs() {
  travel(['jobs'], m.value.features.lora.title, '#/lora')
}

function showInReferences(item: Lora) {
  handoff.referencesLora = item.name
  travel(['references'], item.name)
}

/* ---------- 回饋訊息 ---------- */
const { toast, notify } = useToast()

/* ---------- Esc：第三層先回上一層 ---------- */
const detail = ref<InstanceType<typeof LoraDetail>>()

function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  if (e.key !== 'Escape' || mode.value === 'library') return
  if (document.querySelector('.shell.is-muted')) return
  if ((e.target as HTMLElement | null)?.closest?.('.fmenu.is-open')) return
  if (mode.value === 'train') guard(backToLibrary)
  else if (!detail.value?.dismiss()) backToLibrary()
  e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  resetSubBar()
})
</script>

<template>
  <!-- 頂列右側：訓練新 LoRA（只在一覽顯示） -->
  <Teleport defer to="#sub-bar-tools">
    <button v-if="mode === 'library'" class="btn btn--solid" type="button" @click="openTrain()">
      <span>
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
        {{ m.lora.train }}
      </span>
    </button>
  </Teleport>

  <div ref="root" class="lora reveal" style="--i: 2">
    <!-- 第二層：一覽。進第三層時只是藏起來，回來時篩選與捲動位置都還在 -->
    <LoraLibrary v-show="mode === 'library'" :morph="morph" @open="openLora" />

    <!-- 第三層：單一 LoRA -->
    <LoraDetail
      v-if="mode === 'detail' && lora"
      ref="detail"
      :key="lora.id"
      :lora="lora"
      :morph="morph === lora.id"
      @notify="notify"
      @send="sendToGenerate(lora)"
      @continue="openTrain(lora.id)"
      @refs="showInReferences(lora)"
    />

    <!-- 第三層：訓練工作台。送出後跳到任務監控看進度 -->
    <TrainBench v-else-if="mode === 'train'" ref="bench" :from="trainFrom" @notify="notify" @submitted="openJobs" />

    <ConfirmationDialog v-if="leaving" class="lora__leave" :title="nav.leaveTrain.title" :cancel-label="nav.leaveTrain.cancel" :confirm-label="nav.leaveTrain.ok" @cancel="leaving = null" @confirm="confirmLeave">
      <h3>{{ nav.leaveTrain.title }}</h3>
      <p>{{ nav.leaveTrain.note }}</p>
    </ConfirmationDialog>

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
/* 離開訓練工作台前的確認 */
.lora__leave h3 {
  margin-bottom: 10px;
  font-size: 19px;
  font-weight: 900;
  line-height: 1.35;
}

.lora__leave p {
  font-size: 13px;
  color: var(--text-2);
}

.lora {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

/* ---------- 一覽 ↔ 訓練工作台：收線再展開時疊在上面的主色線 ---------- */
.lora__lines {
  position: absolute;
  inset: 0;
  z-index: 5;
  overflow: hidden;
  pointer-events: none;
}

.lora__lines i {
  position: absolute;
  height: 2px;
  background: var(--accent);
  transform-origin: left center;
}

/* ---------- 一覽 ↔ 詳情：封面放大／縮回（其餘畫面的淡入淡出在 style.css） ---------- */
::view-transition-group(lora-cover) {
  animation-duration: var(--dur-move);
  animation-timing-function: var(--ease-out);
}

html.vt-back::view-transition-group(lora-cover) {
  animation-duration: var(--dur-slide);
}

::view-transition-old(lora-cover),
::view-transition-new(lora-cover) {
  height: 100%;
  object-fit: cover;
}
</style>
