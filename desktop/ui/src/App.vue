<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { escapeOwnedByOverlay, leaveFieldOnEscape } from './composables/escape'
import LobbyView from './components/LobbyView.vue'
import SubPage from './components/SubPage.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import ImagePreview from './components/ImagePreview.vue'
import ImageContextMenu from './components/ImageContextMenu.vue'
import ErrorDetails from './components/ErrorDetails.vue'
import TaskToasts from './components/TaskToasts.vue'
import ConnectionBanner from './components/ConnectionBanner.vue'
import { startTaskNotifications } from './data/taskNotify'
import { live } from './data/workstation'
import { useGenerateStore } from './data/generateStore'
import { flushStudioChanges, refreshCatalog } from './data/catalog'
import { fail } from './data/production'
import { subBar } from './composables/subRoute'
import { FEATURES } from './data/features'
import { isReducedMotion } from './composables/useSettings'
import { DURATION, play, wait } from './composables/motion'
import { playInterfaceTransition, type InterfaceTransition } from './composables/lobbyPresentation'
import { messages } from './i18n'

/**
 * 入口轉場的階段：
 * idle → lines（四條邊線延伸到整個畫面）→ expand（平行四邊形放大蓋滿畫面）→ open
 * open → closing（收回入口位置）→ retract（邊線縮回）→ idle
 */
type Phase = 'idle' | 'lines' | 'expand' | 'open' | 'closing' | 'retract'

const SKEW_TAN = Math.tan((10 * Math.PI) / 180) // 與 CSS 的 skewX(-10deg) 對應
/** 邊線延伸與縮回 */
const LINE_MS = DURATION.base
/** 平行四邊形放大、收回 */
const GROW_MS = DURATION.move

const phase = ref<Phase>('idle')
const activeId = ref<string | null>(null)
const launchingId = ref<string | null>(null)
const settingsOpen = ref(false)
const settingsPanel = ref<InstanceType<typeof SettingsPanel>>()
provide('openCivitaiSettings', () => {
  settingsPanel.value?.selectCivitai()
  settingsOpen.value = true
})
/** 首頁介面：ui 一般 → hiding 收起中 → clear 只看背景 → showing 展開中 → ui */
type Presentation = 'ui' | 'hiding' | 'clear' | 'showing'
const presentation = ref<Presentation>('ui')
const backgroundOnly = computed(() => presentation.value === 'clear')
/** 收起、展開或只看背景時，介面不回應操作 */
const interfaceAway = computed(() => presentation.value !== 'ui')
const eyeButton = ref<HTMLButtonElement>()
const returnButton = ref<HTMLButtonElement>()
let presentationRun = 0
let presentationAnim: InterfaceTransition | null = null

function endPresentationAnim() {
  presentationAnim?.cancel()
  presentationAnim = null
}

async function setBackgroundOnly(value: boolean) {
  // 轉場途中再按不處理，播完才接受下一次切換
  if (presentation.value !== (value ? 'ui' : 'clear')) return
  const run = ++presentationRun
  if (!isReducedMotion() && shellEl.value) {
    presentation.value = value ? 'hiding' : 'showing'
    await nextTick()
    // 展開時介面元素剛重新顯示，動畫要在同一個工作內接手，畫面才不會先閃出完整介面
    const tools = Array.from(document.querySelectorAll<HTMLElement>('[data-app-tool]'))
    presentationAnim = playInterfaceTransition(shellEl.value, tools, value)
    await presentationAnim.finished
    if (run !== presentationRun) return
  }
  presentation.value = value ? 'clear' : 'ui'
  await nextTick()
  endPresentationAnim()
  const button = value ? returnButton.value : eyeButton.value
  button?.focus({ preventScroll: true })
}

/** 進入功能頁等情況直接回到一般介面，中止進行中的轉場 */
function resetPresentation() {
  presentationRun++
  endPresentationAnim()
  presentation.value = 'ui'
}

const refreshState = ref<'idle' | 'busy' | 'done'>('idle')
let refreshTimer: number
const resumeChatKey = 'studio.refresh.chat'
const generation = useGenerateStore()

