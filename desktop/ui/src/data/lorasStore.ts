import { live } from './workstation'
import { desk, fileBytes, metadata, rows, thumb } from './production'
/** 已安裝的權重、整理欄位、版本與效果預覽。 */
import { reactive } from 'vue'
import { familyOfBase } from '../shared/modelFamilies'

export type LoraType = 'character' | 'style' | 'concept' | 'outfit' | 'lighting'
export const LORA_TYPES: LoraType[] = ['character', 'style', 'concept', 'outfit', 'lighting']

export interface LoraVersion {
  id: string
  name: string
  file: string
  /** 原作者發布時的檔名（本機檔名不同時，用來比對參考圖與配方） */
  aliases?: string[]
  /** MB */
  size: number
  hash: string
  createdAt: number
  /** 自製版本的訓練步數 */
  steps?: number
  /** 由訓練中途的 Checkpoint 註冊而來 */
  checkpoint?: boolean
  note?: string
}

export interface LoraSample {
  id: string
  hue: number
  seed: number
  width: number
  height: number
  strength: number
  prompt: string
}

export interface LoraTraining {
  dataset: string
  trainImages: number
  valImages: number
  rank: number
  alpha: number
  learningRate: number
  steps: number
  epochs: number
  batch: number
  resolution: number
  optimizer: string
  scheduler: string
  precision: string
  /** 秒 */
  duration: number
  loss: number[]
}

export interface Lora {
  id: string
  /** 使用者指定的封面（圖片紀錄 ID）；沒有時用第一張效果圖，生成新圖也不會換掉指定的封面 */
  cover?: string
  name: string
  /** 還沒整理的檔案沒有類型 */
  type: LoraType | null
  base: string
  /** 檔頭判斷的架構家族（sd15、sdxl、anima…）；判斷不出來是 unknown。原型資料由基底推得 */
  family?: string
  /** 自己訓練的 */
  own: boolean
  author: string | null
  source: string
  license: string
  triggers: string[]
  strengthRange?: [number, number]
  /** 建議強度：模型／CLIP */
  strength: number
  clip: number
  tags: string[]
  note: string
  favorite: boolean
  /** 已經填好作者、類型等資料 */
  organized: boolean
  /** 封面示意圖 */
  hue: number
  seed: number
  addedAt: number
  /** 在生成任務中用過的次數 */
  uses: number
  versions: LoraVersion[]
  /** 目前使用的版本 */
  current: string
  /** 強度對照：同一個 seed 下各強度的結果；沒有就是還沒產生 */
  preview: { seed: number; prompt: string; strengths: number[] } | null
  samples: LoraSample[]
  training?: LoraTraining
}

function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(7741)
const between = (min: number, max: number) => min + rand() * (max - min)
const DAY = 86_400_000
const hex = () => Math.floor(rand() * 0xffffffff).toString(16).padStart(8, '0')

const SIZES: [number, number][] = [
  [832, 1216],
  [1216, 832],
  [1024, 1024],
  [896, 1152],
  [768, 1344],
]

const STRENGTHS = [0, 0.4, 0.7, 1, 1.3]

interface Seed {
  id: string
  name: string
  type: LoraType
  base: string
  author?: string
  source?: string
  license?: string
  triggers?: string[]
  strength: number
  clip?: number
  tags?: string[]
  note?: string
  hue: number
  uses: number
  /** 版本名稱，由舊到新；自製的可以帶步數 */
  versions?: [name: string, steps?: number, checkpoint?: boolean, note?: string][]
  samples?: number
  noPreview?: boolean
  prompt?: string
  training?: Partial<LoraTraining>
}

const ANIMA = 'Anima'
const KREA = 'Krea 2'
const ILLU = 'Illustrious-XL'
const NOOB = 'NoobAI-XL'

