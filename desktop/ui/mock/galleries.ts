/**
 * 預覽模式（Vite 開發伺服器）用的動作與服飾圖庫假資料。
 * 正式介面向後端的 referenceGallery 讀目錄、從 /files/<id> 讀圖；預覽模式沒有後端，
 * 由 vite.config.ts 的開發中介層改用這裡的目錄與向量示意圖回應。只在 `vite` 開發時載入，不會打包進正式介面。
 */

export type GalleryKind = 'pose' | 'outfit'

export interface MockGalleryItem {
  key: string
  id: string
  library: string
  name: string
  category?: string
  family?: string
  angle?: string
  group?: string
  keywords?: string
  /** 沒有本機圖、只有文字索引的項目不帶 file */
  file?: string
  width: number
  height: number
}

const COUNT = 300
const WIDTH = 600
const HEIGHT = 800

const POSE_CATEGORIES = ['站姿', '坐姿', '動作', '跳躍', '回眸', '伸展']
const POSE_FAMILIES = ['日常', '戰鬥', '舞蹈']
const POSE_ANGLES = ['正面', '斜側', '側面', '背面']
const OUTFIT_CATEGORIES = ['制服', '洋裝', '和風', '外套', '運動服', '禮服']

/** 固定種子的亂數，每次產生的假資料都一樣 */
function seeded(seed: number) {
  let value = seed * 9301 + 49297
  return () => {
    value = (value * 9301 + 49297) % 233280
    return value / 233280
  }
}

// 和實際圖庫一樣混入只有文字索引的項目；前 48 筆都有圖，供首頁背景與轉場對位
const indexOnly = (i: number) => i >= 48 && i % 3 === 1

function makeItems(kind: GalleryKind): MockGalleryItem[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const serial = String(i + 1).padStart(4, '0')
    if (kind === 'pose') {
      const category = POSE_CATEGORIES[Math.floor(i / 4) % POSE_CATEGORIES.length]
      return {
        key: `pose:${serial}`,
        id: `P-${serial}`,
        library: 'AI Pose Gallery',
        name: `${category} ${Math.floor(i / 4) + 1}`,
        category,
        family: POSE_FAMILIES[Math.floor(i / 8) % POSE_FAMILIES.length],
        angle: POSE_ANGLES[i % POSE_ANGLES.length],
        group: `pose-${Math.floor(i / 4)}`,
        keywords: `${category} 示意`,
        file: indexOnly(i) ? undefined : `mock-pose-${i}`,
        width: WIDTH,
        height: HEIGHT,
      }
    }
    const category = OUTFIT_CATEGORIES[i % OUTFIT_CATEGORIES.length]
    return {
      key: `anime:${serial}`,
      id: `C-${serial}`,
      library: 'AI Costume Anime Gallery',
      name: `${category} ${Math.floor(i / OUTFIT_CATEGORIES.length) + 1}`,
      category,
      keywords: `${category} 示意`,
      file: indexOnly(i) ? undefined : `mock-outfit-${i}`,
      width: WIDTH,
      height: HEIGHT,
    }
  })
}

export const mockGalleries: Record<GalleryKind, MockGalleryItem[]> = {
  pose: makeItems('pose'),
  outfit: makeItems('outfit'),
}

const background = (hue: number) => `
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue} 60% 86%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 55% 70%)"/>
  </linearGradient></defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>`

/** 關節角度略有不同的火柴人 */
function poseSvg(index: number) {
  const rand = seeded(index + 1)
  const hue = Math.floor(rand() * 360)
  const ink = `hsl(${hue} 45% 28%)`
  const swing = (range: number) => (rand() - .5) * range
  const hip = { x: 300 + swing(40), y: 470 }
  const neck = { x: hip.x + swing(60), y: 250 }
  const limb = (from: { x: number; y: number }, angle: number, length: number) => ({
    x: from.x + Math.sin(angle) * length,
    y: from.y + Math.cos(angle) * length,
  })
  const arm = (side: number) => {
    const elbow = limb(neck, side * (.5 + rand() * 1.9), 115)
    return [elbow, limb(elbow, side * (.2 + rand() * 2.4), 105)]
  }
  const leg = (side: number) => {
    const knee = limb(hip, side * (.1 + rand() * .7), 145)
    return [knee, limb(knee, side * swing(.9), 140)]
  }
  const path = (points: { x: number; y: number }[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const [leftElbow, leftHand] = arm(-1)
  const [rightElbow, rightHand] = arm(1)
  const [leftKnee, leftFoot] = leg(-1)
  const [rightKnee, rightFoot] = leg(1)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}">${background(hue)}
  <ellipse cx="300" cy="${HEIGHT - 60}" rx="170" ry="22" fill="${ink}" opacity=".15"/>
  <g fill="none" stroke="${ink}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
    <path d="${path([neck, hip])}"/>
    <path d="${path([neck, leftElbow, leftHand])}"/><path d="${path([neck, rightElbow, rightHand])}"/>
    <path d="${path([hip, leftKnee, leftFoot])}"/><path d="${path([hip, rightKnee, rightFoot])}"/>
  </g>
  <circle cx="${neck.x + swing(20)}" cy="${neck.y - 75}" r="56" fill="${ink}"/>
</svg>`
}

/** 幾種服裝剪影，配色與細節依編號變化 */
function outfitSvg(index: number) {
  const rand = seeded(index + 101)
  const hue = Math.floor(rand() * 360)
  const cloth = `hsl(${(hue + 180) % 360} 50% 42%)`
  const trim = `hsl(${(hue + 200) % 360} 70% 88%)`
  const shapes = [
    // 洋裝
    `<path d="M240 190 L360 190 L380 330 L470 690 L130 690 L220 330 Z" fill="${cloth}"/>
     <path d="M220 330 L380 330" stroke="${trim}" stroke-width="18"/>`,
    // 和風
    `<path d="M200 190 L400 190 L470 330 L410 360 L400 700 L200 700 L190 360 L130 330 Z" fill="${cloth}"/>
     <path d="M255 190 L300 330 L345 190" fill="none" stroke="${trim}" stroke-width="16"/>
     <rect x="198" y="400" width="204" height="56" fill="${trim}"/>`,
    // 外套
    `<path d="M210 190 L390 190 L480 300 L440 640 L380 640 L380 700 L220 700 L220 640 L160 640 L120 300 Z" fill="${cloth}"/>
     <path d="M300 200 L300 700" stroke="${trim}" stroke-width="10"/>
     <circle cx="320" cy="360" r="12" fill="${trim}"/><circle cx="320" cy="460" r="12" fill="${trim}"/>`,
    // 制服
    `<path d="M220 190 L380 190 L450 300 L410 330 L390 440 L210 440 L190 330 L150 300 Z" fill="${cloth}"/>
     <path d="M200 440 L400 440 L450 650 L150 650 Z" fill="${trim}" opacity=".85"/>
     <path d="M270 190 L300 260 L330 190" fill="${trim}"/>`,
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}">${background(hue)}
  <path d="M300 110 L300 170 M250 150 Q300 90 350 150" fill="none" stroke="hsl(${hue} 30% 35%)" stroke-width="10" stroke-linecap="round"/>
  ${shapes[index % shapes.length]}
</svg>`
}

/** `mock-pose-3`、`mock-outfit-12` 這類檔案代號對應的示意圖；不是假資料的代號時回傳 undefined */
export function mockGalleryImage(file: string) {
  const match = /^mock-(pose|outfit)-(\d+)$/.exec(file)
  if (!match) return undefined
  const index = Number(match[2])
  return match[1] === 'pose' ? poseSvg(index) : outfitSvg(index)
}
