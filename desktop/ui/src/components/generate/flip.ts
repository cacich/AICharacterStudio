/**
 * 「從被點的東西放大成面板，關閉時縮回去」的轉場，選圖面板與對話設定視窗共用。
 * 給 <Transition :css="false"> 的 enter / leave 用；用計時器結束轉場，
 * 因為分頁在背景時動畫不會送出結束事件。
 */
import { DURATION, EASE } from '../../composables/motion'
import { isReducedMotion } from '../../composables/useSettings'

export interface FlipParts {
  /** 會放大、縮小的面板（transform-origin 要設成 0 0） */
  panel: string
  /** 面板裡的內容：放大途中會被拉變形，等面板差不多到位再浮現 */
  inner: string
  /** 背後的遮罩 */
  shade: string
}

const OPEN_MS = DURATION.move
const CLOSE_MS = DURATION.slide

function frames(panel: HTMLElement, from: DOMRect | null): Keyframe[] {
  const to = panel.getBoundingClientRect()
  // 來源已經不在畫面上：改成單純浮上來
  if (!from || !to.width || !to.height) return [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }]
  return [
    { opacity: 0.35, transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
    { opacity: 1, transform: 'none' },
  ]
}

function find(el: Element, parts: FlipParts) {
  return {
    panel: el.querySelector<HTMLElement>(parts.panel),
    inner: el.querySelector<HTMLElement>(parts.inner),
    shade: el.querySelector<HTMLElement>(parts.shade),
  }
}

export function flipEnter(el: Element, done: () => void, parts: FlipParts, origin: () => DOMRect | null) {
  const { panel, inner, shade } = find(el, parts)
  if (isReducedMotion() || !panel) return done()
  panel.animate(frames(panel, origin()), { duration: OPEN_MS, easing: EASE.out })
  inner?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: OPEN_MS })
  shade?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.7 })
  window.setTimeout(done, OPEN_MS)
}

export function flipLeave(el: Element, done: () => void, parts: FlipParts, origin: () => DOMRect | null) {
  const { panel, inner, shade } = find(el, parts)
  if (isReducedMotion() || !panel) return done()
  const [small, full] = frames(panel, origin())
  panel.animate([full, { ...small, opacity: 0 }], { duration: CLOSE_MS, easing: EASE.io, fill: 'forwards' })
  inner?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS * 0.35, fill: 'forwards' })
  shade?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS, fill: 'forwards' })
  window.setTimeout(done, CLOSE_MS)
}
