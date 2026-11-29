/**
 * 全站轉場的節奏：緩動曲線、時長，以及 WAAPI 與 View Transitions 的共用寫法。
 * 這裡是唯一的來源；載入時寫成 :root 的 --ease-* 與 --dur-*，CSS 與 <Transition :duration> 取同一組數值。
 * hover、配色切換這類細小回饋仍各自寫在元件裡。
 */
import { nextTick } from 'vue'
import { isReducedMotion } from './useSettings'

export const EASE = {
  /** 進場、浮上來：快速起步、停在定位前減速 */
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  /** 版面從一處移到另一處（入口放大、立繪飛行、收回）：起步與收尾都放慢 */
  io: 'cubic-bezier(0.76, 0, 0.24, 1)',
} as const

export const DURATION = {
  /** 退場、淡出 */
  fast: 150,
  /** 淡入、浮層開關、小幅位移 */
  base: 260,
  /** 抽屜、對話框、收回卡片 */
  slide: 360,
  /** 入口放大、封面放大、整塊版面移動 */
  move: 460,
} as const

export type DurationName = keyof typeof DURATION

{
  const root = document.documentElement
  for (const [name, value] of Object.entries(EASE)) root.style.setProperty(`--ease-${name}`, value)
  for (const [name, value] of Object.entries(DURATION)) root.style.setProperty(`--dur-${name}`, `${value}ms`)
}

/** 給 <Transition :duration> 與計時器：精簡動態時回傳 0 */
export function motionMs(name: DurationName) {
  return isReducedMotion() ? 0 : DURATION[name]
}

/**
 * 關閉彈窗：先播收回成一條線的動畫，播完才執行 done（例如通知外層把彈窗移除）。
 * 直接移除的話，關閉動畫來不及播。
 */
const closingDialogs = new WeakSet<HTMLDialogElement>()
export async function closeDialog(dialog: HTMLDialogElement | undefined, done: () => void) {
  if (!dialog?.open) return done()
  if (closingDialogs.has(dialog)) return
  closingDialogs.add(dialog)
  const wasInert = dialog.inert
  dialog.inert = true
  const duration = motionMs('base')
  let exit: Animation | undefined
  try {
    if (duration) {
      const style = getComputedStyle(dialog)
      exit = dialog.animate([
        { clipPath: style.clipPath, opacity: style.opacity },
        { clipPath: 'inset(calc(50% - 1px) 0)', opacity: 0 },
      ], { duration, easing: EASE.io, fill: 'forwards' })
      // 背景分頁的動畫可能暫停，仍要讓關閉操作完成。
      await Promise.race([exit.finished.catch(() => {}), wait(duration + 120)])
    }
  } finally {
    dialog.close()
    exit?.cancel()
    dialog.inert = wasInert
    closingDialogs.delete(dialog)
    done()
  }
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * 播放一段 WAAPI 動畫，預設停在最後一格、使用空間轉場的曲線。
 * 分頁在背景時動畫時間軸不會前進，加上計時器保底，避免轉場卡在半途；被取消的動畫也視為結束。
 */
export function play(el: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  const done = el.animate(frames, { fill: 'both', easing: EASE.io, ...timing }).finished.then(
    () => {},
    () => {},
  )
  const total = Number(timing.duration ?? 0) + Number(timing.delay ?? 0)
  return Promise.race([done, wait(total + 120)])
}

let morphRun = 0

/**
 * 清單 ↔ 詳情的封面放大（View Transitions）。不支援或精簡動態時直接換畫面。
 * back 為收回：html 會帶 vt-back，讓各頁把收回的動作做得比展開快。
 * begin 在擷取舊畫面前執行（例如標出要放大的卡片），end 在這次轉場結束後執行；
 * 連續觸發時只有最後一次會收尾。
 */
export function viewMorph(apply: () => void, options: { back?: boolean; begin?: () => void; end?: () => void } = {}) {
  if (typeof document.startViewTransition !== 'function' || isReducedMotion()) return apply()
  const run = ++morphRun
  const root = document.documentElement
  options.begin?.()
  root.classList.toggle('vt-back', !!options.back)
  const transition = document.startViewTransition(async () => {
    apply()
    await nextTick()
  })
  // 轉場被打斷（例如視窗大小改變）時這兩個 promise 會失敗，畫面本身已經換好，不需要處理
  transition.ready.catch(() => {})
  transition.finished
    .catch(() => {})
    .finally(() => {
      if (run !== morphRun) return
      root.classList.remove('vt-back')
      options.end?.()
    })
}
