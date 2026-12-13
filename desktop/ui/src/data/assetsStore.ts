import { replaceTrigger } from './tags'
import { createOutputMarks } from './outputMarks'
import { text as imageStatus } from '../i18n/sections/imageStatus'
import { live, act } from './workstation'
import { desk, names, owner, reload, row, sourceCode } from './production'
/** 產出挑片與訓練素材的共用狀態。清空待刪項目時才會刪檔。 */
import { reactive } from 'vue'

/* ---------- 我的產出 ---------- */
export type OutputState = 'new' | 'keep' | 'trash'
export const OUTPUT_STATES: OutputState[] = ['new', 'keep', 'trash']

export interface OutputImage {
  cullVersion?: string
  id: string
  thumbnailUrl?: string
  batch: string
  file: string
  width: number
  height: number
  /** 示意圖的色相與變化種子 */
  hue: number
  art: number
  state: OutputState
  favorite: boolean
  /** 已經複製到訓練素材 */
  promoted: boolean
  seed: number
}

export interface OutputBatch {
  id: string
  character: string
  model: string
  workflow: string
  loras: { name: string; weight: number }[]
  sampler: string
  steps: number
  cfg: number
  prompt: string
  negative: string
  createdAt: number
  images: OutputImage[]
}

/* ---------- 訓練素材 ---------- */
export type AssetSource = 'official' | 'others' | 'own' | 'corrected'
export const ASSET_SOURCES: AssetSource[] = ['official', 'others', 'own', 'corrected']
export type AssetStatus = 'pending' | 'approved' | 'fix' | 'rejected'
export const ASSET_STATUSES: AssetStatus[] = ['pending', 'approved', 'fix', 'rejected']
/** 他人作品是手繪還是 AI 生成 */
export type AssetMedium = 'drawn' | 'ai'
export const SCORE_COUNT = 7

export interface TrainAsset {
  id: string
  thumbnailUrl?: string
  character: string
  file: string
  width: number
  height: number
  hue: number
  art: number
  source: AssetSource
  medium: AssetMedium | null
  /** 來源說明（網址、作者、出處）與授權 */
  origin: string
  license: string
  status: AssetStatus
  rating: number
  /** 七項細評，各 0–5 */
  scores: number[]
  coreError: boolean
  tags: string[]
  caption: string
  /** WD14 的標註建議 */
  suggestion: string
  favorite: boolean
  /** 人工確認加入資料集、保留為驗證集 */
  include: boolean
  validation: boolean
  addedAt: number
}

function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(90417)
const between = (min: number, max: number) => min + rand() * (max - min)
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
const HOUR = 3_600_000
const DAY = 24 * HOUR
const now = Date.now()

export const CHARACTERS = live ? names : ['晴音・見習魔導士','白夜・旅團斥候','幾何機器人']
const [HARUNE, YORU, ROBOT] = CHARACTERS
const HUES: Record<string, number> = { [HARUNE]: 150, [YORU]: 222, [ROBOT]: 96 }
const TRIGGERS: Record<string, string> = { [HARUNE]: 'harune_mage', [YORU]: 'byakuya_scout', [ROBOT]: 'geo_robot' }
const NEGATIVE = 'worst quality, low quality, bad anatomy, extra fingers, text, watermark'

interface BatchSeed {
  character: string
  model: string
  workflow: string
  loras: [string, number][]
  sampler: string
  steps: number
  cfg: number
  size: [number, number]
  prompt: string
  hoursAgo: number
  count: number
  /** 已經整理過的比例；0 表示整批都還沒看 */
  sorted: number
}

