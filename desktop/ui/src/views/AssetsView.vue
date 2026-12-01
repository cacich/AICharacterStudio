<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, watchEffect } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import ReferenceGallery from '../shared/components/ReferenceGallery.vue'
import OutputsView from '../components/assets/OutputsView.vue'
import TrainingAssets from '../components/assets/TrainingAssets.vue'
import AssetThumbnail from '../components/assets/AssetThumbnail.vue'
import { goTo, resetSubBar, route, subBar, travel } from '../composables/subRoute'
import { useToast } from '../composables/useToast'
import { handoff } from '../data/handoff'
import { text as nav } from '../i18n/sections/nav'
import { DURATION, EASE } from '../composables/motion'
import { isReducedMotion } from '../composables/useSettings'
import { imageUrl, rows } from '../data/production'
import { live } from '../data/workstation'
import { ASSET_SOURCES, OUTPUT_STATES, useAssetsStore } from '../data/assetsStore'
import { messages } from '../i18n'

const m = messages
const { state, allOutputs } = useAssetsStore()

const sections = ['outputs', 'training', 'poses', 'outfits'] as const
type Side = typeof sections[number]
const sub = computed(() => route.parts[0] === 'assets' ? route.parts.slice(1) : [])
const mode = computed<Side | 'hub'>(() => sections.find(s => s === sub.value[0]) ?? 'hub')
const culling = computed(() => mode.value === 'outputs' && sub.value[1] === 'cull')
const title = (side: Side) => side === 'poses' || side === 'outfits' ? m.value.assets.galleries[side] : m.value.assets.hub[side].title

const root = ref<HTMLElement>()
const hub = ref<HTMLElement>()
const visitedHub = ref(mode.value === 'hub')
const movingSide = ref<Side | null>(null)
const visibleChild = computed(() => mode.value === 'hub' ? movingSide.value : mode.value)
let animations: Animation[] = []
/** 飛行中的圖片複本放在這一層，蓋在首頁與子頁之上 */
let flyLayer: HTMLElement | undefined
let navigation = 0

function clearMotion() {
  for (const animation of animations) animation.cancel()
  animations = []
  flyLayer?.remove()
  flyLayer = undefined
  movingSide.value = null
}

