import {live} from './workstation'
import {desk, externalUrl, imageUrl, row} from './production'
import {graphs as realGraphs, flowModes} from './catalog'
/** 工作流管理與參考資源共用已保存的版本清單。 */
import { computed, reactive, watch } from 'vue'
import type { JobGraph } from './jobGraph'
import { useAssetsStore } from './assetsStore'
import { useRefsStore, type LibraryWorkflow, type RefArt } from './refsStore'
import { buildRefGraph, type Technique } from './refGraph'

export type WfFormat = 'canvas' | 'api'
export const WF_FORMATS: WfFormat[] = ['canvas', 'api']

/** 這個版本是怎麼進來的：匯入 JSON，或從參考資源的作品另存 */
export type WfOrigin = 'import' | 'refs'
export const WF_ORIGINS: WfOrigin[] = ['import', 'refs']

/** 一種節點結構（由結構指紋決定） */
export interface WfStructure {
  techniques: Technique[]
  base: 'ckpt' | 'unet'
  lora: boolean
}

export interface WfLora {
  name: string
  weight: number | null
  clip: number | null
}

/** 工作流裡寫死的主要輸入 */
export interface WfParams {
  model: string
  loras: WfLora[]
  sampler: string
  scheduler: string
  steps: number
  cfg: number
  denoise: number
  /** 第一段採樣的 Latent 尺寸 */
  width: number
  height: number
  positive: string
  negative: string
}

/** 一張成品圖 */
export interface WfShot {
  id: string
  file: string
  originalUrl?: string
  /** 詳情頁主視覺用的顯示版（長寬不超過 4K 的 JPEG）；原圖多是 4K PNG，轉場中解碼會掉格 */
  displayUrl?: string
  /** 示意圖的色相與變化種子；卡片封面與作品牆以 tileArt() 畫成縮圖 */
  hue: number
  seed: number
  width: number
  height: number
  /** outputs：自己用這個工作流生成的；refs：參考資源裡結構相同的作品 */
  from: 'outputs' | 'refs'
  /** outputs 是版本（library 的 id），refs 是結構指紋 */
  owner: string
  at: number
  /** 保留或收藏過的圖，封面優先用這些 */
  starred: boolean
}

/** library 以外、管理介面自己需要的資料 */
export interface WfExtra {
  /** 已存版本須略過停用節點時，匯出此副本，原檔留給歷史任務核對 */
  exportJson?: string
  /** 所屬的工作流（同名的版本是同一組）；改名後不變，拿來當網址 */
  group: string
  format: WfFormat
  origin: WfOrigin
  createdAt: number
  note: string
  uses: number
  /** 匯入時的檔名，或另存時的那張作品 */
  file: string
  /** 生成紀錄裡記下的「名稱 版本」；改名之後仍用它對回當時的產出 */
  outputKey: string
  params: WfParams
  /** 只存在這裡的示意成品圖 */
  samples: WfShot[]
}

export interface WfVersion {
  entry: LibraryWorkflow
  extra: WfExtra
  structure: WfStructure
  nodeCount: number
}

export interface WfGroup {
  id: string
  name: string
  /** 由舊到新 */
  versions: WfVersion[]
  /** 預設版本：卡片與詳情頁先顯示它，沒有指定就是最新的 */
  head: WfVersion
  latest: WfVersion
}

/** 版本之間的差異 */
export interface WfDiff {
  sameStructure: boolean
  added: string[]
  removed: string[]
  /** from 是 null 代表新增的參數，to 是 null 代表移除 */
  changes: { node: string; key: string; from: string | null; to: string | null }[]
}

/** 準備匯入的檔案（解析結果） */
export interface WfCandidate {
  file: string
  /** KB */
  size: number
  format: WfFormat
  fingerprint: string
  setting: string
  structure: WfStructure
  params: WfParams
  graph: JobGraph
}

export type ImportCase = 'exact' | 'similar' | 'fresh'

/** 示意解析時的指定條件；都不給就依檔名決定 */
export interface ImportHint {
  format?: WfFormat | null
  kind?: ImportCase
  /** 要對上哪一個工作流（名稱） */
  target?: string
  /** 全新的工作流要用的結構 */
  structure?: WfStructure
}

/* ---------- 可重現的亂數 ---------- */
function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261127)
const between = (min: number, max: number) => min + rand() * (max - min)

const hashOf = (text: string) => [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7)

const refs = useRefsStore()
const assets = useAssetsStore()
const library = refs.state.library

const DAY = 86_400_000
const now = Date.now()

const ANIMA = 'Anima Base v1.0'
const NOOB = 'NoobAI-XL 1.1'
const ILLU = 'Illustrious-XL v2.0'
const KREA = 'Krea 2 Turbo'
const MOSS = 'MOSS Image Heal'

const NEGATIVE = 'worst quality, low quality, bad anatomy, extra fingers, text, watermark, signature'

