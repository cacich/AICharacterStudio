/**
 * 任務的節點圖：節點、接點、參數與連線。
 * 這裡的樣板是示意用；串接後改由 ComfyUI 的工作流 JSON（節點與 links）加上執行事件組出同樣的結構。
 */

export type PinType =
  | 'MODEL'
  | 'CLIP'
  | 'VAE'
  | 'CONDITIONING'
  | 'LATENT'
  | 'IMAGE'
  | 'MASK'
  | 'CONTROL_NET'
  | 'UPSCALE_MODEL'
  | 'DATASET'
  | 'LORA'
  | 'TAGS'

/** 接點與連線的顏色，依資料型別區分 */
export const PIN_COLORS: Record<PinType, string> = {
  MODEL: '#8f7be0',
  CLIP: '#d4a800',
  VAE: '#e2574c',
  CONDITIONING: '#e8872a',
  LATENT: '#d95fd0',
  IMAGE: '#3d8fe0',
  MASK: '#4fb37a',
  CONTROL_NET: '#18a8a8',
  UPSCALE_MODEL: '#a8793f',
  DATASET: '#1fa58a',
  LORA: '#57a639',
  TAGS: '#8a8f98',
}

export interface GraphPin {
  name: string
  type: PinType
}

export type NodeKind = 'loader' | 'conditioning' | 'sampling' | 'latent' | 'image' | 'train'
export type NodeState = 'pending' | 'cached' | 'running' | 'done'

export interface JobNode {
  id: string
  title: string
  kind: NodeKind
  inputs: GraphPin[]
  outputs: GraphPin[]
  /** 節點上的參數：名稱與值 */
  widgets: [string, string][]
  state: NodeState
  /** 該節點自己的進度 */
  value: number
  max: number
  /** 計入任務整體步數的節點（採樣器、訓練器…） */
  main?: boolean
  /** 模擬時每次前進的量 */
  inc?: number
  /** 已執行的秒數 */
  time: number
  /** 節點內嵌的即時畫面：採樣預覽或 Loss 走勢 */
  preview?: 'image' | 'loss'
}

/** 一條連線：from 節點的第 out 個輸出，接到 to 節點的第 in 個輸入 */
export interface JobLink {
  from: string
  out: number
  to: string
  in: number
  type: PinType
}

export interface JobGraph {
  nodes: JobNode[]
  links: JobLink[]
}

export type GraphTemplate = 'anima' | 'krea' | 'train' | 'tag'

/** 組圖需要的任務欄位 */
export interface GraphSource {
  mode: string
  model: string
  loras: { name: string; weight: number }[]
  total: number
  seed: number
  cfg: number
  sampler: string
  width: number
  height: number
  prompt: string
}

export const pin = (name: string, type: PinType): GraphPin => ({ name, type })
export const out = (type: PinType): GraphPin => ({ name: type, type })

/**
 * 依連線替節點分欄（節點需依執行順序排列）：欄位＝上游最遠的一欄再加一。
 * 節點圖與縮小版的示意圖共用。
 */
export function graphColumns(nodes: JobNode[], links: JobLink[]) {
  const col = new Map<string, number>()
  const into = (id: string) => links.filter((l) => l.to === id)
  const outOf = (id: string) => links.filter((l) => l.from === id)

  for (const n of nodes) {
    const ins = into(n.id)
    col.set(n.id, ins.length ? Math.max(...ins.map((l) => col.get(l.from) ?? 0)) + 1 : 0)
  }
  // 沒有輸入的節點（載入器、空白 Latent）拉到第一個使用者的前一欄，連線才不會橫跨整張圖
  for (const n of [...nodes].reverse()) {
    const outs = outOf(n.id)
    if (!into(n.id).length && outs.length) {
      col.set(n.id, Math.max(0, Math.min(...outs.map((l) => col.get(l.to) ?? 0)) - 1))
    }
  }

  const columns: JobNode[][] = []
  for (const n of nodes) (columns[col.get(n.id) ?? 0] ??= []).push(n)
  // 中間若有空欄就補上空陣列，避免稀疏陣列
  for (let i = 0; i < columns.length; i++) columns[i] ??= []
  return columns
}