const SEEDS: Seed[] = [
  {
    id: 'harune-mage',
    name: 'harune_mage',
    type: 'character',
    base: ANIMA,
    triggers: ['harune_mage'],
    strength: 0.8,
    tags: ['晴音', '見習魔導士', '主線角色'],
    note: 'v3 修正了髮夾位置左右顛倒的問題；強度超過 1.0 服裝會開始僵硬。',
    hue: 328,
    uses: 214,
    versions: [
      ['v1', 1200, false, '第一版，資料集 24 張'],
      ['v2', 2000, false, '補了側面與背面'],
      ['v3-step1600', 1600, true, '中途 Checkpoint，臉比較柔'],
      ['v3', 2400, false, '目前主力'],
    ],
    samples: 8,
    prompt: 'harune_mage, 1girl, solo, upper body, looking at viewer, simple background',
    training: { dataset: 'harune_2026-10-28_c41f', trainImages: 42, valImages: 6, steps: 2400, epochs: 0, rank: 16, alpha: 8 },
  },
  {
    id: 'byakuya-scout',
    name: 'byakuya_scout',
    type: 'character',
    base: ANIMA,
    triggers: ['byakuya_scout'],
    strength: 0.85,
    tags: ['白夜', '旅團斥候'],
    note: '披風顏色容易偏藍，提示詞補上 dark cape 比較穩。',
    hue: 222,
    uses: 96,
    versions: [
      ['v1', 1500],
      ['v2', 2200, false, '加入戰鬥姿勢'],
    ],
    samples: 6,
    prompt: 'byakuya_scout, 1boy, solo, cape, standing, forest, looking away',
    training: { dataset: 'byakuya_2026-11-03_9a20', trainImages: 36, valImages: 4, steps: 2200, epochs: 0, rank: 16, alpha: 8 },
  },
  {
    id: 'geo-robot',
    name: 'geo_robot',
    type: 'character',
    base: ANIMA,
    triggers: ['geo_robot'],
    strength: 1,
    tags: ['幾何機器人', '吉祥物'],
    note: '',
    hue: 96,
    uses: 58,
    versions: [['v1', 1800]],
    samples: 5,
    prompt: 'geo_robot, robot, no humans, full body, white background',
    training: { dataset: 'geo_robot_2026-10-12_77be', trainImages: 28, valImages: 4, steps: 1800, epochs: 0, rank: 8, alpha: 4 },
  },
  {
    id: 'flatpaint-mix',
    name: 'flatpaint_mix',
    type: 'style',
    base: ANIMA,
    triggers: ['flatpaint'],
    strength: 0.7,
    tags: ['厚塗', '自用畫風'],
    note: '用自己挑的 60 張圖訓練的畫風，和角色 LoRA 疊加時降到 0.5。',
    hue: 18,
    uses: 41,
    versions: [
      ['v1', 3000],
      ['v2', 4200, false, '降低了對比'],
    ],
    samples: 6,
    prompt: 'flatpaint, 1girl, solo, cafe, window light, upper body',
    training: { dataset: 'style_flatpaint_2026-11-10_e3d1', trainImages: 60, valImages: 8, steps: 4200, epochs: 0, rank: 32, alpha: 16, resolution: 768 },
  },
  {
    id: 'aniframe',
    name: 'AniFrame v1.1',
    type: 'style',
    base: ANIMA,
    author: 'aniframe_lab',
    source: 'https://example.com/models/aniframe',
    license: 'CC BY-NC 4.0',
    triggers: ['@anifr'],
    strength: 0.9,
    tags: ['動畫截圖', '官方畫風'],
    note: '幾乎每個 Anima 任務都會搭配。',
    hue: 196,
    uses: 388,
    versions: [['v1.0'], ['v1.1']],
    samples: 8,
    prompt: '@anifr, 1girl, solo, school uniform, classroom, anime screencap',
  },
  {
    id: 'city-pop-palette',
    name: 'city-pop-palette',
    type: 'style',
    base: ANIMA,
    author: 'kuroha_rin',
    source: 'https://example.com/models/city-pop-palette',
    license: 'CC BY 4.0',
    triggers: ['citypop style'],
    strength: 0.8,
    tags: ['80 年代', '霓虹', '配色'],
    hue: 312,
    uses: 64,
    samples: 7,
    prompt: 'citypop style, 1girl, night street, neon signs, retro anime style',
  },
  {
    id: 'flat-color-anime',
    name: 'flat-color-anime',
    type: 'style',
    base: ANIMA,
    author: 'kuroha_rin',
    source: 'https://example.com/models/flat-color-anime',
    license: 'CC BY 4.0',
    triggers: ['flat color'],
    strength: 0.5,
    clip: 0.4,
    tags: ['平塗', '賽璐璐'],
    hue: 46,
    uses: 37,
    samples: 5,
    prompt: 'flat color, 1girl, solo, limited palette, simple shading',
  },
  {
    id: 'watercolor-wash',
    name: 'watercolor-wash-v2',
    type: 'style',
    base: ANIMA,
    author: 'studio-mizu',
    source: 'https://example.com/models/watercolor-wash',
    license: 'CC BY-NC 4.0',
    triggers: ['wtrclr'],
    strength: 0.9,
    tags: ['水彩', '紙紋'],
    note: '搭配 soft-pastel-light 0.4 效果最好。',
    hue: 168,
    uses: 82,
    versions: [['v1'], ['v2']],
    samples: 8,
    prompt: 'wtrclr, watercolor (medium), 1girl, flower field, soft lighting',
  },
  {
    id: 'soft-pastel-light',
    name: 'soft-pastel-light',
    type: 'lighting',
    base: ILLU,
    author: 'studio-mizu',
    source: 'https://example.com/models/soft-pastel-light',
    license: 'CC BY-NC 4.0',
    triggers: ['pastel light'],
    strength: 0.6,
    tags: ['柔光', '粉彩'],
    hue: 342,
    uses: 45,
    samples: 6,
    prompt: 'pastel light, 1girl, portrait, backlighting, bloom',
  },
  {
    id: 'rim-backlight',
    name: 'rim-backlight-xl',
    type: 'lighting',
    base: ILLU,
    author: 'lumen.works',
    source: 'https://example.com/models/rim-backlight',
    license: 'CreativeML Open RAIL-M',
    triggers: ['rim light', 'backlit'],
    strength: 0.7,
    tags: ['逆光', '輪廓光'],
    hue: 28,
    uses: 3,
    noPreview: true,
  },
  {
    id: 'detail-tweaker',
    name: 'detail-tweaker-xl',
    type: 'concept',
    base: NOOB,
    author: 'lumen.works',
    source: 'https://example.com/models/detail-tweaker',
    license: 'CreativeML Open RAIL-M',
    strength: 0.6,
    tags: ['細節', '可用負值'],
    note: '沒有觸發詞。正值增加細節，負值讓畫面更乾淨。',
    hue: 204,
    uses: 120,
    samples: 6,
    prompt: 'scenery, no humans, city, highly detailed',
  },
  {
    id: 'mecha-armor',
    name: 'mecha-armor-xl',
    type: 'outfit',
    base: ILLU,
    author: 'nagi07',
    source: 'https://example.com/models/mecha-armor',
    license: 'CC BY-NC 4.0',
    triggers: ['mecha armor'],
    strength: 0.85,
    tags: ['機甲', '裝甲'],
    hue: 212,
    uses: 52,
    samples: 7,
    prompt: 'mecha armor, 1girl, mechanical wings, hangar, dynamic pose',
  },
  {
    id: 'raincoat-set',
    name: 'raincoat-set',
    type: 'outfit',
    base: ANIMA,
    author: 'nagi07',
    source: 'https://example.com/models/raincoat-set',
    license: 'CC BY 4.0',
    triggers: ['yellow raincoat', 'rain boots'],
    strength: 0.75,
    tags: ['雨衣', '雨天'],
    hue: 52,
    uses: 19,
    samples: 4,
    prompt: 'yellow raincoat, rain boots, 1girl, rain, puddle, full body',
  },
  {
    id: 'houtei9-style',
    name: 'houtei9_style',
    type: 'style',
    base: KREA,
    author: 'houtei9',
    source: 'https://example.com/models/houtei9-style',
    license: 'CC BY-NC-SA 4.0',
    triggers: ['houtei9'],
    strength: 0.7,
    clip: 0,
    tags: ['Krea 預設組合'],
    hue: 276,
    uses: 140,
    samples: 5,
    prompt: 'houtei9, 1girl, standing, detailed outfit, gradient background',
  },
  {
    id: 'masterpieces',
    name: 'masterpieces-v51',
    type: 'style',
    base: KREA,
    author: 'kr_collective',
    source: 'https://example.com/models/masterpieces',
    license: 'CreativeML Open RAIL-M',
    strength: 0.7,
    clip: 1,
    tags: ['Krea 預設組合', '質感'],
    hue: 14,
    uses: 151,
    versions: [['v48'], ['v51']],
    samples: 6,
    prompt: 'portrait, close-up, detailed eyes, soft shadow',
  },
  {
    id: 'krea-in-real',
    name: 'Krea_2_in_real',
    type: 'concept',
    base: KREA,
    author: 'kr_collective',
    source: 'https://example.com/models/krea-in-real',
    license: 'CreativeML Open RAIL-M',
    triggers: ['in real'],
    strength: 0.6,
    clip: 0,
    tags: ['Krea 預設組合', '寫實感'],
    hue: 130,
    uses: 149,
    samples: 6,
    prompt: 'in real, scenery, landscape, dramatic sky',
  },
]