const BATCHES: BatchSeed[] = [
  { character: HARUNE, model: 'Anima Base v1.0', workflow: 'Anima 文生圖 v3', loras: [['AniFrame v1.1', 0.9], ['harune_mage', 0.8]], sampler: 'er_sde / simple', steps: 30, cfg: 4.5, size: [832, 1216], prompt: 'harune_mage, 1girl, solo, night market, lanterns, looking back, smile, yukata', hoursAgo: 1.5, count: 24, sorted: 0 },
  { character: HARUNE, model: 'Anima Base v1.0', workflow: 'Anima 參考圖 v2', loras: [['harune_mage', 0.8]], sampler: 'er_sde / simple', steps: 30, cfg: 4.5, size: [1024, 1024], prompt: 'harune_mage, 1girl, sitting, cafe, window light, holding cup, upper body', hoursAgo: 5, count: 16, sorted: 0.4 },
  { character: YORU, model: 'Krea 2 Turbo', workflow: 'Krea 雙階段 v1', loras: [['masterpieces-v51', 0.7], ['houtei9_style', 0.7]], sampler: 'euler / beta', steps: 12, cfg: 1, size: [1344, 768], prompt: 'a scout in a dark navy cloak standing on a rooftop at night, silver hair, city lights below, wind', hoursAgo: 20, count: 20, sorted: 0 },
  { character: ROBOT, model: 'Anima Base v1.0', workflow: 'Anima 文生圖 v3', loras: [['geo_robot', 1]], sampler: 'er_sde / simple', steps: 28, cfg: 4.5, size: [1024, 1024], prompt: 'geo_robot, robot, no humans, sitting on a bench, train station, soft light', hoursAgo: 28, count: 12, sorted: 1 },
  { character: HARUNE, model: 'Anima Base v1.0', workflow: 'Anima 文生圖 v3', loras: [['AniFrame v1.1', 0.9], ['harune_mage', 0.8], ['raincoat-set', 0.75]], sampler: 'er_sde / simple', steps: 30, cfg: 4.5, size: [768, 1344], prompt: 'harune_mage, 1girl, yellow raincoat, rain boots, rain, puddle, full body, umbrella', hoursAgo: 52, count: 18, sorted: 0.7 },
  { character: YORU, model: 'Anima Base v1.0', workflow: 'Anima 文生圖 v3', loras: [['AniFrame v1.1', 0.9], ['byakuya_scout', 0.85]], sampler: 'er_sde / simple', steps: 30, cfg: 4.5, size: [832, 1216], prompt: 'byakuya_scout, 1boy, solo, cape, forest, dynamic pose, sword, looking away', hoursAgo: 76, count: 14, sorted: 1 },
  { character: ROBOT, model: 'Krea 2 Turbo', workflow: 'Krea 雙階段 v1', loras: [['Krea_2_in_real', 0.6]], sampler: 'euler / beta', steps: 12, cfg: 1, size: [1216, 832], prompt: 'in real, a small geometric robot with a cube head, product photo, studio light', hoursAgo: 120, count: 10, sorted: 1 },
]

function buildOutputs(): OutputBatch[] {
  let serial = 400
  return BATCHES.map((b, index) => {
    const id = `batch-${index + 1}`
    const stem = TRIGGERS[b.character]
    return {
      id,
      character: b.character,
      model: b.model,
      workflow: b.workflow,
      loras: b.loras.map(([name, weight]) => ({ name, weight })),
      sampler: b.sampler,
      steps: b.steps,
      cfg: b.cfg,
      prompt: b.prompt,
      negative: NEGATIVE,
      createdAt: now - b.hoursAgo * HOUR,
      images: Array.from({ length: b.count }, (_, i) => {
        serial++
        // 抽卡的現實：大部分不留，只有少數幾張值得保留
        const seen = i < b.count * b.sorted
        const state: OutputState = !seen ? 'new' : rand() < 0.22 ? 'keep' : 'trash'
        return {
          id: `out-${serial}`,
          batch: id,
          file: `${stem}_${String(serial).padStart(5, '0')}_.png`,
          width: b.size[0],
          height: b.size[1],
          hue: Math.round((HUES[b.character] + between(-28, 28) + 360) % 360),
          art: Math.floor(rand() * 1000),
          state,
          favorite: state === 'keep' && rand() < 0.35,
          promoted: false,
          seed: Math.floor(rand() * 4_294_967_295),
        }
      }),
    }
  })
}

interface AssetSeed {
  character: string
  source: AssetSource
  medium?: AssetMedium
  origin: string
  license: string
  stem: string
  count: number
  sizes: [number, number][]
  /** 這一批大致的審核進度 */
  reviewed: number
}

const TALL: [number, number][] = [
  [1200, 1800],
  [1024, 1536],
  [900, 1600],
]
const MIXED: [number, number][] = [
  [1024, 1024],
  [1216, 832],
  [832, 1216],
  [1600, 900],
]

