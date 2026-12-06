<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { FEATURES } from '../data/features'
import { isReducedMotion } from '../composables/useSettings'
import { messages } from '../i18n'
import { text as nav } from '../i18n/sections/nav'
import FeatureCard from './FeatureCard.vue'
import BackgroundPhoto from './BackgroundPhoto.vue'
import { album, currentImage, levels, rangePreview, useSlideTimer } from '../composables/lobbyBackground'

const props = defineProps<{
  /** 正在轉場或已開啟的入口，保持放大狀態 */
  launchingId: string | null
  /** 轉場中、次級介面開啟或設定開啟時，大廳不回應操作 */
  locked: boolean
  /** 大廳在畫面上（沒進功能頁、設定沒開）時幻燈片才換圖；只看背景與收起、展開轉場期間照常播放 */
  slidesActive?: boolean
  preview?: boolean
  backgroundOnly?: boolean
}>()

const emit = defineEmits<{ open: [id: string] }>()

const m = messages
const tint = ref('')
if (!props.preview) useSlideTimer(() => !!props.slidesActive)
const rail = ref<HTMLElement>()
const dragging = ref(false)

/* ---------- 平滑橫向捲動 ---------- */
let pos = 0
let target = 0
let raf = 0

function maxScroll() {
  const el = rail.value
  return el ? Math.max(0, el.scrollWidth - el.clientWidth) : 0
}

function stopGlide() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