// Keep the child behind the hub until their crossfade and the tile sweep both finish.
watch(mode, async (to, from) => {
  const turn = ++navigation
  const returning = to === 'hub'
  if (returning) visitedHub.value = true
  const side = returning ? from : to
  if (side === 'hub' || (!returning && from !== 'hub') || route.parts[0] !== 'assets' || isReducedMotion()) {
    clearMotion()
    return
  }
  if (movingSide.value === side && animations.length) {
    for (const animation of animations) animation.reverse()
  } else {
    clearMotion()
    movingSide.value = side
    await nextTick()
    if (turn !== navigation) return
    const layer = hub.value
    const tile = layer?.querySelector<HTMLElement>(`.ahub__tile.${side}`)
    const wall = tile?.querySelector<HTMLElement>('.ahub__wall')
    const shade = tile?.querySelector<HTMLElement>('.ahub__shade')
    const label = tile?.querySelector<HTMLElement>('.ahub__text')
    const view = root.value?.querySelector<HTMLElement>('.assets__view')
    if (!layer || !tile || !wall || !shade || !label || !view) return clearMotion()
    // 子頁上方的搜尋與篩選列、底部的操作列或頁碼列，以及中間的清單；三種子頁的結構不同，各取第一個符合的
    const bar = view.querySelector<HTMLElement>('.ao__bar, .rg-tools')
    const foot = view.querySelector<HTMLElement>('.abar, .rg-footer')
    const body = view.querySelector<HTMLElement>('.ao__scroll, .rg-content')

    // 一條時間軸，返回時整段倒放並稍快：
    // 1. 擴大區塊的裁切範圍。圖牆本來就鋪滿整頁，圖片不放大，而是露出更多張，同時轉為全彩。
    // 2. 首頁淡出，子頁的圖格框與名稱先浮現成空位；每張圖飛進子頁裡同一張圖的位置，落定才換成子頁的圖。
    //    子頁沒有顯示到的圖原地淡出。
    // 3. 上方工具列像窗簾由上往下展開，底部的操作列或頁碼列由下往上展開。
    const timing: KeyframeAnimationOptions = returning
      ? { duration: DURATION.slide * 3, fill: 'both', direction: 'reverse' }
      : { duration: DURATION.move * 3, fill: 'both' }
    const sweep = { offset: 0, easing: EASE.io }
    const full = 'polygon(0% 0%,100% 0%,100% 100%,0% 100%)'
    const main = tile.animate([{ ...sweep, clipPath: getComputedStyle(tile).clipPath }, { offset: T.swept, clipPath: full }, { clipPath: full }], timing)
    animations = [
      main,
      shade.animate([{ ...sweep, opacity: 1 }, { offset: T.swept, opacity: 0 }, { opacity: 0 }], timing),
      wall.animate([
        { ...sweep, opacity: getComputedStyle(wall).opacity },
        { offset: T.swept, opacity: 1 },
        { offset: T.lift, opacity: 1 },
        { offset: T.lift + .02, opacity: 0 },
        { opacity: 0 },
      ], timing),
      label.animate([{ opacity: 1 }, { offset: .2, opacity: 0 }, { opacity: 0 }], timing),
      layer.animate([{ opacity: 1 }, { offset: T.lift, opacity: 1, easing: EASE.out }, { offset: .55, opacity: 0 }, { opacity: 0 }], timing),
      ...[[bar, '0 0 100% 0'], [foot, '100% 0 0 0']].flatMap(([el, closed]) => el instanceof HTMLElement ? [el.animate([
        { clipPath: `inset(${closed})` },
        { offset: .62, clipPath: `inset(${closed})`, easing: EASE.io },
        { offset: .86, clipPath: 'inset(0 0 0 0)' },
        { clipPath: 'inset(0 0 0 0)' },
      ], timing)] : []),
      ...(body ? [body.animate([{ opacity: 0 }, { offset: T.lift, opacity: 0, easing: EASE.out }, { offset: .58, opacity: 1 }, { opacity: 1 }], timing)] : []),
    ]
    // 動作與服飾圖庫的清單是非同步讀取的；圖格還沒出現時，每個畫格再找一次，直到圖片該起飛為止
    const launch = () => {
      if (turn !== navigation || !body) return
      const late = Number(main.currentTime ?? 0) >= T.swept * Number(timing.duration)
      if (!returning && !late && !findTargets(side, view).size) return void requestAnimationFrame(launch)
      const flights = buildFlights(wall, view, body, side, timing)
      for (const flight of flights) {
        flight.currentTime = main.currentTime
        if (main.playbackRate !== flight.playbackRate) flight.reverse()
        if (main.playState === 'paused') flight.pause()
      }
      animations.push(...flights)
    }
    launch()
  }
  await Promise.allSettled(animations.map(animation => animation.finished))
  if (turn === navigation) clearMotion()
})

/* ---------- 圖片歸位：首頁背景圖飛到子頁同一張圖的圖格上 ---------- */
/** 時間軸上的節點（佔整段的比例） */
const T = {
  /** 區塊擴大到整頁 */
  swept: .34,
  /** 圖片複本接手，開始陸續起飛 */
  lift: .38,
  /** 最後一張落定，子頁清單接手 */
  land: .82,
}
const FLY_SPAN = .26

/** 子頁裡每張圖的顯示位置，以背景圖的代號查詢：產出與訓練素材用圖片 ID，圖庫用縮圖網址 */
function findTargets(side: Side, view: HTMLElement) {
  const targets = new Map<string, HTMLElement>()
  if (side === 'outputs' || side === 'training') {
    for (const el of view.querySelectorAll<HTMLElement>('[data-asset-id]')) {
      const key = el.dataset.assetId
      if (key && !targets.has(key)) targets.set(key, el)
    }
  } else {
    for (const img of view.querySelectorAll<HTMLImageElement>('.rg-grid img')) {
      const key = img.getAttribute('src')
      if (key && !targets.has(key)) targets.set(key, img)
    }
  }
  return targets
}

