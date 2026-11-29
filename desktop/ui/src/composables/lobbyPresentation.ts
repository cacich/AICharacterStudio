/**
 * 功能大廳「只看背景」的收起／展開轉場。
 * 收起：品牌與大廳標題故障消失、右上工具列淡出、每張入口左右收成一條線再上下收成一點後消失，
 * 介面全部消失後背景的半透明蓋層才淡掉，露出原色。展開時把同一條時間軸整段倒放。
 */
import { DURATION, EASE, wait } from './motion'

/** 文字故障消失 */
const GLITCH_MS = 340
/** 工具列淡出 */
const TOOL_MS = 200
/** 入口：左右邊向中間合成一條線 */
const LINE_MS = 200
/** 入口：線上下合成一個點 */
const DOT_MS = 150
/** 入口：點消失 */
const VANISH_MS = 90
const CARD_MS = LINE_MS + DOT_MS + VANISH_MS
/** 相鄰入口錯開的時間 */
const CARD_STAGGER = 30
/** 背景在最後一個點消失前就開始轉為原色，兩段之間不留空檔 */
const WALL_OVERLAP = DOT_MS + VANISH_MS
/** 背景從半透明轉為原色 */
const WALL_MS = 420

interface Part {
  el: Element
  frames: Keyframe[]
  delay: number
  duration: number
  easing?: string
  pseudoElement?: string
}

