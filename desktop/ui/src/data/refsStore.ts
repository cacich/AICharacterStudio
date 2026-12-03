import { live } from './workstation'
import { desk, metadata, refDetails, loadDetail, toGraph, reload } from './production'
/** 外部作品、資料夾、收藏與工作流分組。 */
import { reactive } from 'vue'
import type { JobGraph } from './jobGraph'
import { buildRefGraph, type Technique } from './refGraph'

/** 一種節點結構（節點與接線相同的作品歸在同一組） */
export interface RefWorkflow {
  /** 結構指紋 */
  id: string
  /** 使用者取的名字，或對應到工作流管理裡已存的名稱；沒有就是 null */
  name: string | null
  /** 工作流管理裡已經有同樣結構的工作流 */
  saved: boolean
  techniques: Technique[]
  base: 'ckpt' | 'unet'
  lora: boolean
  nodeCount: number
  /** 縮小示意圖用的節點圖 */
  graph: JobGraph
}

/** 工作流管理裡已經保存的工作流（另存時用來判斷是否重複） */
export interface LibraryWorkflow {
  id: string
  name: string
  version: string
  /** 結構指紋：節點與接線相同就會一樣，不看參數值 */
  fingerprint: string
  /** 生成設定的指紋；和作品的 setting 相同代表連模型、LoRA、採樣設定都一樣 */
  setting: string | null
}

export interface RefLora {
  name: string
  /** 模型強度 */
  weight: number | null
  /** CLIP 強度 */
  clip: number | null
}

export interface ResourceAvailability {
  hash?: string | null
  installable?: boolean
  /** 完全相符（模型比對雜湊）的本機檔案；空的就是未安裝 */
  paths: string[]
  /**
   * 只有模型會有：雜湊和參考圖記錄不同、但替這個模型名稱下載的 Civitai 發布檔。
   * 參考資源把它顯示成「已安裝發布檔」，不再提供下載；其他功能判斷是否安裝時仍只看 paths。
   */
  alternates?: string[]
  url: string
  action: 'download' | 'candidate' | 'search'
}

export interface RefMeta {
  sampleWidth?: number
  sampleHeight?: number
  models?: string[]
  availability?: Record<'model' | 'lora', Record<string, ResourceAvailability>>
  workflow: string
  /** 生成設定的指紋：工作流、模型、LoRA、採樣設定都相同才會一樣（不看提示詞與 seed） */
  setting: string
  model: string
  loras: RefLora[]
  sampler: string
  scheduler: string
  steps: number
  cfg: number
  seed: number
  denoise: number
  positive: string
  negative: string
  triggers: string[]
  /** 內嵌資料裡有沒有畫布格式的工作流 JSON、可執行的 API Prompt JSON */
  hasCanvas: boolean
  hasApi: boolean
}