/** 圖庫縮圖以 contain 顯示，算出圖片實際佔的範圍，飛行的複本才會剛好疊上 */
function shownRect(el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  if (!(el instanceof HTMLImageElement) || getComputedStyle(el).objectFit !== 'contain' || !el.naturalWidth) return rect
  const scale = Math.min(rect.width / el.naturalWidth, rect.height / el.naturalHeight)
  const width = el.naturalWidth * scale, height = el.naturalHeight * scale
  return new DOMRect(rect.left + (rect.width - width) / 2, rect.top + (rect.height - height) / 2, width, height)
}

function buildFlights(wall: HTMLElement, view: HTMLElement, body: HTMLElement, side: Side, timing: KeyframeAnimationOptions) {
  const host = root.value
  if (!host) return []
  const box = host.getBoundingClientRect()
  const originX = box.left + host.clientLeft, originY = box.top + host.clientTop
  const place = (rect: DOMRect) => ({ left: `${rect.left - originX}px`, top: `${rect.top - originY}px`, width: `${rect.width}px`, height: `${rect.height}px` })
  const visible = body.getBoundingClientRect()
  const targets = findTargets(side, view)
  const used = new Set<string>()
  flyLayer?.remove()
  const layer = document.createElement('div')
  layer.className = 'assets__fly'
  host.append(layer)
  flyLayer = layer
  const cells = [...wall.children] as HTMLElement[]
  const flights = cells.flatMap((cell, i) => {
    const key = cell.dataset.wallKey ?? ''
    const target = used.has(key) ? undefined : targets.get(key)
    const to = target && shownRect(target)
    const onScreen = !!to && to.bottom > visible.top && to.top < visible.bottom && to.right > visible.left && to.left < visible.right
    if (onScreen) used.add(key)
    const clone = cell.cloneNode(true) as HTMLElement
    clone.style.gridRow = clone.style.gridColumn = ''
    if (clone instanceof HTMLImageElement) clone.loading = 'eager'
    layer.append(clone)
    const from = place(cell.getBoundingClientRect())
    // 越靠近區塊角落的圖越早起飛
    const begin = T.lift + (i / Math.max(1, cells.length - 1)) * (T.land - FLY_SPAN - T.lift)
    const hidden = { ...from, opacity: 0 }
    const shown = { ...from, opacity: 1 }
    const lead: Keyframe[] = [hidden, { ...hidden, offset: T.swept }, { ...shown, offset: T.swept + .001 }, { ...shown, offset: begin, easing: EASE.io }]
    if (!onScreen || !to || !target) {
      const gone = { ...from, opacity: 0, transform: 'scale(.9)' }
      return [clone.animate([...lead, { ...gone, offset: begin + FLY_SPAN * .6 }, gone], timing)]
    }
    // 落定的那一刻子頁的圖現身，複本稍後再消失，兩者完全疊合，看不出交接
    const end = place(to)
    const landed = begin + FLY_SPAN
    return [
      clone.animate([
        ...lead,
        { ...end, opacity: 1, offset: landed },
        { ...end, opacity: 1, offset: landed + .03 },
        { ...end, opacity: 0, offset: landed + .031 },
        { ...end, opacity: 0 },
      ], timing),
      target.animate([{ opacity: 0 }, { offset: landed, opacity: 0 }, { offset: landed + .001, opacity: 1 }, { opacity: 1 }], timing),
    ]
  })
  // 背景沒有的圖（例如子頁另外排序或篩選過）在圖片陸續落定時淡入，不會最後才一起冒出來
  const late = [...targets].filter(([key, el]) => {
    if (used.has(key)) return false
    const r = el.getBoundingClientRect()
    return r.bottom > visible.top && r.top < visible.bottom && r.right > visible.left && r.left < visible.right
  })
  late.forEach(([, el], i) => {
    const begin = T.lift + .1 + (i / Math.max(1, late.length - 1)) * (T.land - .12 - T.lift - .1)
    flights.push(el.animate([
      { opacity: 0, transform: 'translateY(12px)' },
      { offset: begin, opacity: 0, transform: 'translateY(12px)', easing: EASE.out },
      { offset: begin + .12, opacity: 1, transform: 'none' },
      { opacity: 1, transform: 'none' },
    ], timing))
  })
  return flights
}

