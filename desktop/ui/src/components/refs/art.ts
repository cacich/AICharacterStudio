import { live } from '../../data/workstation'
import { photo, smallPhoto } from '../../data/production'
import type { RefArt } from '../../data/refsStore'

/**
 * 示意圖：依色相與種子產生的抽象畫面，讓每張縮圖看起來不一樣。
 * 串接後把用到這個背景的 <i> 換成 <img> 即可。
 */
/** 和 artwork() 相同，但實際圖片改用縮圖：給卡片、作品牆、頭像、選擇器這類小格子用。大圖檢視仍用 artwork()。 */
export function tileArt(hue: number, seed: number, fit: 'contain' | 'cover' = 'contain') {
  if (!live && seed >= 0) return artwork(hue, seed, fit)
  const url = smallPhoto(seed)
  return url ? 'center / ' + fit + ' no-repeat url(' + JSON.stringify(url) + ')' : 'var(--card)'
}

export function artwork(hue: number, seed: number, fit: 'contain' | 'cover' = 'contain') {
  // 負數 seed 是實際圖片的代號（預覽模式上傳的封面也是）
  if(live||seed<0){const url=photo(seed);return url?'center / '+fit+' no-repeat url('+JSON.stringify(url)+')':'var(--card)'}
  const r = (n: number) => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  const at = (n: number) => `${Math.round(8 + r(n) * 84)}% ${Math.round(8 + r(n + 0.5) * 84)}%`
  const h = (offset: number) => (hue + offset + 360) % 360
  return [
    `radial-gradient(circle at ${at(1)}, hsl(${h(0)} 90% 78% / 0.95), transparent ${Math.round(28 + r(2) * 18)}%)`,
    `radial-gradient(circle at ${at(3)}, hsl(${h(58)} 74% 60% / 0.9), transparent ${Math.round(32 + r(4) * 20)}%)`,
    `radial-gradient(circle at ${at(5)}, hsl(${h(-44)} 64% 44% / 0.9), transparent ${Math.round(30 + r(6) * 22)}%)`,
    `linear-gradient(${Math.round(110 + r(7) * 140)}deg, hsl(${h(-30)} 50% 32%), hsl(${h(22)} 46% 13%))`,
  ].join(', ')
}

export type RatioKind = 'portrait' | 'landscape' | 'square'

export function ratioKind(art: Pick<RefArt, 'width' | 'height'>): RatioKind {
  if (Math.abs(art.width - art.height) / Math.max(art.width, art.height) < 0.08) return 'square'
  return art.width > art.height ? 'landscape' : 'portrait'
}

const COMMON: [number, number][] = [
  [1, 1],
  [4, 5],
  [3, 4],
  [2, 3],
  [9, 16],
  [4, 7],
  [1, 2],
]

/** 最接近的常見比例，例如 2:3、16:9 */
export function ratioLabel(art: Pick<RefArt, 'width' | 'height'>) {
  const wide = art.width >= art.height
  const value = Math.min(art.width, art.height) / Math.max(art.width, art.height)
  const [a, b] = COMMON.reduce((best, pair) => (Math.abs(pair[0] / pair[1] - value) < Math.abs(best[0] / best[1] - value) ? pair : best))
  return wide ? `${b}:${a}` : `${a}:${b}`
}

/**
 * 示意模式給放大檢視用的整張圖：和 artwork() 同樣的色相與種子，畫成 SVG，
 * 讓沒有實際檔案的示意素材也能在檢視器裡顯示與切換。
 */
export function mockPicture(hue: number, seed: number, width = 1024, height = 1024) {
  const r = (n: number) => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  const h = (offset: number) => (hue + offset + 360) % 360
  const spot = (n: number, light: string, size: number) =>
    `<radialGradient id="g${n}" cx="${Math.round(8 + r(n) * 84)}%" cy="${Math.round(8 + r(n + 0.5) * 84)}%" r="${size}%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="bg" gradientTransform="rotate(${Math.round(20 + r(7) * 140)} .5 .5)"><stop offset="0" stop-color="hsl(${h(-30)},50%,32%)"/><stop offset="1" stop-color="hsl(${h(22)},46%,13%)"/></linearGradient>
${spot(1, `hsl(${h(0)},90%,78%)`, 40)}${spot(3, `hsl(${h(58)},74%,60%)`, 46)}${spot(5, `hsl(${h(-44)},64%,44%)`, 48)}</defs>
<rect width="100%" height="100%" fill="url(#bg)"/><rect width="100%" height="100%" fill="url(#g5)"/><rect width="100%" height="100%" fill="url(#g3)"/><rect width="100%" height="100%" fill="url(#g1)"/></svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}