export interface RefArt {
  id: string
  file: string
  /** 所在的子資料夾路徑，由外到內；直接放在根目錄就是空陣列 */
  folder: string[]
  format: 'PNG' | 'JPG' | 'WebP'
  width: number
  height: number
  /** 示意圖的色相與變化種子 */
  hue: number
  seed: number
  /** 縮圖的平均色（#rrggbb），縮圖載入前當底色；縮圖還沒做好時沒有 */
  color?: string
  /** 實際縮圖的網址（正式介面才有） */
  thumb?: string
  favorite: boolean
  addedAt: number
  /** 沒有內嵌生成資料就是 null */
  meta: RefMeta | null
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
const rand = mulberry32(20261126)
const between = (min: number, max: number) => min + rand() * (max - min)
const pickSome = <T,>(list: T[], n: number) => [...list].sort(() => rand() - 0.5).slice(0, n)

/* ---------- 工作流分組 ---------- */
const WORKFLOW_DEFS: Omit<RefWorkflow, 'nodeCount' | 'graph'>[] = [
  { id: '7c1e', name: null, saved: false, techniques: ['txt2img'], base: 'ckpt', lora: false },
  { id: 'a3f9', name: '兩段式高清修復', saved: false, techniques: ['txt2img', 'hires'], base: 'ckpt', lora: true },
  { id: '5d02', name: 'Anima 文生圖', saved: true, techniques: ['txt2img', 'hires', 'detailer'], base: 'ckpt', lora: true },
  { id: 'e811', name: null, saved: false, techniques: ['img2img'], base: 'ckpt', lora: true },
  { id: 'b46a', name: '姿勢控制＋高清', saved: false, techniques: ['txt2img', 'controlnet', 'hires'], base: 'ckpt', lora: true },
  { id: '29cf', name: null, saved: false, techniques: ['inpaint'], base: 'ckpt', lora: false },
  { id: 'f0b7', name: null, saved: false, techniques: ['txt2img', 'upscale'], base: 'ckpt', lora: true },
  { id: 'c93d', name: 'Krea 雙階段', saved: true, techniques: ['txt2img', 'hires'], base: 'unet', lora: true },
]

const NEGATIVES = [
  'worst quality, low quality, bad anatomy, extra fingers, text, watermark, signature',
  'lowres, blurry, jpeg artifacts, multiple views, bad hands, logo',
]

const THEMES = {
  city: {
    hue: 318,
    base: '1girl, solo, city pop, neon signs, night street, retro anime style',
    extra: ['looking back', 'wind', 'short hair', 'bomber jacket', 'vending machine', 'rain', 'reflections', 'headphones', 'crosswalk'],
  },
  night: {
    hue: 232,
    base: 'night, cityscape, scenery, starry sky, building lights',
    extra: ['rooftop', '1girl', 'from behind', 'long exposure', 'bridge', 'moon', 'light particles', 'wide shot'],
  },
  water: {
    hue: 168,
    base: 'watercolor (medium), 1girl, soft lighting, pastel colors, traditional media',
    extra: ['flower field', 'white dress', 'straw hat', 'paper texture', 'backlighting', 'hydrangea', 'riverside', 'cat'],
  },
  flower: {
    hue: 344,
    base: '1girl, flowers, upper body, delicate, bloom, floral background',
    extra: ['rose', 'lily', 'closed eyes', 'hair ornament', 'lace', 'petals', 'holding bouquet', 'sunlight'],
  },
  mecha: {
    hue: 204,
    base: 'mecha musume, mechanical parts, armor, science fiction, 1girl',
    extra: ['mechanical wings', 'glowing eyes', 'hangar', 'dynamic pose', 'thrusters', 'visor', 'energy blade', 'debris'],
  },
  sheet: {
    hue: 42,
    base: 'character sheet, multiple views, turnaround, white background, full body',
    extra: ['front view', 'side view', 'back view', 'color palette', 'expression chart', 'weapon detail'],
  },
  stand: {
    hue: 268,
    base: '1girl, full body, standing, simple background, game cg, detailed outfit',
    extra: ['long hair', 'uniform', 'cape', 'sword', 'thighhighs', 'smile', 'hand on hip', 'gradient background'],
  },
  scene: {
    hue: 26,
    base: 'scenery, no humans, landscape, dramatic sky, highly detailed',
    extra: ['sunset', 'mountains', 'lake', 'fog', 'ruins', 'meadow', 'cliff', 'god rays', 'autumn leaves'],
  },
  face: {
    hue: 12,
    base: 'portrait, close-up, detailed eyes, looking at viewer, soft shadow',
    extra: ['rim light', 'freckles', 'short hair', 'earrings', 'profile', 'window light', 'bokeh', 'turtleneck'],
  },
  misc: {
    hue: 96,
    base: '1girl, solo, casual clothes, indoors',
    extra: ['cafe', 'book', 'window', 'sitting', 'smile', 'plant', 'coffee cup'],
  },
} as const

type Theme = keyof typeof THEMES

/** LoRA 的觸發詞 */
const TRIGGERS: Record<string, string> = {
  'city-pop-palette': 'citypop style',
  'flat-color-anime': 'flat color',
  'watercolor-wash-v2': 'wtrclr',
  'houtei9_style': 'houtei9',
  'geo_robot_v1': 'geo_robot',
  'mecha-armor-xl': 'mecha armor',
  'detail-tweaker-xl': '',
  'masterpieces-v51': '',
  'Krea_2_in_real': 'in real',
  'soft-pastel-light': 'pastel light',
}

interface Recipe {
  folder: string[]
  stem: string
  wf: string
  theme: Theme
  model: string
  loras: [name: string, weight: number, clip?: number][]
  sampler: string
  scheduler: string
  steps: number
  cfg: number
  /** 第一段採樣的尺寸 */
  size: [number, number]
  count: number
  format?: RefArt['format']
  /** 內嵌資料缺少畫布 JSON（例如只存了 API Prompt） */
  noCanvas?: boolean
}

const ANIMA = 'Anima Base v1.0'
const NOOB = 'NoobAI-XL 1.1'
const ILLU = 'Illustrious-XL v2.0'
const KREA = 'Krea 2 Turbo'

const RECIPES: Recipe[] = [
  { folder: ['kuroha_rin', 'city-pop'], stem: 'citypop', wf: 'a3f9', theme: 'city', model: ANIMA, loras: [['city-pop-palette', 0.8], ['flat-color-anime', 0.5, 0.4]], sampler: 'er_sde', scheduler: 'simple', steps: 30, cfg: 4.5, size: [832, 1216], count: 6 },
  { folder: ['kuroha_rin', 'city-pop'], stem: 'citypop_pose', wf: 'b46a', theme: 'city', model: ANIMA, loras: [['city-pop-palette', 0.8]], sampler: 'er_sde', scheduler: 'simple', steps: 28, cfg: 4.5, size: [832, 1216], count: 4 },
  { folder: ['kuroha_rin', '夜景習作'], stem: 'night', wf: '7c1e', theme: 'night', model: NOOB, loras: [], sampler: 'euler_a', scheduler: 'normal', steps: 28, cfg: 5.5, size: [1344, 768], count: 5 },
  { folder: ['kuroha_rin', '夜景習作'], stem: 'night_4x', wf: 'f0b7', theme: 'night', model: NOOB, loras: [['detail-tweaker-xl', 0.6]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 30, cfg: 5, size: [1216, 832], count: 3 },
  { folder: ['kuroha_rin'], stem: 'sketch', wf: '7c1e', theme: 'misc', model: NOOB, loras: [], sampler: 'euler_a', scheduler: 'normal', steps: 24, cfg: 5.5, size: [1024, 1024], count: 2 },
  { folder: ['studio-mizu', '水彩系列'], stem: 'aquarelle', wf: '5d02', theme: 'water', model: ANIMA, loras: [['watercolor-wash-v2', 0.9], ['soft-pastel-light', 0.4]], sampler: 'er_sde', scheduler: 'simple', steps: 30, cfg: 4.5, size: [896, 1152], count: 7 },
  { folder: ['studio-mizu', '水彩系列'], stem: 'aquarelle_i2i', wf: 'e811', theme: 'water', model: ANIMA, loras: [['watercolor-wash-v2', 0.9]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 24, cfg: 5, size: [1152, 896], count: 4 },
  { folder: ['studio-mizu', '花與少女'], stem: 'bloom', wf: 'a3f9', theme: 'flower', model: ILLU, loras: [['soft-pastel-light', 0.7], ['masterpieces-v51', 0.5]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 28, cfg: 6, size: [832, 1216], count: 5 },
  { folder: ['studio-mizu', '花與少女'], stem: 'bloom_fix', wf: '29cf', theme: 'flower', model: ILLU, loras: [], sampler: 'dpmpp_sde', scheduler: 'karras', steps: 20, cfg: 6, size: [832, 1216], count: 3, noCanvas: true },
  { folder: ['nagi07', '機甲少女'], stem: 'mecha', wf: 'b46a', theme: 'mecha', model: ILLU, loras: [['mecha-armor-xl', 0.85], ['geo_robot_v1', 0.6, 0.5]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 30, cfg: 6, size: [832, 1216], count: 5 },
  { folder: ['nagi07', '機甲少女'], stem: 'mecha_wide', wf: 'a3f9', theme: 'mecha', model: ILLU, loras: [['mecha-armor-xl', 0.85]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 30, cfg: 6, size: [1216, 832], count: 4 },
  { folder: ['nagi07', '機甲少女', '設定稿'], stem: 'mecha_sheet', wf: '7c1e', theme: 'sheet', model: ILLU, loras: [], sampler: 'euler_a', scheduler: 'normal', steps: 26, cfg: 6.5, size: [1536, 1024], count: 4 },
  { folder: ['nagi07', '立繪'], stem: 'tachie', wf: '5d02', theme: 'stand', model: ANIMA, loras: [['houtei9_style', 0.7], ['detail-tweaker-xl', 0.5]], sampler: 'er_sde', scheduler: 'simple', steps: 30, cfg: 4.5, size: [768, 1344], count: 6 },
  { folder: ['nagi07', '立繪'], stem: 'tachie_4x', wf: 'f0b7', theme: 'stand', model: ANIMA, loras: [['houtei9_style', 0.7]], sampler: 'er_sde', scheduler: 'simple', steps: 30, cfg: 4.5, size: [768, 1344], count: 3 },
  { folder: ['lumen.works', '風景'], stem: 'vista', wf: 'c93d', theme: 'scene', model: KREA, loras: [['Krea_2_in_real', 0.6]], sampler: 'euler', scheduler: 'beta', steps: 12, cfg: 1, size: [1344, 768], count: 6 },
  { folder: ['lumen.works', '風景'], stem: 'vista_4x', wf: 'f0b7', theme: 'scene', model: NOOB, loras: [['detail-tweaker-xl', 0.8]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 32, cfg: 5, size: [1216, 832], count: 4 },
  { folder: ['lumen.works', '肖像'], stem: 'visage', wf: 'c93d', theme: 'face', model: KREA, loras: [['Krea_2_in_real', 0.75]], sampler: 'euler', scheduler: 'beta', steps: 12, cfg: 1, size: [1024, 1024], count: 4 },
  { folder: ['lumen.works', '肖像'], stem: 'visage_i2i', wf: 'e811', theme: 'face', model: ILLU, loras: [['soft-pastel-light', 0.6]], sampler: 'dpmpp_2m', scheduler: 'karras', steps: 24, cfg: 5.5, size: [896, 1152], count: 3, format: 'WebP' },
  { folder: [], stem: 'ComfyUI', wf: '7c1e', theme: 'misc', model: ANIMA, loras: [], sampler: 'er_sde', scheduler: 'simple', steps: 30, cfg: 4.5, size: [1024, 1024], count: 3 },
]

/** 沒有內嵌生成資料的圖（轉檔、截圖、從社群網站存下來的） */
const BARE: Pick<RefArt, 'folder' | 'file' | 'format' | 'width' | 'height' | 'hue'>[] = [
  { folder: [], file: 'saved_20261102_2231.jpg', format: 'JPG', width: 1200, height: 1600, hue: 150 },
  { folder: [], file: 'palette_reference.webp', format: 'WebP', width: 1600, height: 900, hue: 60 },
  { folder: ['kuroha_rin', 'city-pop'], file: 'cover_scan.jpg', format: 'JPG', width: 1500, height: 1500, hue: 300 },
  { folder: ['studio-mizu', '水彩系列'], file: 'paper_texture_sample.jpg', format: 'JPG', width: 2048, height: 1365, hue: 180 },
  { folder: ['nagi07', '立繪'], file: 'pose_idea.webp', format: 'WebP', width: 900, height: 1600, hue: 250 },
  { folder: ['lumen.works', '風景'], file: 'photo_ref_lake.jpg', format: 'JPG', width: 2400, height: 1350, hue: 200 },
]

function scaleOf(techniques: Technique[]) {
  return (techniques.includes('hires') ? 1.5 : 1) * (techniques.includes('upscale') ? 2 : 1)
}

function settingKey(r: Recipe) {
  const loras = r.loras.map(([name, weight, clip]) => `${name}:${weight}:${clip ?? weight}`).join('+')
  return [r.wf, r.model, loras, r.sampler, r.scheduler, r.steps, r.cfg].join('|')
}

function build() {
  const DAY = 86_400_000
  const now = Date.now()
  const arts: RefArt[] = []
  let serial = 0

  for (const r of RECIPES) {
    const def = WORKFLOW_DEFS.find((w) => w.id === r.wf)!
    const theme = THEMES[r.theme]
    const scale = scaleOf(def.techniques)
    const loras = r.loras.map(([name, weight, clip]) => ({ name, weight, clip: clip ?? weight }))
    const triggers = loras.map((l) => TRIGGERS[l.name]).filter(Boolean)
    const fromImage = def.techniques.includes('img2img') || def.techniques.includes('inpaint')
    const negative = NEGATIVES[arts.length % NEGATIVES.length]
    // 同一批作品是在相近的時間存進來的
    const batchTime = now - between(1, 70) * DAY

    for (let i = 0; i < r.count; i++) {
      serial++
      const tags = [...triggers, 'masterpiece, best quality', theme.base, ...pickSome([...theme.extra], 3 + Math.floor(rand() * 3))]
      arts.push({
        id: `art-${serial}`,
        file: `${r.stem}_${String(Math.floor(between(1, 900)) + i).padStart(5, '0')}_.${(r.format ?? 'PNG').toLowerCase()}`,
        folder: r.folder,
        format: r.format ?? 'PNG',
        width: Math.round(r.size[0] * scale),
        height: Math.round(r.size[1] * scale),
        hue: Math.round((theme.hue + between(-26, 26) + 360) % 360),
        seed: Math.floor(rand() * 1000),
        favorite: rand() < 0.16,
        addedAt: batchTime - i * 14 * 60_000,
        meta: {
          workflow: r.wf,
          setting: settingKey(r),
          model: r.model,
          loras,
          sampler: r.sampler,
          scheduler: r.scheduler,
          steps: r.steps,
          cfg: r.cfg,
          seed: Math.floor(rand() * 4_294_967_295),
          denoise: def.techniques.includes('inpaint') ? 0.75 : fromImage ? 0.6 : 1,
          positive: tags.join(', '),
          negative,
          triggers,
          hasCanvas: !r.noCanvas,
          hasApi: true,
        },
      })
    }
  }

  BARE.forEach((bare, i) => {
    arts.push({ ...bare, id: `bare-${i}`, seed: Math.floor(rand() * 1000), favorite: false, addedAt: now - between(2, 60) * DAY, meta: null })
  })

  arts.sort((a, b) => b.addedAt - a.addedAt)

  // 每種工作流用第一張作品的設定組出示意圖
  const workflows: RefWorkflow[] = WORKFLOW_DEFS.map((def) => {
    const sample = arts.find((a) => a.meta?.workflow === def.id)
    const graph = buildRefGraph(sourceOf(def, sample ?? arts[0]))
    return { ...def, nodeCount: graph.nodes.length, graph }
  })

  // 工作流管理裡既有的工作流：其中兩個和這裡的作品結構相同
  const settingOf = (stem: string) => {
    const recipe = RECIPES.find((r) => r.stem === stem)
    return recipe ? settingKey(recipe) : null
  }
  const library: LibraryWorkflow[] = [
    { id: 'lib-1', name: 'Anima 文生圖', version: 'v2', fingerprint: '5d02', setting: null },
    { id: 'lib-2', name: 'Anima 文生圖', version: 'v3', fingerprint: '5d02', setting: settingOf('aquarelle') },
    { id: 'lib-3', name: 'Krea 雙階段', version: 'v1', fingerprint: 'c93d', setting: settingOf('vista') },
    { id: 'lib-4', name: 'Anima 參考圖', version: 'v2', fingerprint: '91aa', setting: null },
    { id: 'lib-5', name: 'MOSS 修復', version: 'v1', fingerprint: 'd7e0', setting: null },
  ]

  return { arts, workflows, library }
}

function sourceOf(def: Pick<RefWorkflow, 'base' | 'lora' | 'techniques'>, art: RefArt) {
  const meta = art.meta
  const scale = scaleOf(def.techniques)
  return {
    base: def.base,
    lora: def.lora,
    techniques: def.techniques,
    model: meta?.model ?? ANIMA,
    loras: meta?.loras ?? [],
    steps: meta?.steps ?? 30,
    cfg: meta?.cfg ?? 4.5,
    seed: meta?.seed ?? 0,
    sampler: meta?.sampler ?? 'euler',
    scheduler: meta?.scheduler ?? 'simple',
    denoise: meta?.denoise ?? 1,
    width: Math.round(art.width / scale),
    height: Math.round(art.height / scale),
    positive: meta?.positive ?? '',
    negative: meta?.negative ?? '',
  }
}

const data = live?{arts:[] as RefArt[],workflows:[] as RefWorkflow[],library:[] as LibraryWorkflow[]}:build()

const state = reactive({
  arts: data.arts,
  workflows: data.workflows,
  library: data.library,
})

/** 這張作品自己的流程圖 */
export function graphOf(art: RefArt): JobGraph | null {
  if(live){
    const exports=refDetails[art.id]?.exports
    if(exports?.prompt||exports?.workflow)return toGraph(JSON.parse(exports.prompt||exports.workflow))
    return state.workflows.find(w=>w.id===art.meta?.workflow)?.graph||null
  }
  const def = art.meta && state.workflows.find((w) => w.id === art.meta!.workflow)
  return def ? buildRefGraph(sourceOf(def, art)) : null
}

/** 內嵌的原始紀錄（示意）：以 API Prompt 的格式列出每個節點 */
export function rawOf(art: RefArt): string {
  if(live)return refDetails[art.id]?.exports?.prompt||refDetails[art.id]?.raw||""
  const graph = graphOf(art)
  if (!graph) return ''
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

export function useRefsStore() {
  return {
    state,
    workflowOf: (id: string) => state.workflows.find((w) => w.id === id),
    async toggleFavorite(art: RefArt) {
      if(live)await metadata("reference",art.id,{favorite:!art.favorite})
      art.favorite = !art.favorite
    },
    async renameWorkflow(id: string, name: string) {
      if(live)await metadata("family",id,{name:name.trim()})
      const wf = state.workflows.find((w) => w.id === id)
      if (wf) wf.name = name.trim() || null
    },
    /** 把這張圖的工作流存進工作流管理 */
    async saveWorkflow(art: RefArt, name: string, version: string, dropLoras: string[] = []) {
      if(live){const m=await loadDetail(art.id);await desk('workflowSave',{name,version,origin:'refs',json:m.exports.prompt||m.exports.workflow,dropLoras});reload();return}
      if (!art.meta) return
      state.library.push({
        id: `lib-${state.library.length + 1}`,
        name,
        version,
        fingerprint: art.meta.workflow,
        setting: art.meta.setting,
      })
      const wf = state.workflows.find((w) => w.id === art.meta!.workflow)
      if (wf) {
        wf.saved = true
        wf.name ??= name
      }
    },
  }
}