export function builder() {
  const nodes: JobNode[] = []
  const links: JobLink[] = []
  return {
    nodes,
    links,
    /** 節點要依執行順序加入 */
    node(id: string, title: string, kind: NodeKind, init: Partial<JobNode> = {}) {
      nodes.push({ id, title, kind, inputs: [], outputs: [], widgets: [], state: 'pending', value: 0, max: 1, time: 0, ...init })
    },
    /** 以「節點.接點名稱」接線，例如 wire('ckpt.MODEL', 'ks.model') */
    wire(from: string, to: string) {
      const [a, outName] = from.split('.')
      const [b, inName] = to.split('.')
      const src = nodes.find((n) => n.id === a)
      const dst = nodes.find((n) => n.id === b)
      const o = src?.outputs.findIndex((p) => p.name === outName) ?? -1
      const i = dst?.inputs.findIndex((p) => p.name === inName) ?? -1
      if (!src || !dst || o < 0 || i < 0) throw new Error(`無法接線：${from} → ${to}`)
      links.push({ from: a, out: o, to: b, in: i, type: src.outputs[o].type })
    },
  }
}

export const fileOf = (model: string) => `${model.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}.safetensors`
const excerpt = (text: string) => (text.length > 46 ? `${text.slice(0, 46)}…` : text || '—')

/** 把 LoRA 一個接一個串在 model／clip 後面，回傳最後的輸出位置 */
function chainLoras(g: ReturnType<typeof builder>, src: GraphSource, model: string, clip: string) {
  src.loras.forEach((lora, i) => {
    const id = `lora${i}`
    g.node(id, 'Load LoRA', 'loader', {
      inputs: [pin('model', 'MODEL'), pin('clip', 'CLIP')],
      outputs: [out('MODEL'), out('CLIP')],
      widgets: [
        ['lora_name', `${lora.name}.safetensors`],
        ['strength', lora.weight.toFixed(2)],
      ],
    })
    g.wire(model, `${id}.model`)
    g.wire(clip, `${id}.clip`)
    model = `${id}.MODEL`
    clip = `${id}.CLIP`
  })
  return { model, clip }
}

function samplerWidgets(src: GraphSource, steps: number, denoise = '1.00'): [string, string][] {
  const [sampler, scheduler = 'simple'] = src.sampler.split(' / ')
  return [
    ['seed', src.seed < 0 ? 'random' : String(src.seed)],
    ['steps', String(steps)],
    ['cfg', src.cfg.toFixed(1)],
    ['sampler', sampler],
    ['scheduler', scheduler],
    ['denoise', denoise],
  ]
}

function animaGraph(src: GraphSource): JobGraph {
  const g = builder()
  g.node('ckpt', 'Load Checkpoint', 'loader', {
    outputs: [out('MODEL'), out('CLIP'), out('VAE')],
    widgets: [['ckpt_name', fileOf(src.model)]],
    state: 'cached',
  })
  const { model, clip } = chainLoras(g, src, 'ckpt.MODEL', 'ckpt.CLIP')

  g.node('pos', 'CLIP Text Encode · Positive', 'conditioning', {
    inputs: [pin('clip', 'CLIP')],
    outputs: [out('CONDITIONING')],
    widgets: [['text', excerpt(src.prompt)]],
  })
  g.wire(clip, 'pos.clip')
  g.node('neg', 'CLIP Text Encode · Negative', 'conditioning', {
    inputs: [pin('clip', 'CLIP')],
    outputs: [out('CONDITIONING')],
    widgets: [['text', 'multiple views, text, watermark']],
  })
  g.wire(clip, 'neg.clip')

  const fromImage = src.mode !== 'text'
  if (fromImage) {
    g.node('image', 'Load Image', 'image', { outputs: [out('IMAGE')], widgets: [['image', 'reference_03.png']] })
    g.node('encode', 'VAE Encode', 'latent', {
      inputs: [pin('pixels', 'IMAGE'), pin('vae', 'VAE')],
      outputs: [out('LATENT')],
    })
    g.wire('image.IMAGE', 'encode.pixels')
    g.wire('ckpt.VAE', 'encode.vae')
  } else {
    g.node('latent', 'Empty Latent Image', 'latent', {
      outputs: [out('LATENT')],
      widgets: [
        ['width', String(src.width)],
        ['height', String(src.height)],
        ['batch_size', '1'],
      ],
    })
  }

  g.node('ks', 'KSampler', 'sampling', {
    inputs: [pin('model', 'MODEL'), pin('positive', 'CONDITIONING'), pin('negative', 'CONDITIONING'), pin('latent_image', 'LATENT')],
    outputs: [out('LATENT')],
    widgets: samplerWidgets(src, src.total, fromImage ? '0.65' : '1.00'),
    max: src.total,
    main: true,
    preview: 'image',
  })
  g.wire(model, 'ks.model')
  g.wire('pos.CONDITIONING', 'ks.positive')
  g.wire('neg.CONDITIONING', 'ks.negative')
  g.wire(fromImage ? 'encode.LATENT' : 'latent.LATENT', 'ks.latent_image')

  g.node('decode', 'VAE Decode', 'latent', { inputs: [pin('samples', 'LATENT'), pin('vae', 'VAE')], outputs: [out('IMAGE')] })
  g.wire('ks.LATENT', 'decode.samples')
  g.wire('ckpt.VAE', 'decode.vae')
  g.node('save', 'Save Image', 'image', { inputs: [pin('images', 'IMAGE')], widgets: [['filename_prefix', 'studio/output']] })
  g.wire('decode.IMAGE', 'save.images')
  return g
}