function glitchFrames(): Keyframe[] {
  const root = getComputedStyle(document.documentElement)
  const a = root.getPropertyValue('--glitch-a').trim() || '#00e5ff'
  const b = root.getPropertyValue('--glitch-b').trim() || '#ff2e6c'
  // 色偏用 text-shadow：drop-shadow 濾鏡與霧面卡片同時合成時，第一次播放會頓一下
  const split = (px: number) => `${-px}px 0 ${a}, ${px}px 0 ${b}`
  const step = 'steps(1, end)'
  return [
    { offset: 0, opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', translate: '0px 0px', textShadow: split(0), easing: step },
    { offset: 0.1, opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', translate: '-6px 0px', textShadow: split(4), easing: step },
    { offset: 0.22, opacity: 0.85, clipPath: 'inset(18% 0% 44% 0%)', translate: '12px 0px', textShadow: split(6), easing: step },
    { offset: 0.34, opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', translate: '-3px 0px', textShadow: split(2), easing: step },
    { offset: 0.46, opacity: 0.55, clipPath: 'inset(58% 0% 8% 0%)', translate: '-18px 0px', textShadow: split(8), easing: step },
    { offset: 0.58, opacity: 1, clipPath: 'inset(4% 0% 62% 0%)', translate: '22px 0px', textShadow: split(5), easing: step },
    { offset: 0.7, opacity: 0.4, clipPath: 'inset(36% 0% 30% 0%)', translate: '-10px 0px', textShadow: split(9), easing: step },
    { offset: 0.82, opacity: 0.7, clipPath: 'inset(72% 0% 14% 0%)', translate: '30px 0px', textShadow: split(4), easing: step },
    { offset: 0.92, opacity: 0.25, clipPath: 'inset(46% 0% 50% 0%)', translate: '-40px 0px', textShadow: split(10), easing: step },
    { offset: 1, opacity: 0, clipPath: 'inset(50% 0% 50% 0%)', translate: '60px 0px', textShadow: split(0) },
  ]
}

/**
 * 入口卡片：保持斜度，先在自身座標左右收成 3px 的線，再上下收成一個點後消失。
 * 只動 transform 與 opacity，交給合成器播放；霧面卡片若逐格重繪底色或陰影會卡頓。
 */
function cardFrames(card: HTMLElement): Keyframe[] {
  const slant = getComputedStyle(card).getPropertyValue('--studio-slant').trim() || '-10deg'
  const lineX = 3 / Math.max(card.offsetWidth, 3)
  const dotY = 4 / Math.max(card.offsetHeight, 4)
  const t = (scaleX: number, scaleY: number) => `skewX(${slant}) scale(${scaleX}, ${scaleY})`
  return [
    { offset: 0, transform: t(1, 1), opacity: 1, easing: EASE.io },
    { offset: LINE_MS / CARD_MS, transform: t(lineX, 1), opacity: 1, easing: EASE.io },
    { offset: (LINE_MS + DOT_MS) / CARD_MS, transform: t(lineX, dotY), opacity: 1 },
    { offset: 1, transform: t(0, 0), opacity: 0 },
  ]
}

function buildTimeline(shell: HTMLElement, tools: HTMLElement[]) {
  const parts: Part[] = []
  for (const tool of tools) {
    parts.push({ el: tool, frames: [{ opacity: 1 }, { opacity: 0 }], delay: 0, duration: TOOL_MS, easing: 'linear' })
  }
  const glitch = glitchFrames()
  shell.querySelectorAll('.lobby .brand, .lobby .lobby__title').forEach((el, i) => {
    parts.push({ el, frames: glitch, delay: i * 70, duration: GLITCH_MS, easing: 'linear' })
  })
  // 只處理在畫面內看得到的入口，畫面外的直接跟著收起
  const cards = Array.from(shell.querySelectorAll<HTMLElement>('.lobby .rail .card'))
  const visible = cards.filter((card) => {
    const rect = card.getBoundingClientRect()
    return rect.right > 0 && rect.left < innerWidth
  })
  visible.forEach((card, i) => {
    const delay = i * CARD_STAGGER
    parts.push({ el: card, frames: cardFrames(card), delay, duration: CARD_MS, easing: 'linear' })
    // 主色層在收成線的途中蓋上，線才是乾淨的主色
    const beam = card.querySelector('.card__beam')
    if (beam) parts.push({ el: beam, frames: [{ opacity: 0 }, { opacity: 1 }], delay, duration: LINE_MS * 0.7, easing: 'linear' })
  })
  for (const card of cards) if (!visible.includes(card)) {
    parts.push({ el: card, frames: [{ opacity: 1 }, { opacity: 0 }], delay: 0, duration: DURATION.fast, easing: 'linear' })
  }
  const uiEnd = Math.max(0, ...parts.map((p) => p.delay + p.duration))
  const wallDelay = Math.max(0, uiEnd - WALL_OVERLAP)
  const veil = shell.querySelector('.lobby .bg-photo__veil')
  if (veil) parts.push({ el: veil, frames: [{ opacity: 1 }, { opacity: 0 }], delay: wallDelay, duration: WALL_MS, easing: 'ease-in-out' })
  parts.push({ el: shell, pseudoElement: '::after', frames: [{ opacity: 1 }, { opacity: 0 }], delay: wallDelay, duration: WALL_MS, easing: 'ease-in-out' })
  const total = wallDelay + WALL_MS
  return { parts, total }
}

export interface InterfaceTransition {
  /** 轉場播完（或背景分頁的保底計時到）時完成 */
  finished: Promise<void>
  /** 收尾：狀態切換套用到畫面後再取消動畫，避免閃一下 */
  cancel: () => void
}

/**
 * 播放首頁介面的收起（hide = true）或展開（hide = false）。
 * 展開時整條時間軸倒放：先讓背景回到半透明，再依相反順序讓入口、標題與工具列出現。
 * 呼叫前，展開時要先讓介面元素重新顯示；動畫立即以 fill both 蓋住初始畫面。
 */
export function playInterfaceTransition(shell: HTMLElement, tools: HTMLElement[], hide: boolean): InterfaceTransition {
  const { parts, total } = buildTimeline(shell, tools)
  const animations = parts.map((part) =>
    part.el.animate(part.frames, {
      duration: part.duration,
      delay: hide ? part.delay : total - part.delay - part.duration,
      easing: part.easing ?? EASE.io,
      direction: hide ? 'normal' : 'reverse',
      fill: 'both',
      pseudoElement: part.pseudoElement,
    }),
  )
  const done = Promise.all(animations.map((a) => a.finished.then(() => {}, () => {}))).then(() => {})
  return {
    finished: Promise.race([done, wait(total + 120)]),
    cancel: () => animations.forEach((a) => a.cancel()),
  }
}