const ASSET_SEEDS: AssetSeed[] = [
  { character: HARUNE, source: 'official', origin: '官方網站・角色介紹頁', license: '官方素材，僅供個人訓練', stem: 'harune_official', count: 14, sizes: TALL, reviewed: 1 },
  { character: HARUNE, source: 'official', origin: '遊戲內立繪擷取', license: '官方素材，僅供個人訓練', stem: 'harune_tachie', count: 8, sizes: TALL, reviewed: 0.8 },
  { character: HARUNE, source: 'others', medium: 'drawn', origin: 'pixiv・mizuha_art', license: '已取得作者同意', stem: 'harune_fanart', count: 9, sizes: MIXED, reviewed: 0.6 },
  { character: HARUNE, source: 'others', medium: 'ai', origin: 'civitai・showcase by rin_k', license: 'CC BY-NC 4.0', stem: 'harune_showcase', count: 6, sizes: MIXED, reviewed: 0.3 },
  { character: HARUNE, source: 'own', origin: 'Anima 文生圖 v3', license: '自產', stem: 'harune_mage', count: 12, sizes: [[832, 1216], [1024, 1024]], reviewed: 0.7 },
  { character: HARUNE, source: 'corrected', origin: '手動修正髮飾方向', license: '自產', stem: 'harune_fix', count: 4, sizes: [[832, 1216]], reviewed: 1 },
  { character: YORU, source: 'official', origin: '官方設定集掃描', license: '官方素材，僅供個人訓練', stem: 'byakuya_official', count: 12, sizes: TALL, reviewed: 1 },
  { character: YORU, source: 'others', medium: 'drawn', origin: 'X・@kagero_draws', license: '已取得作者同意', stem: 'byakuya_fanart', count: 7, sizes: MIXED, reviewed: 0.5 },
  { character: YORU, source: 'own', origin: 'Anima 文生圖 v3', license: '自產', stem: 'byakuya_scout', count: 9, sizes: [[832, 1216]], reviewed: 0.4 },
  { character: ROBOT, source: 'official', origin: '官方周邊商品圖', license: '官方素材，僅供個人訓練', stem: 'geo_robot_official', count: 10, sizes: MIXED, reviewed: 1 },
  { character: ROBOT, source: 'others', medium: 'ai', origin: 'civitai・community post', license: 'CC BY 4.0', stem: 'geo_robot_showcase', count: 5, sizes: MIXED, reviewed: 0.2 },
  { character: ROBOT, source: 'own', origin: 'Anima 文生圖 v3', license: '自產', stem: 'geo_robot', count: 8, sizes: [[1024, 1024]], reviewed: 0.9 },
]

const TAG_POOL = ['front view', 'side profile', 'back view', 'upper body', 'full body', 'smile', 'serious', 'simple background', 'outdoors', 'night', 'dynamic pose', 'close-up']

function buildAssets(): TrainAsset[] {
  const assets: TrainAsset[] = []
  let serial = 0
  for (const s of ASSET_SEEDS) {
    const trigger = TRIGGERS[s.character]
    for (let i = 0; i < s.count; i++) {
      serial++
      const [width, height] = pick(s.sizes)
      const reviewed = i < s.count * s.reviewed
      const roll = rand()
      const status: AssetStatus = !reviewed ? 'pending' : roll < 0.74 ? 'approved' : roll < 0.87 ? 'fix' : 'rejected'
      const approved = status === 'approved'
      const rating = reviewed ? (approved ? 3 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 2)) : 0
      const tags = [...new Set([pick(TAG_POOL), pick(TAG_POOL), pick(TAG_POOL)])]
      const caption = `${trigger}, ${tags.join(', ')}`
      const coreError = status === 'fix' && rand() < 0.5
      // 已核准的大多有 Caption 並加入資料集，少數還沒補
      const captioned = approved ? rand() < 0.85 : reviewed && rand() < 0.4
      assets.push({
        id: `asset-${serial}`,
        character: s.character,
        file: `${s.stem}_${String(i + 1).padStart(3, '0')}.${s.source === 'official' || s.source === 'others' ? pick(['png', 'jpg', 'webp']) : 'png'}`,
        width,
        height,
        hue: Math.round((HUES[s.character] + between(-34, 34) + 360) % 360),
        art: Math.floor(rand() * 1000),
        source: s.source,
        medium: s.medium ?? null,
        origin: s.origin,
        license: s.license,
        status,
        rating,
        scores: Array.from({ length: SCORE_COUNT }, () => (reviewed ? Math.max(0, Math.min(5, rating + Math.round(between(-1, 1)))) : 0)),
        coreError,
        tags: reviewed ? tags : [],
        caption: captioned ? caption : '',
        suggestion: captioned || rand() < 0.5 ? '' : caption,
        favorite: approved && rand() < 0.2,
        include: approved && captioned && rand() < 0.9,
        validation: approved && rand() < 0.12,
        addedAt: now - between(1, 60) * DAY,
      })
    }
  }
  return assets.sort((a, b) => b.addedAt - a.addedAt)
}