function kreaGraph(src: GraphSource): JobGraph {
  const g = builder()
  const half = Math.ceil(src.total / 2)
  g.node('unet', 'Load Diffusion Model', 'loader', { outputs: [out('MODEL')], widgets: [['unet_name', fileOf(src.model)]], state: 'cached' })
  g.node('clip', 'DualCLIPLoader', 'loader', {
    outputs: [out('CLIP')],
    widgets: [
      ['clip_name1', 't5xxl_fp16.safetensors'],
      ['clip_name2', 'clip_l.safetensors'],
    ],
    state: 'cached',
  })
  g.node('vae', 'Load VAE', 'loader', { outputs: [out('VAE')], widgets: [['vae_name', 'ae.safetensors']], state: 'cached' })
  const { model, clip } = chainLoras(g, src, 'unet.MODEL', 'clip.CLIP')

  g.node('pos', 'CLIP Text Encode', 'conditioning', {
    inputs: [pin('clip', 'CLIP')],
    outputs: [out('CONDITIONING')],
    widgets: [['text', excerpt(src.prompt)]],
  })
  g.wire(clip, 'pos.clip')
  g.node('zero', 'Conditioning Zero Out', 'conditioning', { inputs: [pin('conditioning', 'CONDITIONING')], outputs: [out('CONDITIONING')] })
  g.wire('pos.CONDITIONING', 'zero.conditioning')
  g.node('latent', 'Empty Latent Image', 'latent', {
    outputs: [out('LATENT')],
    widgets: [
      ['width', String(Math.round(src.width / 1.5))],
      ['height', String(Math.round(src.height / 1.5))],
      ['batch_size', '1'],
    ],
  })

  const samplerPins = [pin('model', 'MODEL'), pin('positive', 'CONDITIONING'), pin('negative', 'CONDITIONING'), pin('latent_image', 'LATENT')]
  g.node('ks1', 'KSampler · Stage 1', 'sampling', {
    inputs: samplerPins.map((p) => ({ ...p })),
    outputs: [out('LATENT')],
    widgets: samplerWidgets(src, half),
    max: half,
    main: true,
    preview: 'image',
  })
  g.wire(model, 'ks1.model')
  g.wire('pos.CONDITIONING', 'ks1.positive')
  g.wire('zero.CONDITIONING', 'ks1.negative')
  g.wire('latent.LATENT', 'ks1.latent_image')

  g.node('up', 'Upscale Latent', 'latent', {
    inputs: [pin('samples', 'LATENT')],
    outputs: [out('LATENT')],
    widgets: [
      ['method', 'bislerp'],
      ['scale_by', '1.50'],
    ],
  })
  g.wire('ks1.LATENT', 'up.samples')

  g.node('ks2', 'KSampler · Stage 2', 'sampling', {
    inputs: samplerPins.map((p) => ({ ...p })),
    outputs: [out('LATENT')],
    widgets: samplerWidgets(src, src.total - half, '0.55'),
    max: src.total - half,
    main: true,
    preview: 'image',
  })
  g.wire(model, 'ks2.model')
  g.wire('pos.CONDITIONING', 'ks2.positive')
  g.wire('zero.CONDITIONING', 'ks2.negative')
  g.wire('up.LATENT', 'ks2.latent_image')

  g.node('decode', 'VAE Decode', 'latent', { inputs: [pin('samples', 'LATENT'), pin('vae', 'VAE')], outputs: [out('IMAGE')] })
  g.wire('ks2.LATENT', 'decode.samples')
  g.wire('vae.VAE', 'decode.vae')
  g.node('save', 'Save Image', 'image', { inputs: [pin('images', 'IMAGE')], widgets: [['filename_prefix', 'studio/output']] })
  g.wire('decode.IMAGE', 'save.images')
  return g
}