// 第三層改寫頂列：標題換成功能名稱，返回鈕回上一層
watchEffect(() => {
  if (mode.value === 'hub') return resetSubBar()
  subBar.title = culling.value ? nav.value.cullTitle : title(mode.value)
  subBar.backLabel = culling.value ? m.value.assets.hub.outputs.title : m.value.features.assets.title
  subBar.back = () => (culling.value ? goTo('assets', 'outputs') : goTo('assets'))
})

/* ---------- 入口上的即時數字 ---------- */
const outputs = computed(() => allOutputs())
const byState = computed(() => OUTPUT_STATES.map((key) => ({ key, count: outputs.value.filter((image) => image.state === key).length })))
const bySource = computed(() => ASSET_SOURCES.map((key) => ({ key, count: state.assets.filter((asset) => asset.source === key).length })))
/* 圖牆鋪滿整個首頁：最新的圖排在離自己角落最近的格子，往外依序排開，展開時才看得到外圍 */
const WALL_ROWS = 4
const WALL_COLUMNS = 12
const WALL_LIMIT = WALL_ROWS * WALL_COLUMNS
const CORNERS: Record<Side, [number, number]> = { outputs: [0, 0], training: [0, 1], poses: [1, 0], outfits: [1, 1] }
const wallCells = Object.fromEntries(sections.map((side) => {
  const [bottom, right] = CORNERS[side]
  const cells = Array.from({ length: WALL_LIMIT }, (_, i) => ({ row: Math.floor(i / WALL_COLUMNS), column: i % WALL_COLUMNS }))
  // 格子比例約為寬 1、高 1.6，依實際距離由近到遠排序
  const distance = ({ row, column }: { row: number; column: number }) => Math.hypot(
    right ? WALL_COLUMNS - 1 - column : column,
    (bottom ? WALL_ROWS - 1 - row : row) * 1.6,
  )
  return [side, cells.sort((a, b) => distance(a) - distance(b)).map(({ row, column }) => ({ gridRow: row + 1, gridColumn: column + 1 }))]
})) as Record<Side, { gridRow: number; gridColumn: number }[]>
/** 首頁只載入裁切範圍內看得到的縮圖；滑過或聚焦區塊時才載入整面，展開前就準備好 */
const primed = reactive(new Set<Side>())
const wallLoading = (side: Side) => (primed.has(side) ? 'eager' : 'lazy')
/** 圖不夠填滿時重複使用，讓展開後整面都有圖 */
function fill<T>(items: T[]) {
  return items.length ? Array.from({ length: WALL_LIMIT }, (_, i) => items[i % items.length]) : []
}
const gallerySources = {
  pose: { key: 'pose:', origin: 'https://ai-pose-gallery.pages.dev/img/' },
  outfit: { key: 'anime:', origin: 'https://ai-costume-anime-gallery.pages.dev/png/' },
} as const
function referenceThumbs(kind: keyof typeof gallerySources) {
  // 預覽模式沒有後端，改用開發伺服器提供的示意圖（desktop/ui/mock/galleries.ts）
  if (!live) return Array.from({ length: WALL_LIMIT }, (_, i) => imageUrl(`mock-${kind}-${i}`) + '?field=thumb')
  const { key, origin } = gallerySources[kind]
  return rows.value
    .filter(({ kind: type, data }) => type === 'reference' && data.source === kind && data.thumb &&
      (data.galleryKeys?.some((value: string) => value.startsWith(key)) || data.origin?.startsWith(origin)))
    .slice(0, WALL_LIMIT)
    .map(row => imageUrl(row.id) + '?field=thumb')
}
const walls = computed(() => ({
  outputs: fill(outputs.value.slice(0, WALL_LIMIT)),
  training: fill(state.assets.slice(0, WALL_LIMIT)),
  poses: fill(referenceThumbs('pose')),
  outfits: fill(referenceThumbs('outfit')),
}))