const state = reactive({
  extras: {} as Record<string, WfExtra>,
  /** 參考資源那邊沒有的結構（沒有對應的作品） */
  structures: {} as Record<string, WfStructure>,
  /** 各個工作流指定的預設版本（library 的 id） */
  defaults: {} as Record<string, string>,
  /** 剛加進來的工作流，卡片會亮一下 */
  fresh: null as string | null,
})

/* ---------- 版本號、指紋 ---------- */
export const versionNo = (version: string) => Number(/\d+/.exec(version)?.[0] ?? 0)

/** 生成設定的指紋；格式要和 refsStore 的 settingKey 一致，兩邊才比得起來 */
export function settingKey(fingerprint: string, p: WfParams) {
  const loras = p.loras.map((l) => `${l.name}:${l.weight}:${l.clip}`).join('+')
  return [fingerprint, p.model, loras, p.sampler, p.scheduler, p.steps, p.cfg].join('|')
}

const scaleOf = (techniques: Technique[]) => (techniques.includes('hires') ? 1.5 : 1) * (techniques.includes('upscale') ? 2 : 1)

const FALLBACK: WfStructure = { techniques: ['txt2img'], base: 'ckpt', lora: false }

function structureOf(fingerprint: string): WfStructure {
  const known = refs.state.workflows.find((w) => w.id === fingerprint)
  if (known) return { techniques: known.techniques, base: known.base, lora: known.lora }
  return state.structures[fingerprint] ?? FALLBACK
}

/* ---------- 參數 ---------- */
type LoraTuple = [name: string, weight: number, clip?: number]

function makeParams(
  model: string,
  sampler: string,
  scheduler: string,
  steps: number,
  cfg: number,
  size: [number, number],
  loras: LoraTuple[] = [],
  denoise = 1,
  positive = 'masterpiece, best quality, 1girl, solo, looking at viewer, detailed background',
): WfParams {
  return {
    model,
    loras: loras.map(([name, weight, clip]) => ({ name, weight, clip: clip ?? weight })),
    sampler,
    scheduler,
    steps,
    cfg,
    denoise,
    width: size[0],
    height: size[1],
    positive,
    negative: NEGATIVE,
  }
}

/** 從參考資源的作品還原參數（另存時就是存下這些） */
function paramsFromArt(art: RefArt, structure: WfStructure): WfParams | null {
  const meta = art.meta
  if (!meta) return null
  const scale = scaleOf(structure.techniques)
  return {
    model: meta.model,
    loras: meta.loras.map((l) => ({ ...l })),
    sampler: meta.sampler,
    scheduler: meta.scheduler,
    steps: meta.steps,
    cfg: meta.cfg,
    denoise: meta.denoise,
    width: Math.round(art.width / scale),
    height: Math.round(art.height / scale),
    positive: meta.positive,
    negative: meta.negative,
  }
}

function defaultParams(structure: WfStructure): WfParams {
  const denoise = structure.techniques.includes('inpaint') ? 0.75 : structure.techniques.includes('img2img') ? 0.6 : 1
  return structure.base === 'unet'
    ? makeParams(KREA, 'euler', 'beta', 12, 1, [1024, 1024], [], denoise)
    : makeParams(ANIMA, 'er_sde', 'simple', 30, 4.5, [1024, 1024], [], denoise)
}

/* ---------- 工作流分組 ---------- */
let groupSerial = 0

/** 同名的版本歸在同一組；沒有同名的就開新的一組 */
function groupFor(name: string) {
  const sibling = library.find((entry) => entry.name === name && state.extras[entry.id])
  return sibling ? state.extras[sibling.id].group : `wf-${++groupSerial}`
}

/* ---------- 一開始的資料 ---------- */
interface Seed {
  /** state.library 裡已經有的項目用 id 對應；其餘的會在載入時加進去 */
  id: string
  name?: string
  version?: string
  fingerprint?: string
  /** 參考資源那邊沒有這個結構（沒有對應的作品）時，在這裡補上 */
  structure?: WfStructure
  format: WfFormat
  origin: WfOrigin
  daysAgo: number
  uses: number
  note: string
  file?: string
  /** 沒寫就從設定指紋相同的作品還原 */
  params?: WfParams
  /** 示意的成品圖：張數與色相 */
  shots?: [count: number, hue: number]
}

const S = (techniques: Technique[], base: WfStructure['base'], lora: boolean): WfStructure => ({ techniques, base, lora })