/** 資料夾裡有、但還沒填資料的檔案 */
const UNSORTED = ['dl_20261120_style_xl.safetensors', 'unknown_char_e12.safetensors', 'lighting_test_0007.safetensors']

function lossCurve(points: number) {
  let value = between(0.16, 0.2)
  return Array.from({ length: points }, (_, i) => {
    value = Math.max(0.035, value * (0.93 + rand() * 0.05) + (rand() - 0.5) * 0.006)
    return Number((value + (i < 3 ? 0.02 : 0)).toFixed(4))
  })
}

function build(): Lora[] {
  const now = Date.now()
  const loras: Lora[] = SEEDS.map((s) => {
    const own = !s.author
    const added = now - between(3, 120) * DAY
    const names: NonNullable<Seed['versions']> = s.versions ?? [['v1']]
    const versions: LoraVersion[] = names.map(([name, steps, checkpoint, note], i) => ({
      id: `${s.id}-${name}`,
      name,
      file: `${s.name.replace(/\s+v[\d.]+$/, '').replace(/[^\w.-]+/g, '_')}_${name}.safetensors`,
      size: Math.round(between(18, 230)),
      hash: hex(),
      createdAt: added - (names.length - 1 - i) * between(4, 12) * DAY,
      steps,
      checkpoint,
      note,
    }))
    const current = [...versions].reverse().find((v) => !v.checkpoint)!
    const prompt = s.prompt ?? ''
    return {
      id: s.id,
      name: s.name,
      type: s.type,
      base: s.base,
      own,
      author: s.author ?? null,
      source: s.source ?? '',
      license: s.license ?? (own ? '自用' : ''),
      triggers: s.triggers ?? [],
      strength: s.strength,
      clip: s.clip ?? s.strength,
      tags: s.tags ?? [],
      note: s.note ?? '',
      favorite: rand() < 0.3,
      organized: true,
      hue: s.hue,
      seed: Math.floor(rand() * 1000),
      addedAt: current.createdAt,
      uses: s.uses,
      versions,
      current: current.id,
      preview: s.noPreview ? null : { seed: Math.floor(rand() * 4_294_967_295), prompt, strengths: STRENGTHS },
      samples: Array.from({ length: s.samples ?? 0 }, (_, i) => {
        const [width, height] = SIZES[Math.floor(rand() * SIZES.length)]
        return {
          id: `${s.id}-s${i}`,
          hue: Math.round((s.hue + between(-30, 30) + 360) % 360),
          seed: Math.floor(rand() * 1000),
          width,
          height,
          strength: Number((s.strength + (rand() < 0.3 ? between(-0.2, 0.2) : 0)).toFixed(2)),
          prompt,
        }
      }),
      training: s.training
        ? {
            dataset: '',
            trainImages: 0,
            valImages: 0,
            rank: 16,
            alpha: 8,
            learningRate: 0.0001,
            steps: 2000,
            epochs: 0,
            batch: 1,
            resolution: 512,
            optimizer: 'AdamW',
            scheduler: 'cosine',
            precision: 'bf16',
            duration: Math.round(between(1500, 5400)),
            loss: lossCurve(48),
            ...s.training,
          }
        : undefined,
    }
  })

  UNSORTED.forEach((file, i) => {
    const id = `unsorted-${i}`
    loras.push({
      id,
      name: file.replace(/\.safetensors$/, ''),
      type: null,
      base: '',
      own: false,
      author: null,
      source: '',
      license: '',
      triggers: [],
      strength: 0.8,
      clip: 0.8,
      tags: [],
      note: '',
      favorite: false,
      organized: false,
      hue: 0,
      seed: 0,
      addedAt: now - between(0.2, 5) * DAY,
      uses: 0,
      versions: [{ id: `${id}-v1`, name: 'v1', file, size: Math.round(between(30, 220)), hash: hex(), createdAt: now - DAY }],
      current: `${id}-v1`,
      preview: null,
      samples: [],
    })
  })

  return loras
}