function uiAssets(doc: Document) {
  const entry = doc.querySelector('script[type="module"][src]')?.getAttribute('src')
  if (!entry) throw new Error('無法辨識工作室介面版本，請稍後重試。')
  return JSON.stringify([entry, ...Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'), link => link.getAttribute('href'))])
}

async function hasNewInterface() {
  const response = await fetch(location.pathname + location.search, { cache: 'no-store' })
  if (!response.ok) throw new Error(`讀取工作室介面失敗（HTTP ${response.status}）`)
  const latest = new DOMParser().parseFromString(await response.text(), 'text/html')
  return uiAssets(latest) !== uiAssets(document)
}

function pendingReply() {
  return generation.state.sessions.some(session => session.thinking) || generation.state.draft.thinking
}
async function refreshPage() {
  if (refreshState.value === 'busy') return
  window.clearTimeout(refreshTimer)
  refreshState.value = 'busy'
  try {
    if (await hasNewInterface()) {
      // AI replies and automatic generation submissions are completed by this tab.
      if (pendingReply()) await new Promise<void>(resolve => {
        const stop = watch(pendingReply, pending => { if (!pending) { stop(); resolve() } })
      })
      await nextTick()
      await flushStudioChanges()
      if (generation.state.activeId) sessionStorage.setItem(resumeChatKey, generation.state.activeId)
      location.reload()
      return
    }
    await refreshCatalog()
    refreshState.value = 'done'
    refreshTimer = window.setTimeout(() => { refreshState.value = 'idle' }, 1500)
  } catch (error) {
    refreshState.value = 'idle'
    fail(error)
  }
}

const m = messages
const activeFeature = computed(() => FEATURES.find((f) => f.id === activeId.value) ?? null)
const guidesOn = computed(() => ['lines', 'expand', 'closing', 'retract'].includes(phase.value))

const shellEl = ref<HTMLElement>()
const portalEl = ref<HTMLElement>()
const ghostEl = ref<HTMLElement>()
const lineT = ref<HTMLElement>()
const lineB = ref<HTMLElement>()
const lineL = ref<HTMLElement>()
const lineR = ref<HTMLElement>()

let busy = false

/* ---------- 幾何 ---------- */

/** 入口平行四邊形在畫面上的位置。o 為上下邊之間的水平位移。 */
interface Quad {
  t: number
  b: number
  l: number
  r: number
  o: number
  vw: number
  vh: number
  /** 左右斜線在畫面垂直中線上的 x 位置 */
  xl: number
  xr: number
}

function quadOf(card: HTMLElement): Quad {
  const rect = card.getBoundingClientRect()
  const vw = shellEl.value!.clientWidth
  const vh = shellEl.value!.clientHeight
  return {
    t: rect.top,
    b: rect.bottom,
    l: rect.left,
    r: rect.right,
    o: rect.height * SKEW_TAN,
    vw,
    vh,
    xl: rect.left + (rect.bottom - vh / 2) * SKEW_TAN,
    xr: rect.right + (rect.top - vh / 2) * SKEW_TAN,
  }
}

function cardEl(id: string) {
  return shellEl.value?.querySelector<HTMLElement>(`[data-feature="${id}"]`) ?? null
}

const lines = () => [lineT.value!, lineB.value!, lineL.value!, lineR.value!]

function placeLines(q: Quad) {
  lineT.value!.style.top = `${q.t}px`
  lineB.value!.style.top = `${q.b - 1}px`
  lineL.value!.style.left = `${q.xl}px`
  lineR.value!.style.left = `${q.xr - 1}px`
}

/* ---------- 動畫片段 ---------- */

type Timing = KeyframeAnimationOptions

function clear(...els: (Element | undefined)[]) {
  for (const el of els) el?.getAnimations().forEach((a) => a.cancel())
}

/** 這個分頁已經開過的功能：再進去時轉場走快一點（第一次才完整播放） */
const visited = new Set<string>()

/** 邊線從入口的四個邊延伸到整個畫面；reverse 為縮回。 */
function extendLines(q: Quad, reverse = false, ms: number = LINE_MS) {
  const direction: PlaybackDirection = reverse ? 'reverse' : 'normal'
  const top = [{ clipPath: `inset(-12px ${q.vw - q.r}px -12px ${q.l + q.o}px)` }, { clipPath: 'inset(-12px 0px -12px 0px)' }]
  const bottom = [{ clipPath: `inset(-12px ${q.vw - q.r + q.o}px -12px ${q.l}px)` }, { clipPath: 'inset(-12px 0px -12px 0px)' }]
  const side = [{ clipPath: `inset(${q.t}px -12px ${q.vh - q.b}px -12px)` }, { clipPath: 'inset(0px -12px 0px -12px)' }]
  const gap = reverse ? 0 : 25
  return Promise.all([
    play(lineT.value!, top, { duration: ms, direction }),
    play(lineB.value!, bottom, { duration: ms, direction, delay: gap }),
    play(lineL.value!, side, { duration: ms, direction, delay: gap * 2 }),
    play(lineR.value!, side, { duration: ms, direction, delay: gap * 3 }),
  ])
}

/** 邊線跟著平行四邊形的四個邊推到畫面外；reverse 為推回。 */
function spreadLines(q: Quad, timing: Timing) {
  const lean = (q.vh / 2) * SKEW_TAN
  // 位移與裁切範圍用同一條時間曲線，邊線才會一直貼著平行四邊形的邊
  const level = (el: HTMLElement, dy: number) =>
    play(el, [{ transform: 'translateY(0px)' }, { transform: `translateY(${dy}px)` }], timing)
  // 斜線本身帶 skew，位移要寫在 skew 之前才是純水平移動
  const slanted = (el: HTMLElement, dx: number) =>
    play(
      el,
      [{ transform: 'translateX(0px) skewX(-10deg)' }, { transform: `translateX(${dx}px) skewX(-10deg)` }],
      timing,
    )
  const fade = lines().map((el) =>
    play(el, [{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { ...timing, easing: 'linear' }),
  )
  return Promise.all([
    level(lineT.value!, -q.t),
    level(lineB.value!, q.vh - q.b),
    slanted(lineL.value!, -lean - q.xl),
    slanted(lineR.value!, q.vw + lean - q.xr),
    ...fade,
  ])
}

/** 次級介面的裁切範圍：從入口的平行四邊形，維持同樣斜率放大到蓋滿畫面。 */
function portalFrames(q: Quad, card: HTMLElement, portal: HTMLElement): Keyframe[] {
  const lean = q.vh * SKEW_TAN
  return [
    {
      clipPath: `polygon(${q.l + q.o}px ${q.t}px, ${q.r}px ${q.t}px, ${q.r - q.o}px ${q.b}px, ${q.l}px ${q.b}px)`,
      backgroundColor: getComputedStyle(card).backgroundColor,
    },
    {
      clipPath: `polygon(0px 0px, ${q.vw + lean}px 0px, ${q.vw}px ${q.vh}px, ${-lean}px ${q.vh}px)`,
      backgroundColor: getComputedStyle(portal).backgroundColor,
    },
  ]
}

/** 標題分身：從入口左上角的功能名稱，移動並放大到次級介面的標題位置。 */
function ghostFrames(card: HTMLElement, portal: HTMLElement, ghost: HTMLElement): Keyframe[] {
  const src = card.querySelector('.card__title')!.getBoundingClientRect()
  const dst = portal.querySelector('.sub__title')!.getBoundingClientRect()
  const h = ghost.offsetHeight || 1
  // 斜向文字的外框左緣是左下角，換算回左上角才是變形原點
  const sx = src.left + src.height * SKEW_TAN
  const dx = dst.left + dst.height * SKEW_TAN
  ghost.style.left = `${sx}px`
  ghost.style.top = `${src.top}px`
  return [
    { transform: `translate(0px, 0px) scale(${src.height / h}) skewX(-10deg)` },
    { transform: `translate(${dx - sx}px, ${dst.top - src.top}px) scale(${dst.height / h}) skewX(-10deg)` },
  ]
}

/* ---------- 開啟／關閉 ---------- */

function finish() {
  busy = false
  // 轉場期間若網址又變了，結束後再對齊一次
  if (routeId() !== activeId.value) onRoute()
}

async function open(id: string) {
  if (busy || activeId.value) return
  busy = true
  resetPresentation()
  launchingId.value = id
  await nextTick()

  const card = cardEl(id)
  if (!card || isReducedMotion()) {
    activeId.value = id
    phase.value = 'open'
    await nextTick()
    if (portalEl.value) await play(portalEl.value, [{ opacity: 0 }, { opacity: 1 }], { duration: DURATION.base, easing: 'linear', fill: 'none' })
    return finish()
  }

  // 不是用滑鼠點進來時（例如直接改網址），先等入口放大到定位
  if (!card.matches(':hover, :focus-visible')) {
    // 入口可能排在畫面外（清單可以橫向捲動），先帶到畫面中間，轉場才會從看得到的地方開始
    card.scrollIntoView({ block: 'nearest', inline: 'center' })
    await wait(320)
  }

  // 開過的功能：邊線與放大各縮短一檔，約少四分之一的時間
  const again = visited.has(id)
  visited.add(id)
  const lineMs = again ? DURATION.fast : LINE_MS
  const growMs = again ? DURATION.slide : GROW_MS

  const q = quadOf(card)
  placeLines(q)
  phase.value = 'lines'
  await extendLines(q, false, lineMs)

  activeId.value = id
  phase.value = 'expand'
  await nextTick()

  const portal = portalEl.value!
  const ghost = ghostEl.value!
  await Promise.all([
    play(portal, [{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'linear' }),
    play(portal, portalFrames(q, card, portal), { duration: growMs }),
    play(ghost, ghostFrames(card, portal, ghost), { duration: growMs }),
    spreadLines(q, { duration: growMs }),
  ])

  phase.value = 'open'
  clear(portal, ghost, ...lines())
  finish()
}

async function close() {
  if (busy || !activeId.value) return
  busy = true

  const portal = portalEl.value!
  const card = cardEl(activeId.value)
  if (!card || isReducedMotion()) {
    await play(portal, [{ opacity: 1 }, { opacity: 0 }], { duration: DURATION.fast, easing: 'linear', fill: 'forwards' })
    activeId.value = null
    launchingId.value = null
    phase.value = 'idle'
    return finish()
  }

  card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  portal.scrollTop = 0
  phase.value = 'closing'
  await nextTick()

  const q = quadOf(card)
  const ghost = ghostEl.value!
  const hold = 90 // 先讓內容淡出
  const back: Timing = { duration: GROW_MS, direction: 'reverse', delay: hold }
  placeLines(q)
  await Promise.all([
    play(portal, portalFrames(q, card, portal), back),
    play(ghost, ghostFrames(card, portal, ghost), back),
    spreadLines(q, back),
    play(portal, [{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: 'linear', delay: hold + GROW_MS - 110 }),
  ])

  activeId.value = null
  phase.value = 'retract'
  clear(...lines())
  await extendLines(q, true)

  launchingId.value = null
  phase.value = 'idle'
  clear(...lines())
  finish()
}

/* ---------- 路由（hash） ---------- */

function routeId() {
  const id = location.hash.match(/^#\/([\w-]+)/)?.[1]
  return id && FEATURES.some((f) => f.id === id) ? id : null
}

function onRoute() {
  const id = routeId()
  if (id === activeId.value || busy) return
  if (id && !activeId.value) open(id)
  else if (!id) close()
  else swap(id)
}

/** 從一個次級介面直接跳到另一個（例如參考資源帶入圖片生成）：淡出、換內容、淡入 */
async function swap(id: string) {
  busy = true
  const portal = portalEl.value
  // 只讓裡面的內容淡出淡入，外框的底色留著；整個外框一起淡出會露出後面的功能大廳
  const page = () => portal?.querySelector('.sub') ?? undefined
  const animate = !!page() && !isReducedMotion()
  const before = page()
  if (animate && before) {
    await play(before, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: DURATION.fast, easing: 'ease-in' })
  }
  activeId.value = id
  launchingId.value = id
  await nextTick()
  if (portal) portal.scrollTop = 0
  const after = page()
  clear(before)
  if (animate && after) {
    await play(after, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: DURATION.base })
    clear(after)
  }
  finish()
}

function go(id: string) {
  if (busy) return
  location.hash = `#/${id}`
}

function goHome() {
  if (busy) return
  location.hash = '#/'
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  // 游標在輸入欄位：這一下只是離開欄位
  if (leaveFieldOnEscape(e)) return
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  // Esc 只收起東西，不離開工作區：各功能自己逐層收到清單頁為止，回大廳用頂列的按鈕
  if (interfaceAway.value) void setBackgroundOnly(false)
  else if (settingsOpen.value) settingsOpen.value = false
}

// 關掉設定後把焦點還給齒輪，鍵盤操作才接得下去
const gearButton = ref<HTMLButtonElement>()
watch(settingsOpen, (open, was) => {
  if (was && !open) void nextTick(() => gearButton.value?.focus({ preventScroll: true }))
})

onMounted(() => {
  // 背景任務完成時跳出通知（右下角與 Windows 通知）
  startTaskNotifications()
  const resume = sessionStorage.getItem(resumeChatKey)
  if (resume) {
    sessionStorage.removeItem(resumeChatKey)
    if (generation.state.sessions.some(session => session.id === resume)) generation.openSession(resume)
  }
  window.addEventListener('hashchange', onRoute)
  window.addEventListener('keydown', onKeydown)
  // 直接以次級介面的網址進站時，不播放轉場
  const id = routeId()
  if (id) {
    activeId.value = id
    launchingId.value = id
    phase.value = 'open'
  }
})

onBeforeUnmount(() => {
  window.clearTimeout(refreshTimer)
  window.removeEventListener('hashchange', onRoute)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="shellEl" class="shell" :class="{ 'is-muted': settingsOpen, 'background-only': backgroundOnly }" :style="{ '--app-tools': live ? 3 : 1 }" :inert="settingsOpen || undefined">
    <LobbyView
      :background-only="backgroundOnly"
      :launching-id="launchingId"
      :locked="phase !== 'idle' || settingsOpen || interfaceAway"
      :slides-active="phase === 'idle' && !settingsOpen"
      :inert="!!activeId || interfaceAway || undefined"
      @open="go"
    />

    <div v-if="activeFeature" ref="portalEl" class="portal">
      <SubPage :feature="activeFeature" :phase="phase" @back="goHome" />
      <span
        v-show="phase === 'expand' || phase === 'closing'"
        ref="ghostEl"
        class="portal__ghost"
        aria-hidden="true"
      >{{ m.features[activeFeature.id].title }}</span>
    </div>

    <div class="guides" :class="{ 'is-on': guidesOn }" aria-hidden="true">
      <i ref="lineT" class="guide guide--h" />
      <i ref="lineB" class="guide guide--h" />
      <i ref="lineL" class="guide guide--v" />
      <i ref="lineR" class="guide guide--v" />
    </div>
  </div>

  <button v-if="backgroundOnly" ref="returnButton" class="background-return" type="button"
    :aria-label="m.lobby.showInterface" @click="setBackgroundOnly(false)" />
  <button v-if="phase === 'idle' && !launchingId && !settingsOpen && !backgroundOnly" ref="eyeButton"
    data-app-tool :inert="interfaceAway || undefined"
    class="gear app-eye" :class="{ 'with-live-tools': live }" type="button"
    :title="m.lobby.hideInterface" :aria-label="m.lobby.hideInterface" @click="setBackgroundOnly(true)">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
    </svg>
  </button>
  <button v-if="live && !settingsOpen && !backgroundOnly" data-app-tool :inert="interfaceAway || undefined"
    class="gear app-home" type="button" :disabled="!activeId"
    :title="m.lobby.home" :aria-label="m.lobby.home" @click="subBar.guardLeave ? subBar.guardLeave(goHome) : goHome()">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
      <path d="m3 10 9-7.5 9 7.5M5 9v11h5v-6h4v6h5V9" />
    </svg>
  </button>
  <button v-if="live && !settingsOpen && !backgroundOnly" data-app-tool :inert="interfaceAway || undefined"
    class="gear app-refresh" type="button" :aria-label="m.refs.refresh" :title="m.refs.refresh"
    :aria-busy="refreshState === 'busy'" :disabled="refreshState === 'busy'" @click="refreshPage">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <path v-if="refreshState === 'done'" d="m5 12 4.5 4.5L19 7" />
      <path v-else d="M20 10a8 8 0 1 0-1.7 7.4M20 4v6h-6" />
    </svg>
  </button>
  <button
    v-if="!backgroundOnly"
    ref="gearButton"
    data-app-tool
    :inert="interfaceAway || undefined"
    class="gear"
    type="button"
    :class="{ 'is-open': settingsOpen }"
    :aria-label="settingsOpen ? m.settings.close : m.settings.open"
    :aria-expanded="settingsOpen"
    @click="settingsOpen = !settingsOpen"
  >
    <svg class="gear__cog" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5">
      <path
        d="M10.3 3h3.4l.5 2.6 1.7.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.7 2.6.5v3.4l-2.6.5-.7 1.7 1.5 2.2-2.4 2.4-2.2-1.5-1.7.7-.5 2.6h-3.4l-.5-2.6-1.7-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.7L1.7 15v-3.4l2.6-.5.7-1.7-1.5-2.2 2.4-2.4 2.2 1.5 1.7-.7z"
        transform="translate(0 -1.3)"
      />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
    <svg class="gear__x" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6">
      <path d="M5 5l14 14M19 5 5 19" />
    </svg>
  </button>

  <ConnectionBanner />
  <SettingsPanel ref="settingsPanel" :open="settingsOpen" @close="settingsOpen = false" />
  <ImageContextMenu v-if="live" />
  <ImagePreview />
  <div :class="{ 'hidden-notices': backgroundOnly }" :inert="backgroundOnly || undefined">
    <TaskToasts />
    <ErrorDetails />
  </div>
</template>

<style>
/* ---------- 主畫面容器 ---------- */
.shell {
  position: fixed;
  inset: 0;
  /* Focus and scrollIntoView should scroll the rails, never the entire desktop. */
  overflow: clip;
  background: var(--bg);
  transition:
    filter 0.5s var(--ease-out),
    background-color 0.4s;
}

/* 開啟設定時把目前畫面壓灰 */
.shell.is-muted {
  filter: var(--mute-filter);
}

/* 背景格線與主色調光暈 */
.shell::before,
.shell::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.shell::before {
  background-image:
    linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
  background-size: 72px 72px;
  background-position: center;
  transform: skewX(-10deg) scale(1.3);
  mask-image: radial-gradient(90% 80% at 50% 45%, #000 20%, transparent 80%);
}

.shell::after {
  background: radial-gradient(55% 45% at 88% 108%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%);
}

:root[data-grid='off'] .shell::before {
  display: none;
}

/* ---------- 次級介面 ---------- */
.portal {
  position: absolute;
  inset: 0;
  z-index: 10;
  overflow-x: hidden;
  overflow-y: auto;
  background: var(--bg-raise);
  transition: background-color 0.4s;
}

.portal__ghost {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 32px;
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.02em;
  white-space: nowrap;
  color: var(--text);
  transform-origin: 0 0;
  pointer-events: none;
  will-change: transform;
}

/* ---------- 轉場邊線 ---------- */
.guides {
  position: absolute;
  inset: 0;
  z-index: 20;
  visibility: hidden;
  pointer-events: none;
}

.guides.is-on {
  visibility: visible;
}

.guide {
  position: absolute;
  background: var(--accent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 70%, transparent);
}

.guide--h {
  left: 0;
  width: 100%;
  height: 1px;
}

.guide--v {
  top: 0;
  width: 1px;
  height: 100%;
  transform: skewX(-10deg);
}

/* ---------- 設定按鈕 ---------- */
.gear {
  position: fixed;
  top: calc((var(--bar-h) - 44px) / 2);
  right: var(--gutter);
  z-index: 60;
  width: var(--app-tool-w);
  height: 44px;
  display: grid;
  place-items: center;
  color: var(--text);
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
  transition:
    background-color 0.25s,
    border-color 0.25s,
    color 0.25s;
}

.gear svg {
  grid-area: 1 / 1;
  transition:
    rotate 0.6s var(--ease-out),
    opacity 0.25s,
    scale 0.4s var(--ease-out);
}

.gear__cog {
  transform: skewX(10deg);
}

.gear__x {
  transform: skewX(10deg);
  opacity: 0;
  scale: 0.4;
}

.gear:hover,
.gear.is-open {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.gear:hover .gear__cog {
  rotate: 90deg;
}

.gear.is-open .gear__cog {
  opacity: 0;
  rotate: 180deg;
  scale: 0.4;
}

.gear.is-open .gear__x {
  opacity: 1;
  scale: 1;
}
.app-refresh { right:calc(var(--gutter) + var(--app-tool-w) + var(--app-tool-gap)) }
.app-home { right:calc(var(--gutter) + (var(--app-tool-w) + var(--app-tool-gap)) * 2) }
.app-home:disabled { opacity:.45 }
.app-eye { right:calc(var(--gutter) + var(--app-tool-w) + var(--app-tool-gap)) }
.app-eye.with-live-tools { right:calc(var(--gutter) + (var(--app-tool-w) + var(--app-tool-gap)) * 3) }
.background-only::before, .background-only::after { display:none }
.background-return { position:fixed; inset:0; width:100%; height:100%; padding:0; background:transparent; border:0; outline:0; cursor:none }
.hidden-notices { visibility:hidden }
.app-eye svg, .app-home svg, .app-refresh svg { transform:skewX(10deg) }
.app-refresh:disabled { cursor:progress }
/* 精簡動態（含跟隨系統）時由 style.css 的全域規則停住 */
.app-refresh[aria-busy="true"] svg { animation:studio-refresh-spin 1s linear infinite }
@keyframes studio-refresh-spin { to { rotate:360deg } }
</style>