const SEEDS: Seed[] = [
  // Anima 文生圖：v1 還沒有 LoRA 與臉部修復，v2、v3 結構相同
  {
    id: 'wfl-anima-t2i-v1',
    name: 'Anima 文生圖',
    version: 'v1',
    fingerprint: '3b70',
    structure: S(['txt2img', 'hires'], 'ckpt', false),
    format: 'canvas',
    origin: 'import',
    daysAgo: 152,
    uses: 58,
    note: '最初的兩段式版本，還沒有 LoRA。',
    file: 'anima_txt2img.json',
    params: makeParams(ANIMA, 'euler_a', 'normal', 28, 5, [832, 1216]),
  },
  {
    id: 'lib-1',
    format: 'canvas',
    origin: 'import',
    daysAgo: 96,
    uses: 214,
    note: '接上 Power Lora Loader，結尾加臉部修復。',
    file: 'anima_txt2img_v2.json',
    params: makeParams(ANIMA, 'er_sde', 'simple', 28, 4.5, [832, 1216], [['AniFrame v1.1', 0.9]]),
  },
  { id: 'lib-2', format: 'canvas', origin: 'refs', daysAgo: 41, uses: 386, note: '從水彩系列另存：換成水彩 LoRA 組合，步數拉到 30。' },

  { id: 'lib-3', format: 'canvas', origin: 'refs', daysAgo: 58, uses: 127, note: '12 步出圖再用 7 步補細節，風景與肖像通用。' },

  // Anima 參考圖：v2 多了 LoRA 與第二段採樣
  {
    id: 'wfl-anima-ref-v1',
    name: 'Anima 參考圖',
    version: 'v1',
    fingerprint: '64d1',
    structure: S(['img2img'], 'ckpt', false),
    format: 'canvas',
    origin: 'import',
    daysAgo: 121,
    uses: 37,
    note: '',
    file: 'anima_reference.json',
    params: makeParams(ANIMA, 'er_sde', 'simple', 28, 4.5, [1024, 1024], [], 0.6, 'masterpiece, best quality, 1girl, sitting, cafe, window light'),
  },
  {
    id: 'lib-4',
    structure: S(['img2img', 'hires'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 63,
    uses: 142,
    note: '加上 LoRA 與第二段採樣，保留參考圖的構圖。',
    file: 'anima_reference_v2.json',
    params: makeParams(ANIMA, 'er_sde', 'simple', 30, 4.5, [1024, 1024], [['harune_mage', 0.8]], 0.55, 'harune_mage, 1girl, sitting, cafe, window light, holding cup, upper body'),
  },

  {
    id: 'lib-5',
    structure: S(['inpaint', 'detailer'], 'unet', false),
    format: 'api',
    origin: 'import',
    daysAgo: 30,
    uses: 21,
    note: '只修手與臉，其餘保持原圖。',
    file: 'moss_heal_api.json',
    params: makeParams(MOSS, 'euler', 'simple', 16, 3, [1024, 1024], [], 0.75, 'detailed hands, detailed face, same outfit, same pose'),
  },

  // ControlNet 姿勢轉繪
  {
    id: 'wfl-pose-v1',
    name: 'ControlNet 姿勢轉繪',
    version: 'v1',
    fingerprint: 'c0a5',
    structure: S(['txt2img', 'controlnet'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 88,
    uses: 64,
    note: '',
    file: 'pose_transfer.json',
    params: makeParams(ILLU, 'dpmpp_2m', 'karras', 28, 6, [832, 1216], [['flat-color-anime', 0.6]], 1, 'masterpiece, best quality, 1girl, dynamic pose, full body, simple background'),
    shots: [4, 150],
  },
  {
    id: 'wfl-pose-v2',
    name: 'ControlNet 姿勢轉繪',
    version: 'v2',
    fingerprint: 'f21c',
    structure: S(['txt2img', 'controlnet', 'detailer'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 20,
    uses: 97,
    note: '補上臉部修復；全身構圖的臉不再糊掉。',
    file: 'pose_transfer_v2.json',
    params: makeParams(ILLU, 'dpmpp_2m', 'karras', 30, 5.5, [832, 1216], [['flat-color-anime', 0.6], ['detail-tweaker-xl', 0.5]], 1, 'masterpiece, best quality, 1girl, dynamic pose, full body, simple background'),
    shots: [9, 158],
  },

  // 立繪三段式放大
  {
    id: 'wfl-tachie-v1',
    name: '立繪三段式放大',
    version: 'v1',
    fingerprint: 'd15a',
    structure: S(['txt2img', 'hires', 'upscale'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 110,
    uses: 44,
    note: '',
    file: 'tachie_3stage.json',
    params: makeParams(ILLU, 'dpmpp_2m', 'karras', 28, 6, [768, 1344], [['houtei9_style', 0.7]], 1, 'houtei9, 1girl, full body, standing, game cg, detailed outfit'),
    shots: [3, 262],
  },
  {
    id: 'wfl-tachie-v2',
    name: '立繪三段式放大',
    version: 'v2',
    fingerprint: '4f6b',
    structure: S(['txt2img', 'hires', 'detailer', 'upscale'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 70,
    uses: 120,
    note: '放大前先修臉，4x 之後的五官比較乾淨。',
    file: 'tachie_3stage_v2.json',
    params: makeParams(ILLU, 'dpmpp_2m', 'karras', 28, 6, [768, 1344], [['houtei9_style', 0.7]], 1, 'houtei9, 1girl, full body, standing, game cg, detailed outfit'),
    shots: [5, 270],
  },
  {
    id: 'wfl-tachie-v3',
    name: '立繪三段式放大',
    version: 'v3',
    fingerprint: '4f6b',
    format: 'canvas',
    origin: 'import',
    daysAgo: 12,
    uses: 201,
    note: '改用 euler_a，線條比較柔；LoRA 加一組 masterpieces。',
    file: 'tachie_3stage_v3.json',
    params: makeParams(ILLU, 'euler_a', 'normal', 32, 5.5, [768, 1344], [['houtei9_style', 0.8], ['masterpieces-v51', 0.4]], 1, 'houtei9, 1girl, full body, standing, game cg, detailed outfit'),
    shots: [8, 276],
  },

  // Krea 寫實人像：兩個版本結構相同，只調了參數
  {
    id: 'wfl-krea-face-v1',
    name: 'Krea 寫實人像',
    version: 'v1',
    fingerprint: '8e47',
    structure: S(['txt2img'], 'unet', true),
    format: 'api',
    origin: 'import',
    daysAgo: 54,
    uses: 73,
    note: '',
    file: 'krea_portrait_api.json',
    params: makeParams(KREA, 'euler', 'beta', 12, 1, [1024, 1024], [['Krea_2_in_real', 0.7]], 1, 'in real, portrait of a young woman, window light, shallow depth of field'),
    shots: [4, 18],
  },
  {
    id: 'wfl-krea-face-v2',
    name: 'Krea 寫實人像',
    version: 'v2',
    fingerprint: '8e47',
    format: 'api',
    origin: 'import',
    daysAgo: 9,
    uses: 88,
    note: '步數 12 → 16，膚質比較穩定。',
    file: 'krea_portrait_v2_api.json',
    params: makeParams(KREA, 'euler', 'beta', 16, 1, [896, 1152], [['Krea_2_in_real', 0.85]], 1, 'in real, portrait of a young woman, window light, shallow depth of field'),
    shots: [7, 12],
  },

  {
    id: 'wfl-upscale-v1',
    name: '4x 圖生圖放大',
    version: 'v1',
    fingerprint: 'ab19',
    structure: S(['img2img', 'upscale'], 'ckpt', false),
    format: 'api',
    origin: 'import',
    daysAgo: 47,
    uses: 156,
    note: '低 denoise 重繪一次再丟 4x 模型，舊圖翻新用。',
    file: 'i2i_upscale_4x_api.json',
    params: makeParams(NOOB, 'dpmpp_2m', 'karras', 20, 5, [1216, 832], [], 0.35, 'masterpiece, best quality, highly detailed, sharp focus'),
    shots: [6, 210],
  },
  {
    id: 'wfl-hands-v1',
    name: '手部局部重繪',
    version: 'v1',
    fingerprint: '70de',
    structure: S(['inpaint', 'controlnet'], 'ckpt', true),
    format: 'canvas',
    origin: 'import',
    daysAgo: 26,
    uses: 9,
    note: '遮罩只畫手，用姿勢圖固定手指。',
    file: 'inpaint_hands.json',
    params: makeParams(ILLU, 'dpmpp_sde', 'karras', 24, 6, [832, 1216], [['detail-tweaker-xl', 0.6]], 0.7, 'detailed hands, five fingers, natural pose'),
  },
  {
    id: 'wfl-draft-v1',
    name: 'NoobAI 快速草稿',
    version: 'v1',
    fingerprint: 'be33',
    structure: S(['txt2img', 'detailer'], 'ckpt', false),
    format: 'canvas',
    origin: 'import',
    daysAgo: 15,
    uses: 312,
    note: '20 步看構圖，滿意再換別的工作流出正式圖。',
    file: 'noob_draft.json',
    params: makeParams(NOOB, 'euler_a', 'normal', 20, 5.5, [1024, 1024], [], 1, '1girl, solo, casual clothes, indoors, sketch'),
    shots: [5, 96],
  },
  {
    id: 'wfl-sheet-v1',
    name: '設定稿三視圖',
    version: 'v1',
    fingerprint: 'e5d2',
    structure: S(['txt2img', 'controlnet', 'upscale'], 'ckpt', false),
    format: 'canvas',
    origin: 'refs',
    daysAgo: 35,
    uses: 31,
    note: '用三視圖的骨架圖固定站姿，再放大看細節。',
    file: 'turnaround_00412_.png',
    params: makeParams(ILLU, 'euler_a', 'normal', 26, 6.5, [1536, 1024], [], 1, 'character sheet, multiple views, turnaround, white background, full body'),
    shots: [7, 42],
  },
  {
    id: 'wfl-krea-fix-v1',
    name: 'Krea 局部修補',
    version: 'v1',
    fingerprint: 'a90c',
    structure: S(['inpaint', 'hires'], 'unet', true),
    format: 'api',
    origin: 'import',
    daysAgo: 5,
    uses: 3,
    note: '',
    file: 'krea_inpaint_api.json',
    params: makeParams(KREA, 'euler', 'beta', 14, 1, [1024, 1024], [['Krea_2_in_real', 0.6]], 0.75, 'in real, seamless, matching lighting'),
  },
]

function sampleShots(id: string, stem: string, structure: WfStructure, params: WfParams, createdAt: number, [count, hue]: [number, number]): WfShot[] {
  const scale = scaleOf(structure.techniques)
  let serial = Math.floor(between(100, 800))
  return Array.from({ length: count }, (_, i) => {
    serial += 1 + Math.floor(rand() * 4)
    // 同一個工作流偶爾會換方向出圖
    const flip = rand() < 0.22
    const [w, h] = flip ? [params.height, params.width] : [params.width, params.height]
    return {
      id: `${id}-s${i}`,
      file: `${stem}_${String(serial).padStart(5, '0')}_.png`,
      hue: Math.round((hue + between(-24, 24) + 360) % 360),
      seed: Math.floor(rand() * 1000),
      width: Math.round(w * scale),
      height: Math.round(h * scale),
      from: 'outputs' as const,
      owner: id,
      at: createdAt + between(0.2, 0.9) * (now - createdAt),
      starred: rand() < 0.3,
    }
  })
}

for (const seed of live?[]:SEEDS) {
  let entry = library.find((item) => item.id === seed.id)

  if (!entry) {
    if (!seed.name || !seed.version || !seed.fingerprint || !seed.params) continue
    // 寫進共用的 library，參考資源那邊判斷重複時也認得這些工作流
    library.push({ id: seed.id, name: seed.name, version: seed.version, fingerprint: seed.fingerprint, setting: settingKey(seed.fingerprint, seed.params) })
    entry = library[library.length - 1]
  }
  if (seed.structure) state.structures[entry.fingerprint] = seed.structure
  if (state.extras[entry.id]) continue

  const structure = structureOf(entry.fingerprint)
  const art = entry.setting ? refs.state.arts.find((a) => a.meta?.setting === entry!.setting) : undefined
  const params = seed.params ?? (art && paramsFromArt(art, structure)) ?? defaultParams(structure)
  const createdAt = now - seed.daysAgo * DAY
  const file = seed.file ?? art?.file ?? ''
  state.extras[entry.id] = {
    group: groupFor(entry.name),
    format: seed.format,
    origin: seed.origin,
    createdAt,
    note: seed.note,
    uses: seed.uses,
    file,
    outputKey: `${entry.name} ${entry.version}`,
    params,
    samples: seed.shots ? sampleShots(entry.id, file.replace(/(_api)?\.[a-z]+$/, '').replace(/_\d+_$/, ''), structure, params, createdAt, seed.shots) : [],
  }
}

/* ---------- 執行期間從別處加進來的項目 ---------- */
let serial = 0
let ready = false

/**
 * 參考資源另存時只會往 library 塞一筆最基本的資料，這裡替它補上其餘欄位。
 * 另外它的 id 是用陣列長度編的，這邊刪過東西之後可能撞號，撞到就重新編一個。
 */
function adopt() {
  const seen = new Set<string>()
  for (const entry of library) {
    if (seen.has(entry.id)) entry.id = `lib-r${++serial}`
    seen.add(entry.id)
    if (state.extras[entry.id]) continue

    const structure = structureOf(entry.fingerprint)
    const art = (entry.setting && refs.state.arts.find((a) => a.meta?.setting === entry.setting)) || undefined
    const sameStructure = refs.state.arts.find((a) => a.meta?.workflow === entry.fingerprint)
    const group = groupFor(entry.name)
    state.extras[entry.id] = {
      group,
      format: art?.meta?.hasCanvas === false ? 'api' : 'canvas',
      origin: entry.setting ? 'refs' : 'import',
      createdAt: Date.now(),
      note: '',
      uses: 0,
      file: art?.file ?? '',
      outputKey: `${entry.name} ${entry.version}`,
      params: (art && paramsFromArt(art, structure)) ?? (sameStructure && paramsFromArt(sameStructure, structure)) ?? defaultParams(structure),
      samples: [],
    }
    if (ready) state.fresh = group
  }
}

adopt()
ready = true
// 同步執行：新項目一進 library 就補好資料，畫面不會讀到缺欄位的狀態
watch(() => library.length, adopt, { flush: 'sync' })

/* ---------- 節點圖 ---------- */
const graphs = new Map<string, JobGraph>()

function buildGraph(structure: WfStructure, params: WfParams): JobGraph {
  return buildRefGraph({ ...structure, ...params, seed: 0 })
}

function graphOf(version: Pick<WfVersion, 'entry' | 'extra' | 'structure'>): JobGraph {
  const id = version.entry.id
  if(live)return realGraphs[id]||{nodes:[],links:[]}
  if (!graphs.has(id)) graphs.set(id, buildGraph(version.structure, version.extra.params))
  return graphs.get(id)!
}

/* ---------- 分組後的清單 ---------- */
const groups = computed<WfGroup[]>(() => {
  const buckets = new Map<string, WfVersion[]>()
  for (const entry of library) {
    const extra = state.extras[entry.id]
    if (!extra) continue
    const structure = structureOf(entry.fingerprint)
    const version: WfVersion = { entry, extra, structure, nodeCount: graphOf({ entry, extra, structure }).nodes.length }
    if (!buckets.has(extra.group)) buckets.set(extra.group, [])
    buckets.get(extra.group)!.push(version)
  }
  return [...buckets].map(([id, versions]) => {
    versions.sort((a, b) => versionNo(a.entry.version) - versionNo(b.entry.version) || a.extra.createdAt - b.extra.createdAt)
    const latest = versions[versions.length - 1]
    const head = versions.find((v) => v.entry.id === state.defaults[id]) ?? latest
    return { id, name: latest.entry.name, versions, head, latest }
  })
})

/* ---------- 成品圖 ---------- */
const byPick = (a: WfShot, b: WfShot) => Number(b.starred) - Number(a.starred) || b.at - a.at

/** 自己用這個版本生成的圖：素材整理的產出（依生成紀錄記下的名稱比對）加上這裡的示意圖 */
function outputsOf(version: WfVersion): WfShot[] {
  const made = assets.state.batches
    .filter((batch) => live?row(batch.id)?.data.workflowId===version.entry.id:batch.workflow === version.extra.outputKey)
    .flatMap((batch) =>
      batch.images
        .filter((image) => image.state !== 'trash')
        .map<WfShot>((image) => ({
          id: image.id,
          file: image.file,
          originalUrl: live ? imageUrl(image.id) : undefined,
          displayUrl: live ? imageUrl(image.id) + '?field=display' : undefined,
          hue: image.hue,
          seed: image.art,
          width: image.width,
          height: image.height,
          from: 'outputs',
          owner: version.entry.id,
          at: batch.createdAt,
          starred: image.favorite || image.state === 'keep',
        })),
    )
  return [...made, ...version.extra.samples].sort(byPick)
}

/** 參考資源裡結構相同的作品 */
function refShotsOf(fingerprint: string): WfShot[] {
  return refs.state.arts
    .filter((art) => art.meta?.workflow === fingerprint)
    .map<WfShot>((art) => ({
      id: art.id,
      file: art.file,
      originalUrl: live ? externalUrl(art.id) : undefined,
      displayUrl: live ? externalUrl(art.id, 'display') : undefined,
      hue: art.hue,
      seed: art.seed,
      width: art.width,
      height: art.height,
      from: 'refs',
      owner: fingerprint,
      at: art.addedAt,
      starred: art.favorite,
    }))
    .sort(byPick)
}

function shotsOfVersion(version: WfVersion): WfShot[] {
  return [...outputsOf(version), ...refShotsOf(version.entry.fingerprint)]
}

/** 整個工作流（所有版本）做出來的圖：新版本的排前面 */
function shotsOfGroup(group: WfGroup): WfShot[] {
  const newestFirst = [...group.versions].reverse()
  const fingerprints = [...new Set(newestFirst.map((v) => v.entry.fingerprint))]
  return [...newestFirst.flatMap(outputsOf), ...fingerprints.flatMap(refShotsOf)]
}

/** 封面用的圖：先用指定版本的，沒有才拿其他版本的 */
function coverOf(group: WfGroup, version: WfVersion = group.head): WfShot[] {
  const own = shotsOfVersion(version)
  return (own.length ? own : shotsOfGroup(group)).slice(0, 3)
}

/* ---------- 版本差異 ---------- */
/** 不算進差異的參數：每次生成都會換的東西 */
const VOLATILE = new Set(['seed', 'text'])

function diffOf(before: WfVersion, after: WfVersion): WfDiff {
  const a = graphOf(before)
  const b = graphOf(after)
  const old = new Map(a.nodes.map((n) => [n.id, n]))
  const fresh = new Map(b.nodes.map((n) => [n.id, n]))
  const changes: WfDiff['changes'] = []

  for (const node of b.nodes) {
    const prev = old.get(node.id)
    if (!prev) continue
    const was = new Map(prev.widgets)
    const is = new Map(node.widgets)
    for (const [key, value] of is) {
      if (VOLATILE.has(key)) continue
      if (!was.has(key)) changes.push({ node: node.title, key, from: null, to: value })
      else if (was.get(key) !== value) changes.push({ node: node.title, key, from: was.get(key)!, to: value })
    }
    for (const [key, value] of was) {
      if (!VOLATILE.has(key) && !is.has(key)) changes.push({ node: node.title, key, from: value, to: null })
    }
  }

  return {
    sameStructure: before.entry.fingerprint === after.entry.fingerprint,
    added: b.nodes.filter((n) => !old.has(n.id)).map((n) => n.title),
    removed: a.nodes.filter((n) => !fresh.has(n.id)).map((n) => n.title),
    changes,
  }
}

/* ---------- JSON（示意） ---------- */
/** API 格式：以節點編號為鍵，每個節點有 class_type 與 inputs */
export function apiJsonOf(graph: JobGraph) {
  const index = new Map(graph.nodes.map((n, i) => [n.id, String(i + 1)]))
  const prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {}
  for (const n of graph.nodes) {
    const inputs: Record<string, unknown> = Object.fromEntries(n.widgets)
    for (const link of graph.links) {
      if (link.to === n.id) inputs[n.inputs[link.in].name] = [index.get(link.from), link.out]
    }
    prompt[index.get(n.id)!] = { class_type: n.title.split(' · ')[0].replace(/[^A-Za-z0-9]/g, ''), inputs }
  }
  return JSON.stringify(prompt, null, 2)
}

/* ---------- 匯入 ---------- */
/** 還沒出現過的結構，匯入「全新的工作流」時輪流使用 */
const NEW_STRUCTURES: WfStructure[] = [
  S(['img2img', 'controlnet', 'detailer'], 'ckpt', true),
  S(['txt2img', 'controlnet', 'hires', 'detailer'], 'ckpt', true),
  S(['img2img', 'hires', 'upscale'], 'unet', false),
  S(['inpaint', 'upscale'], 'ckpt', false),
  S(['txt2img', 'detailer', 'upscale'], 'unet', true),
]

/**
 * 示意檔案：原型裡沒有真的檔案可以拖，這三個分別對應三種重複判斷。
 * 串接後整段拿掉。
 */
export const IMPORT_SAMPLES: { file: string; bytes: number; hint: ImportHint }[] = [
  { file: 'anima_txt2img_v3.json', bytes: 48_211, hint: { format: 'canvas', kind: 'exact', target: 'Anima 文生圖' } },
  { file: 'krea_two_stage_16step.json', bytes: 39_874, hint: { format: 'canvas', kind: 'similar', target: 'Krea 雙階段' } },
  { file: 'lineart_colorize_api.json', bytes: 9_326, hint: { format: 'api', kind: 'fresh', structure: S(['img2img', 'controlnet', 'detailer'], 'ckpt', true) } },
]

const freshByFile = new Map<string, { fingerprint: string; structure: WfStructure; params: WfParams }>()

const fingerprintTaken = (fingerprint: string) =>
  library.some((entry) => entry.fingerprint === fingerprint) || refs.state.workflows.some((w) => w.id === fingerprint) || fingerprint in state.structures

/**
 * 示意的解析結果：不讀檔案內容，依指定的情況（或檔名）配一個既有的結構或新的結構。
 * 串接後改成後端解析 JSON、計算結構指紋與設定指紋。
 * hint.target 指定的工作流找不到（被改名或刪掉）時，退而求其次用其他的。
 */
function makeCandidate(file: string, bytes: number, hint: ImportHint = {}): WfCandidate {
  const { format = null, target } = hint
  const hash = hashOf(file)
  const wanted: ImportCase = hint.kind ?? (['exact', 'similar', 'fresh'] as const)[hash % 3]
  const size = Math.max(1, Math.round(bytes / 1024))
  const pool = library.filter((entry) => state.extras[entry.id] && (!target || entry.name === target))
  const candidates = pool.length ? pool : library.filter((entry) => state.extras[entry.id])

  if (wanted === 'exact') {
    // 完全相同：結構與設定都和某個已保存的版本一樣（優先挑新的版本）
    const usable = candidates.filter((entry) => entry.setting).sort((a, b) => versionNo(b.version) - versionNo(a.version))
    const twin = usable.length ? usable[target ? 0 : hash % usable.length] : undefined
    if (twin) {
      const extra = state.extras[twin.id]
      const structure = structureOf(twin.fingerprint)
      return { file, size, format: format ?? extra.format, fingerprint: twin.fingerprint, setting: twin.setting!, structure, params: extra.params, graph: buildGraph(structure, extra.params) }
    }
  }

  if (wanted !== 'fresh' && candidates.length) {
    // 結構相同：拿最早的版本當底，調步數與 LoRA 強度（底是固定的，同一個檔案再匯入一次會得到同樣的設定）
    const base = [...candidates].sort((a, b) => versionNo(a.version) - versionNo(b.version))[target ? 0 : hash % candidates.length]
    const extra = state.extras[base.id]
    const structure = structureOf(base.fingerprint)
    const params: WfParams = {
      ...extra.params,
      loras: extra.params.loras.map((l) => ({ ...l, weight: Math.round(((l.weight ?? 1) + 0.1) * 100) / 100 })),
      steps: extra.params.steps + 4,
    }
    return { file, size, format: format ?? extra.format, fingerprint: base.fingerprint, setting: settingKey(base.fingerprint, params), structure, params, graph: buildGraph(structure, params) }
  }

  // 沒有相同的：新的結構指紋。同一個檔案每次都要得到同一個指紋，匯入過再匯入一次才會被認出來
  let fresh = freshByFile.get(file)
  if (!fresh) {
    let fingerprint = (hash & 0xffff).toString(16).padStart(4, '0')
    while (fingerprintTaken(fingerprint)) fingerprint = ((parseInt(fingerprint, 16) + 0x1f3) & 0xffff).toString(16).padStart(4, '0')
    const structure = hint.structure ?? NEW_STRUCTURES[hash % NEW_STRUCTURES.length]
    const params = defaultParams(structure)
    if (structure.lora) params.loras = [{ name: 'detail-tweaker-xl', weight: 0.6, clip: 0.6 }]
    fresh = { fingerprint, structure, params }
    freshByFile.set(file, fresh)
  }
  const { fingerprint, structure, params } = fresh
  return { file, size, format: format ?? (hash % 2 ? 'api' : 'canvas'), fingerprint, setting: settingKey(fingerprint, params), structure, params, graph: buildGraph(structure, params) }
}

/** 把解析好的檔案存進工作流管理；回傳所屬工作流的識別 */
function importWorkflow(candidate: WfCandidate, name: string, version: string) {
  const id = `wfl-imp-${++serial}`
  const group = groupFor(name)
  if (!refs.state.workflows.some((w) => w.id === candidate.fingerprint)) state.structures[candidate.fingerprint] ??= candidate.structure
  // 先備好補充資料再放進 library，adopt() 就不會用預設值蓋掉
  state.extras[id] = {
    group,
    format: candidate.format,
    origin: 'import',
    createdAt: Date.now(),
    note: '',
    uses: 0,
    file: candidate.file,
    outputKey: `${name} ${version}`,
    params: candidate.params,
    samples: [],
  }
  library.push({ id, name, version, fingerprint: candidate.fingerprint, setting: candidate.setting })

  // 參考資源那邊的「已在工作流管理」標記
  const wf = refs.state.workflows.find((w) => w.id === candidate.fingerprint)
  if (wf) {
    wf.saved = true
    wf.name ??= name
  }
  state.fresh = group
  return group
}

/* ---------- 改名、刪除、預設版本 ---------- */
function removeEntries(ids: string[]) {
  for (const id of ids) {
    const index = library.findIndex((entry) => entry.id === id)
    if (index < 0) continue
    const [gone] = library.splice(index, 1)
    const group = state.extras[id]?.group
    if (group && state.defaults[group] === id) delete state.defaults[group]
    delete state.extras[id]
    graphs.delete(id)
    if (live) {
      delete realGraphs[id]
      for (const [label, flow] of Object.entries(flowModes))
        if (flow.id === id) delete flowModes[label]
    }
    // 這個結構已經沒有任何保存的版本：參考資源那邊也要跟著改回「還沒保存」
    const wf = refs.state.workflows.find((w) => w.id === gone.fingerprint)
    if (wf) wf.saved = library.some((entry) => entry.fingerprint === gone.fingerprint)
  }
}

export function useWorkflowsStore() {
  return {
    state,
    groups,
    graphOf,
    outputsOf,
    refShotsOf,
    shotsOfVersion,
    shotsOfGroup,
    coverOf,
    diffOf,
    makeCandidate,
    importWorkflow,

    /** 結構相同的已保存版本，新的排前面 */
    matchesOf: (fingerprint: string) => library.filter((entry) => entry.fingerprint === fingerprint).sort((a, b) => versionNo(b.version) - versionNo(a.version)),
    /** 名稱＋版本已經被用掉 */
    clashes(name: string, version: string) {
      const n = name.trim().toLowerCase()
      const v = version.trim().toLowerCase()
      return library.some((entry) => entry.name.toLowerCase() === n && entry.version.toLowerCase() === v)
    },
    /** 這個名稱的下一個版本號 */
    nextVersion: (name: string) => `v${Math.max(0, ...library.filter((entry) => entry.name === name).map((entry) => versionNo(entry.version))) + 1}`,
    /** 別的工作流已經用了這個名稱 */
    nameTaken: (name: string, except: string) => groups.value.some((g) => g.id !== except && g.name.toLowerCase() === name.trim().toLowerCase()),

    async renameGroup(group: WfGroup, name: string) {
      if(live)await desk("workflowEdit",{id:group.head.entry.id,action:"rename",name})
      const before = group.name
      if (live) for (const version of group.versions) {
        const oldLabel = before+' '+version.entry.version
        if (flowModes[oldLabel]) { flowModes[name+' '+version.entry.version] = flowModes[oldLabel]; delete flowModes[oldLabel] }
      }
      for (const version of group.versions) version.entry.name = name
      // 參考資源的工作流分組若沿用這個名稱，也一起改
      for (const wf of refs.state.workflows) if (wf.name === before) wf.name = name
    },
    async setDefault(group: WfGroup, version: WfVersion) {
      if(live)await desk("workflowEdit",{id:version.entry.id,action:"default"})
      state.defaults[group.id] = version.entry.id
    },
    removeVersion: async (version: WfVersion) => {if(live)await desk("workflowEdit",{id:version.entry.id,action:"delete"});removeEntries([version.entry.id])},
    async removeGroup(group: WfGroup, onDeleted: () => void) {
      const ids = group.versions.map(version => version.entry.id)
      if (live) await desk('workflowEdit', {id: group.head.entry.id, action: 'deleteGroup'})
      onDeleted()
      removeEntries(ids)
    },
  }
}