const state = reactive({
  batches: live?[] as OutputBatch[]:buildOutputs(),
  assets: live?[] as TrainAsset[]:buildAssets(),
})

/** 加入資料集的條件：已核准，且沒有核心特徵錯誤 */
export const canInclude = (asset: TrainAsset) => asset.status === 'approved' && !asset.coreError

export const outputMarks = createOutputMarks(() => state.batches)
export async function setOutputState(id: string, next: OutputState) {
  const image = outputMarks.byId.value.get(id)
  if (!image || !await outputMarks.setState(image, next)) {
    throw Error(outputMarks.failed.has(id) ? imageStatus.value.failed(1) : imageStatus.value.conflict(1))
  }
}

export function useAssetsStore() {
  const allOutputs = () => state.batches.flatMap((b) => b.images)

  return {
    state,
    allOutputs,
    batchOf: (image: OutputImage) => state.batches.find((b) => b.id === image.batch)!,

    setState: outputMarks.setState,
    setMany: outputMarks.setMany,
    async toggleFavorite(item: { favorite: boolean;id?:string }) {
      const next = !item.favorite
      // Training assets persist their edited fields through the asset watcher.
      if (live && item.id && !state.assets.some(a=>a===item))
        await act("review", { character: owner(item.id), ids: [item.id], favorite: next, expectedFields: {favorite: row(item.id)?.data.favorite ?? null} })
      item.favorite = next
    },
    /** 永久刪除產出圖片；空掉的批次一併移除 */
    async deleteOutputs(ids: string[], trashVersions: Record<string,string>, confirmedOwners: Record<string,string>) {
      if (live) {
        const byOwner = new Map<string, string[]>()
        for (const id of ids) {
          const char = confirmedOwners[id]
          if (!char) continue
          if (!byOwner.has(char)) byOwner.set(char, [])
          byOwner.get(char)!.push(id)
        }
        let deleted = 0
        try {
          for (const [character, imageIds] of byOwner) {
            const result = await act('deleteImages', { character, ids: imageIds, trashVersions })
            deleted += result.deleted
          }
        } finally { reload() }
        return deleted
      }
      const gone = new Set(ids)
      for (const batch of state.batches) batch.images = batch.images.filter((image) => !gone.has(image.id))
      state.batches = state.batches.filter((batch) => batch.images.length)
      return ids.length
    },
    /** 把產出的圖複製一份到訓練素材：來源是自產，從待審核開始 */
    async promote(image: OutputImage) {
      if(live){await desk("promote",{id:image.id});reload();return}
      const batch = state.batches.find((b) => b.id === image.batch)
      if (!batch || image.promoted) return
      image.promoted = true
      state.assets.unshift({
        id: `asset-p-${image.id}`,
        character: batch.character,
        file: image.file,
        width: image.width,
        height: image.height,
        hue: image.hue,
        art: image.art,
        source: 'own',
        medium: null,
        origin: batch.workflow,
        license: '自產',
        status: 'pending',
        rating: 0,
        scores: Array.from({ length: SCORE_COUNT }, () => 0),
        coreError: false,
        tags: [],
        caption: '',
        suggestion: '',
        favorite: false,
        include: false,
        validation: false,
        addedAt: Date.now(),
      })
    },

    /** 匯入外部圖片（示意：直接產生幾張佔位圖） */
    importAssets(init: Pick<TrainAsset, 'character' | 'source' | 'medium' | 'origin' | 'license'>, count: number) {
      const stamp = Date.now()
      for (let i = 0; i < count; i++) {
        const [width, height] = TALL[i % TALL.length]
        state.assets.unshift({
          ...init,
          id: `asset-i-${stamp}-${i}`,
          file: `import_${String(stamp).slice(-6)}_${i + 1}.png`,
          width,
          height,
          hue: Math.round(((HUES[init.character] ?? 200) + (Math.random() - 0.5) * 60 + 360) % 360),
          art: Math.floor(Math.random() * 1000),
          status: 'pending',
          rating: 0,
          scores: Array.from({ length: SCORE_COUNT }, () => 0),
          coreError: false,
          tags: [],
          caption: '',
          suggestion: '',
          favorite: false,
          include: false,
          validation: false,
          addedAt: stamp,
        })
      }
    },
    /**
     * 把素材移到另一個角色（實際模式用角色 ID，示意模式用角色名稱），可順便改來源分類。
     * 圖片檔跟著搬到新角色的資料夾；Caption 裡舊角色的 Trigger Word 換成新的，資料集勾選清除。
     */
    async moveAssets(ids: string[], target: string, source?: AssetSource) {
      if (live) {
        const byOwner = new Map<string, string[]>()
        for (const id of ids) {
          const char = owner(id)
          if (!byOwner.has(char)) byOwner.set(char, [])
          byOwner.get(char)!.push(id)
        }
        try {
          for (const [character, imageIds] of byOwner) await desk('moveImages', { character, ids: imageIds, target, source: source ? sourceCode[source] : undefined })
        } finally { reload() }
        return
      }
      for (const asset of state.assets.filter((a) => ids.includes(a.id))) {
        if (asset.character !== target) {
          asset.caption = replaceTrigger(asset.caption, TRIGGERS[asset.character] ?? '', TRIGGERS[target] ?? '')
          asset.suggestion = replaceTrigger(asset.suggestion, TRIGGERS[asset.character] ?? '', TRIGGERS[target] ?? '')
        }
        asset.character = target
        if (source) asset.source = source
        if (source && source !== 'others') asset.medium = null
        asset.include = false
      }
    },
    /** 把生成產出（連同同一批的圖與生成任務）歸到其他角色；target 為角色 ID（預覽模式為角色名稱） */
    async moveOutputs(ids: string[], target: string, targetName = target) {
      if (live) {
        try { await desk('moveOutputs', { ids, target }) } finally { reload() }
        return
      }
      for (const batch of state.batches.filter((b) => b.images.some((i) => ids.includes(i.id)))) batch.character = targetName
    },
    async deleteAssets(ids: string[]) {
      if (live) {
        const byOwner = new Map<string, string[]>()
        for (const id of ids) {
          const char = owner(id)
          if (!byOwner.has(char)) byOwner.set(char, [])
          byOwner.get(char)!.push(id)
        }
        try {
          for (const [character, imageIds] of byOwner) await act('deleteImages', { character, ids: imageIds })
        } finally { reload() }
        return
      }
      const gone = new Set(ids)
      state.assets = state.assets.filter((asset) => !gone.has(asset.id))
    },
    /**
     * 送出 WD14 標註；每個角色一個任務。fillEmpty：完成時把建議直接填進還是空白的 caption（由後端寫入，離開頁面也會完成）。
     * 回傳每個任務與它包含的圖片。
     */
    async suggest(images: TrainAsset[], fillEmpty = false): Promise<{ job: string; ids: string[] }[]> {
      if (live) {
        const groups = new Map<string, string[]>()
        for (const asset of images) groups.set(owner(asset.id), [...(groups.get(owner(asset.id)) ?? []), asset.id])
        const jobs: { job: string; ids: string[] }[] = []
        for (const [character, ids] of groups) jobs.push({ job: await act('enqueue', { task: 'tag', character, ids, fillEmpty }) as string, ids })
        return jobs
      }
      for (const asset of images) {
        asset.suggestion = [TRIGGERS[asset.character], ...(asset.tags.length ? asset.tags : ['1girl', 'solo', 'looking at viewer'])].join(', ')
        if (fillEmpty && !asset.caption.trim()) asset.caption = asset.suggestion
      }
      return []
    },
  }
}