function glide(to: number) {
  const el = rail.value
  if (!el) return
  if (!raf) pos = el.scrollLeft
  target = Math.min(maxScroll(), Math.max(0, to))
  if (isReducedMotion()) {
    stopGlide()
    el.scrollLeft = target
    return
  }
  if (raf) return
  const step = () => {
    const diff = target - pos
    if (Math.abs(diff) < 0.5) {
      pos = target
      el.scrollLeft = pos
      raf = 0
      return
    }
    pos += diff * 0.14
    el.scrollLeft = pos
    raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

function current() {
  return raf ? target : (rail.value?.scrollLeft ?? 0)
}

/* 入口放不下時，兩端各有一顆箭頭；捲到底的那一側收起來 */
const canPrev = ref(false)
const canNext = ref(false)
function updateArrows() {
  const el = rail.value
  if (!el) return
  canPrev.value = el.scrollLeft > 4
  canNext.value = el.scrollLeft < maxScroll() - 4
}
let railResize: ResizeObserver | undefined

function page(dir: 1 | -1) {
  const el = rail.value
  const card = el?.querySelector<HTMLElement>('.card')
  if (!el || !card) return
  const gap = parseFloat(getComputedStyle(el).columnGap) || 0
  glide(current() + dir * (card.offsetWidth + gap))
}

/* 直向滾輪轉成橫向捲動 */
function onWheel(e: WheelEvent) {
  if (props.locked || maxScroll() <= 1) return
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return // 觸控板橫向手勢交給瀏覽器
  e.preventDefault()
  const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY
  glide(current() + delta * 1.15)
}

/* ---------- 滑鼠拖曳 ---------- */
interface Drag {
  x: number
  left: number
  moved: boolean
  lastX: number
  lastT: number
  v: number
}
let drag: Drag | null = null
let suppressClick = false

function onPointerDown(e: PointerEvent) {
  if (props.locked || e.pointerType !== 'mouse' || e.button !== 0) return
  stopGlide()
  drag = { x: e.clientX, left: rail.value!.scrollLeft, moved: false, lastX: e.clientX, lastT: e.timeStamp, v: 0 }
}

function onPointerMove(e: PointerEvent) {
  if (!drag) return
  const dx = e.clientX - drag.x
  if (!drag.moved && Math.abs(dx) > 6) {
    drag.moved = true
    dragging.value = true
    rail.value!.setPointerCapture(e.pointerId)
  }
  if (!drag.moved) return
  rail.value!.scrollLeft = drag.left - dx
  const dt = e.timeStamp - drag.lastT
  if (dt > 0) drag.v = 0.7 * ((e.clientX - drag.lastX) / dt) + 0.3 * drag.v
  drag.lastX = e.clientX
  drag.lastT = e.timeStamp
}

function onPointerUp() {
  if (!drag) return
  if (drag.moved) {
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    glide(rail.value!.scrollLeft - drag.v * 240) // 放開後帶一點慣性
  }
  drag = null
  dragging.value = false
}

function onClickCapture(e: MouseEvent) {
  if (!suppressClick) return
  e.stopPropagation()
  e.preventDefault()
}

/* ---------- 鍵盤 ---------- */
function onKeydown(e: KeyboardEvent) {
  if (props.locked || props.backgroundOnly) return
  const el = e.target as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
  if (e.key === 'ArrowRight') page(1)
  else if (e.key === 'ArrowLeft') page(-1)
}

onMounted(() => {
  if (props.preview) return
  rail.value!.addEventListener('wheel', onWheel, { passive: false })
  rail.value!.addEventListener('scroll', updateArrows, { passive: true })
  railResize = new ResizeObserver(updateArrows)
  railResize.observe(rail.value!)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  stopGlide()
  railResize?.disconnect()
  rail.value?.removeEventListener('wheel', onWheel)
  rail.value?.removeEventListener('scroll', updateArrows)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <main class="lobby" :data-wallpaper="tint ? '' : undefined" :data-tinted="tint && album.tinted ? '' : undefined"
    :data-frosted="tint && album.frosted ? '' : undefined" :style="{
      '--wallpaper-tint': tint || undefined, '--tint-ratio': levels.tintRatio + '%',
      '--frost-transparency': levels.frostTransparency + '%',
      '--card-color-duration': rangePreview.tintRatio !== undefined || rangePreview.frostTransparency !== undefined ? '0s' : undefined,
    }">
    <BackgroundPhoto :image="currentImage" :fade="levels.fade" :clear="backgroundOnly" @tint="tint = $event" />
    <header v-show="!backgroundOnly" class="lobby__bar">
      <a class="brand" href="#/" :aria-label="`${m.brand} — ${m.lobby.title}`">
        <span class="brand__mark" aria-hidden="true"><i /><i /></span>
        <span class="brand__text">
          <span class="brand__name">{{ m.brand }}</span>
          <span class="brand__en">AI IMAGE STUDIO</span>
        </span>
      </a>
    </header>

    <section v-show="!backgroundOnly" class="lobby__intro">
      <h1 class="lobby__title">{{ m.lobby.title }}</h1>
    </section>

    <div class="rail-wrap">
    <div
      v-show="!backgroundOnly"
      ref="rail"
      class="rail"
      :class="{ 'is-dragging': dragging, 'has-launch': !!launchingId }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @click.capture="onClickCapture"
    >
      <FeatureCard
        v-for="feature in FEATURES"
        :key="feature.id"
        :feature="feature"
        :launching="launchingId === feature.id"
        @open="emit('open', feature.id)"
      />
    </div>
      <!-- 入口放不下時才出現；鍵盤用左右方向鍵 -->
      <button v-if="!preview" v-show="canPrev && !backgroundOnly && !launchingId" class="rail-nav rail-nav--prev" type="button" data-app-tool :disabled="locked" :aria-label="nav.railPrev" :title="nav.railPrev" @click="page(-1)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
      </button>
      <button v-if="!preview" v-show="canNext && !backgroundOnly && !launchingId" class="rail-nav rail-nav--next" type="button" data-app-tool :disabled="locked" :aria-label="nav.railNext" :title="nav.railNext" @click="page(1)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
      </button>
    </div>

  </main>
</template>

<style>
.lobby {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
}

/* ---------- 頂列 ---------- */
.lobby__bar {
  position: relative;
  flex: none;
  height: var(--bar-h);
  display: flex;
  align-items: center;
  padding: 0 var(--gutter);
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand__mark {
  display: flex;
  gap: 3px;
  transform: skewX(-10deg);
}

.brand__mark i {
  width: 9px;
  height: 24px;
  background: var(--accent);
}

.brand__mark i + i {
  background: none;
  border: 1px solid var(--text);
}

.brand__text {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.brand__name {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.brand__en {
  font-family: var(--font-display);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.26em;
  color: var(--text-3);
}

/* ---------- 標題 ---------- */
.lobby__intro {
  position: relative;
  flex: none;
  padding: 6px var(--gutter) 0;
}

.lobby__title {
  font-size: clamp(34px, 3.8vw, 52px);
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.04em;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

/* ---------- 入口列 ---------- */
.rail-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

.rail {
  position: relative;
  /* 卡片用 cqi 取入口列的寬度，七張均分（見 FeatureCard） */
  container-type: inline-size;
  --rail-gap: 14px;
  --lean: 54px; /* 斜邊在左右多佔的空間 */
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  align-items: center;
  column-gap: var(--rail-gap);
  padding: 30px calc(var(--gutter) + var(--lean)) 48px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  touch-action: pan-x;
  user-select: none;
  cursor: grab;
  mask-image: linear-gradient(
    90deg,
    transparent,
    #000 calc(var(--gutter) * 0.7),
    #000 calc(100% - var(--gutter) * 0.7),
    transparent
  );
}

.rail::-webkit-scrollbar {
  display: none;
}

.rail.is-dragging {
  cursor: grabbing;
}

.rail.is-dragging .card {
  pointer-events: none;
}

/* 滑過其中一個入口時，其餘退後 */
.rail:not(.has-launch):has(.card:hover) .card:not(:hover) {
  opacity: 0.55;
}

/* A masked rail would isolate the cards' backdrop filters from the wallpaper. */
.lobby[data-frosted] .rail { mask-image: none; }

.rail.has-launch .card:not(.is-launching) {
  opacity: 0.22;
  pointer-events: none;
}

/* 兩端的箭頭：入口放不下時出現。只有符號，沒有外框與底色 */
.rail-nav {
  position: absolute;
  top: calc(50% - 9px);
  z-index: 3;
  display: grid;
  place-items: center;
  width: 40px;
  height: 72px;
  color: var(--text);
  translate: 0 -50%;
  transition:
    color 0.2s,
    translate 0.2s var(--ease-out);
}

.rail-nav svg {
  width: 26px;
  height: 26px;
  /* 符號壓在卡片或背景圖上都看得清楚 */
  filter: drop-shadow(0 0 3px var(--bg)) drop-shadow(0 0 1px var(--bg));
}

.rail-nav--prev {
  left: calc(var(--gutter) * 0.3);
}

.rail-nav--next {
  right: calc(var(--gutter) * 0.3);
}

.rail-nav:hover:not(:disabled) {
  color: var(--accent);
}

.rail-nav--prev:hover:not(:disabled) {
  translate: -3px -50%;
}

.rail-nav--next:hover:not(:disabled) {
  translate: 3px -50%;
}

/* 窄視窗：斜邊留白收小一點；卡片維持一般的寬度，放不下就橫向捲動（不放大成佔滿畫面的一張） */
@media (max-width: 760px) {
  .rail {
    --lean: 40px;
  }
}
</style>