function trainGraph(src: GraphSource): JobGraph {
  const g = builder()
  g.node('base', 'Load Checkpoint', 'loader', {
    outputs: [out('MODEL'), out('VAE')],
    widgets: [['ckpt_name', fileOf(src.model)]],
    state: 'cached',
  })
  g.node('data', 'Load Dataset', 'loader', {
    outputs: [out('DATASET')],
    widgets: [
      ['trigger', src.prompt || '—'],
      ['resolution', String(src.width)],
    ],
  })
  g.node('latents', 'Cache Latents', 'latent', {
    inputs: [pin('dataset', 'DATASET'), pin('vae', 'VAE')],
    outputs: [out('LATENT')],
    max: 8,
  })
  g.wire('data.DATASET', 'latents.dataset')
  g.wire('base.VAE', 'latents.vae')
  g.node('text', 'Cache Text Encoder', 'conditioning', { inputs: [pin('dataset', 'DATASET')], outputs: [out('CONDITIONING')] })
  g.wire('data.DATASET', 'text.dataset')
  g.node('trainer', 'LoRA Trainer', 'train', {
    inputs: [pin('model', 'MODEL'), pin('latents', 'LATENT'), pin('conditioning', 'CONDITIONING')],
    outputs: [out('LORA')],
    widgets: [
      ['rank / alpha', '4 / 4'],
      ['learning_rate', '0.0001'],
      ['optimizer', 'AdamW'],
      ['steps', String(src.total)],
    ],
    max: src.total,
    main: true,
    inc: 20,
    preview: 'loss',
  })
  g.wire('base.MODEL', 'trainer.model')
  g.wire('latents.LATENT', 'trainer.latents')
  g.wire('text.CONDITIONING', 'trainer.conditioning')
  g.node('save', 'Save LoRA', 'train', { inputs: [pin('lora', 'LORA')], widgets: [['output', `${src.prompt || 'lora'}.safetensors`]] })
  g.wire('trainer.LORA', 'save.lora')
  return g
}

function tagGraph(src: GraphSource): JobGraph {
  const g = builder()
  g.node('load', 'Load Images', 'image', { outputs: [out('IMAGE')], widgets: [['count', String(src.total)]] })
  g.node('tagger', 'WD14 Tagger', 'conditioning', {
    inputs: [pin('image', 'IMAGE')],
    outputs: [out('TAGS')],
    widgets: [
      ['model', 'wd-eva02-large-v3'],
      ['threshold', '0.35'],
    ],
    max: src.total,
    main: true,
  })
  g.wire('load.IMAGE', 'tagger.image')
  g.node('write', 'Write Captions', 'image', { inputs: [pin('tags', 'TAGS')], widgets: [['target', 'caption suggestion']] })
  g.wire('tagger.TAGS', 'write.tags')
  return g
}

export function buildGraph(template: GraphTemplate, src: GraphSource): JobGraph {
  const g = template === 'krea' ? kreaGraph(src) : template === 'train' ? trainGraph(src) : template === 'tag' ? tagGraph(src) : animaGraph(src)
  return { nodes: g.nodes, links: g.links }
}