/* ---------- 跨功能 ---------- */
/** 訓練素材的「建立快照」：到訓練工作台直接開建立器，預選目前這個角色；返回鈕會回到訓練素材 */
function openSnapshot(character: string) {
  handoff.trainSnapshot = { character }
  travel(['lora', 'train'], m.value.assets.hub.training.title)
}

/* ---------- 回饋訊息 ---------- */
const { toast, notify } = useToast()

/* ---------- Esc：逐層收起，最後回上一層 ---------- */
const outputsView = ref<InstanceType<typeof OutputsView>>()
const trainingView = ref<InstanceType<typeof TrainingAssets>>()

function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  // 挑片模式自己處理按鍵
  if (e.key !== 'Escape' || mode.value === 'hub' || culling.value) return
  if (document.querySelector('.shell.is-muted')) return
  if ((e.target as HTMLElement | null)?.closest?.('.fmenu.is-open')) return
  const view = mode.value === 'outputs' ? outputsView.value : trainingView.value
  if (!view?.dismiss()) goTo('assets')
  e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  navigation++
  clearMotion()
  window.removeEventListener('keydown', onKeydown, true)
  resetSubBar()
})
</script>

<template>
  <div ref="root" class="assets reveal" style="--i: 2">
      <div v-if="visitedHub" v-show="mode === 'hub' || movingSide" ref="hub" class="ahub" :inert="!!movingSide">
        <button v-for="side in sections" :key="side" type="button" class="ahub__tile" :class="[side,{'is-moving': movingSide === side}]" @pointerenter="primed.add(side)" @focus="primed.add(side)" @click="primed.add(side); goTo('assets', side)">
          <span class="ahub__text">
            <strong>{{ title(side) }}</strong>
            <span v-if="side==='outputs'||side==='training'" class="ahub__desc">{{ m.assets.hub[side].desc }}</span>
            <span v-else>{{ side==='poses'?'AI Pose Gallery':'AI Costume Anime Gallery' }}</span>
            <span v-if="side==='outputs'" class="ahub__stats">
              <span v-for="item in byState" :key="item.key">{{ m.assets.states[item.key] }} <b>{{ item.count }}</b></span>
            </span>
            <span v-if="side==='training'" class="ahub__stats">
              <span v-for="item in bySource" :key="item.key">{{ m.assets.sources[item.key] }} <b>{{ item.count }}</b></span>
            </span>
            <span class="ahub__go" aria-hidden="true">→</span>
          </span>
          <span class="ahub__wall" aria-hidden="true" :style="{ '--rows': WALL_ROWS, '--columns': WALL_COLUMNS }">
            <template v-if="side === 'outputs' || side === 'training'">
              <AssetThumbnail v-for="(image, i) in walls[side]" :key="i" :image="image" :style="wallCells[side][i]" :loading="wallLoading(side)" :data-wall-key="image.id" />
            </template>
            <template v-else>
              <img v-for="(url, i) in walls[side]" :key="i" :src="url" :style="wallCells[side][i]" :loading="wallLoading(side)" :data-wall-key="url" alt="" draggable="false" decoding="async">
            </template>
          </span>
          <span class="ahub__shade" aria-hidden="true"></span>
        </button>
      </div>

    <!-- 第三層 -->
    <div v-if="visibleChild" :key="visibleChild" class="assets__view" :class="{ 'is-moving': movingSide }" :inert="!!movingSide">
      <OutputsView v-if="visibleChild === 'outputs'" ref="outputsView" :cull="culling" @notify="notify" @cull="(open) => (open ? goTo('assets', 'outputs', 'cull') : goTo('assets', 'outputs'))" />
      <ReferenceGallery v-else-if="visibleChild==='poses'||visibleChild==='outfits'" :kind="visibleChild==='poses'?'pose':'outfit'" />
      <TrainingAssets v-else ref="trainingView" @notify="notify" @snapshot="openSnapshot" />
    </div>

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.assets {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

.assets > .rtoast {
  z-index: 13;
}

.assets__view {
  height: 100%;
}

/* 轉場時子頁自成一層，工具列和底部操作列不會浮到首頁區塊上 */
/* 飛行中的圖片複本 */
.assets__fly {
  position: absolute;
  inset: 0;
  z-index: 12;
  overflow: hidden;
  pointer-events: none;
}

.assets__fly > * {
  position: absolute;
  display: block;
  margin: 0;
  object-fit: cover;
  will-change: left, top, width, height, opacity;
}

.assets__view.is-moving {
  position: relative;
  z-index: 0;
}

.ahub {position:absolute;inset:0;z-index:2;isolation:isolate;overflow:hidden;background:var(--line-strong)}
.ahub__tile {--tile-bg:var(--card);position:absolute;inset:0;width:100%;height:100%;padding:0;color:var(--text);background:var(--tile-bg);text-align:left}
.ahub__tile.outputs {clip-path:polygon(0 0,56% 0,50% 50%,0 50%)}
.ahub__tile.training {--tile-bg:var(--bg-raise);clip-path:polygon(calc(56% + 1px) 0,100% 0,100% 50%,calc(50% + 1px) 50%)}
.ahub__tile.poses {--tile-bg:var(--bg-raise);clip-path:polygon(0 calc(50% + 1px),50% calc(50% + 1px),44% 100%,0 100%)}
.ahub__tile.outfits {clip-path:polygon(calc(50% + 1px) calc(50% + 1px),100% calc(50% + 1px),100% 100%,calc(44% + 1px) 100%)}
.ahub__tile.is-moving {z-index:2}
.ahub__text {position:absolute;z-index:1;left:5%;top:25%;width:37%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:flex-start;gap:8px;transition:opacity .25s}
.training .ahub__text,.outfits .ahub__text {left:60%}
.poses .ahub__text,.outfits .ahub__text {top:75%}
.ahub__text strong {font-size:clamp(22px,3.5vw,60px);font-weight:900;line-height:1.15;transform:skewX(-8deg)}
.ahub__text>span {font-size:clamp(12px,1.15vw,16px);color:var(--text-2)}
.ahub__stats {display:flex;flex-wrap:wrap;gap:4px 14px}
.ahub__go {border:1px solid var(--line-strong);margin-top:5px;padding:1px 18px;transform:skewX(-8deg)}
.ahub__tile:hover .ahub__go,.ahub__tile:focus-visible .ahub__go {color:var(--on-accent);background:var(--accent)}
.ahub__wall {position:absolute;inset:0;overflow:hidden;display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));grid-template-rows:repeat(var(--rows),minmax(0,1fr));opacity:.32;pointer-events:none}
.ahub__wall img,.ahub__wall i {display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:cover}
/* 文字那一側的圖淡到幾乎看不見；展開時整層淡掉，整面圖一樣清楚 */
.ahub__shade {position:absolute;inset:0;pointer-events:none;background:linear-gradient(to right,color-mix(in srgb,var(--tile-bg) 80%,transparent),transparent 56%)}
.training .ahub__shade,.outfits .ahub__shade {background:linear-gradient(to right,var(--tile-bg) 44%,color-mix(in srgb,var(--tile-bg) 80%,transparent) 44%,transparent)}
@media(max-width:600px),(max-height:430px){.ahub__desc,.ahub__stats{display:none}.ahub__text{overflow-wrap:anywhere}.ahub__text strong{font-size:clamp(18px,5vw,28px)}}
</style>