const state = reactive({ loras: live ? [] : build().map((lora) => ({ ...lora, family: familyOfBase(lora.base).family })) })

/** 可以選的基底模型 */
export const LORA_BASES = [ANIMA, KREA, ILLU, NOOB]

export function useLorasStore() {
  return {
    state,
    async toggleFavorite(lora: Lora) {
      if(live)await metadata("lora",decodeURIComponent(lora.id),{favorite:!lora.favorite})
      lora.favorite = !lora.favorite
    },
    async setCurrent(lora: Lora, versionId: string) {
      if(live){
       if(versionId.startsWith('ckpt:')){const [,parent,file]=versionId.split(':');versionId=await desk('registerCheckpoint',{parent,file})}
       await metadata("lora",decodeURIComponent(lora.id),{current:versionId});window.dispatchEvent(new Event("studio-refresh"))
      }
      lora.current = versionId
    },
    /** 指定封面：效果圖之一；傳 null 改回自動（第一張效果圖） */
    async setCover(lora: Lora, sample: LoraSample | null) {
      if (live) {
        await metadata('lora', decodeURIComponent(lora.id), { cover: sample?.id ?? '' })
        window.dispatchEvent(new Event('studio-refresh'))
      }
      lora.cover = sample?.id ?? ''
      const auto = lora.samples[0]
      const pick = sample ?? auto
      if (pick) Object.assign(lora, { hue: pick.hue, seed: pick.seed })
    },
    /** 上傳一張圖當封面：存成附件圖片後指定 */
    async uploadCover(lora: Lora, file: File) {
      if (live) {
        const id = await desk('upload', { bytes: await fileBytes(file), name: file.name }) as string
        await metadata('lora', decodeURIComponent(lora.id), { cover: id })
        window.dispatchEvent(new Event('studio-refresh'))
        lora.cover = id
        return
      }
      // 預覽模式：直接用本機網址顯示
      lora.cover = 'upload:' + file.name
      lora.seed = thumb(URL.createObjectURL(file))
    },
    /** 送出一組效果預覽任務（示意：直接視為完成） */
    async generatePreview(lora: Lora) {
      if(live){const character=rows.value.find(r=>r.id===lora.current)?.character||rows.value.find(r=>r.kind==='character')?.id
      lora.preview=await desk('preview',{id:lora.versions.find(v=>v.id===lora.current)?.file||decodeURIComponent(lora.id),group:decodeURIComponent(lora.id),character,prompt:lora.preview?.prompt||[...lora.triggers,'portrait, studio lighting'].join(', '),...(lora.preview?{seed:lora.preview.seed}:{})});return}
      lora.preview = {
        seed: Math.floor(Math.random() * 4_294_967_295),
        prompt: lora.preview?.prompt || [...lora.triggers, '1girl, solo, upper body, simple background'].join(', '),
        strengths: STRENGTHS,
      }
      if (!lora.hue) lora.hue = Math.floor(Math.random() * 360)
    },
  }
}
