import { contrastRatio, luminance, mixHex } from './color'

/**
 * 「自訂」外觀模式：使用者只選背景與前景（主要文字）兩個顏色，
 * 其餘層次從這兩個顏色推算，寫成 :root 的行內 CSS 變數，蓋過 style.css 的白天／黑夜配色。
 * 白天、黑夜維持 style.css 原本的一種配色，不寫行內樣式。
 */
export interface CustomColors {
  bg: string
  fg: string
}

export const DEFAULT_CUSTOM: CustomColors = { bg: '#f5f3ed', fg: '#2f312d' }

/** 背景夠亮就以白天為基底（狀態色、陰影、主色調的白天版本），否則以黑夜為基底 */
export function customBase(colors: CustomColors): 'light' | 'dark' {
  return luminance(colors.bg) > 0.18 ? 'light' : 'dark'
}

/** 從 fg 往 bg 調淡，但對每一層底色至少保留 min 的對比；不夠時往 fg 拉回 */
function softened(fg: string, bg: string, amount: number, layers: string[], min: number) {
  for (let t = amount; t > 0; t -= 0.02) {
    const color = mixHex(fg, bg, t)
    if (layers.every((layer) => contrastRatio(color, layer) >= min)) return color
  }
  return fg
}

function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** 推算出的 CSS 變數；淺色底的層次往白色提亮，深色底往前景色提亮，和原本白天、黑夜的做法一致 */
export function customTokens(colors: CustomColors): Record<string, string> {
  const { bg, fg } = colors
  const light = customBase(colors) === 'light'
  const raise = light ? mixHex(bg, '#ffffff', 0.4) : mixHex(bg, fg, 0.025)
  const card = light ? mixHex(bg, '#ffffff', 0.6) : mixHex(bg, fg, 0.045)
  const hover = light ? mixHex(bg, '#ffffff', 0.9) : mixHex(bg, fg, 0.085)
  const layers = [bg, raise, card]
  return {
    '--bg': bg,
    '--bg-raise': raise,
    '--card': card,
    '--card-hover': hover,
    '--text': fg,
    // 次要文字至少 6:1、小字至少 4.5:1（對三層底色都是），兩層才分得出來
    '--text-2': softened(fg, bg, 0.34, layers, 6),
    '--text-3': softened(fg, bg, 0.46, layers, 4.5),
    '--line': alpha(fg, light ? 0.13 : 0.09),
    '--line-strong': alpha(fg, light ? 0.34 : 0.22),
    '--grid': alpha(fg, light ? 0.05 : 0.035),
  }
}

/** 啟動畫面（index.html）在 Vue 載入前用的自訂配色，由 useSettings 寫入 */
export const BOOT_CUSTOM_KEY = 'character-studio-ui:custom-colors'
