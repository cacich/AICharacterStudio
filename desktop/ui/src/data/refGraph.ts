/**
 * 參考作品的流程圖：依「技法」把節點組起來。
 * 這裡是示意；串接後由圖片內嵌的工作流 JSON（節點與 links）直接轉成同樣的結構。
 */
import { builder, fileOf, out, pin, type JobGraph, type JobNode } from './jobGraph'

/** 從節點判斷出來的做法 */
export type Technique = 'txt2img' | 'img2img' | 'inpaint' | 'controlnet' | 'hires' | 'detailer' | 'upscale'

export const TECHNIQUES: Technique[] = ['txt2img', 'img2img', 'inpaint', 'controlnet', 'hires', 'detailer', 'upscale']

export interface RefGraphSource {
  /** 模型載入方式：單一 Checkpoint，或 UNet＋雙 CLIP＋VAE 分開載入 */
  base: 'ckpt' | 'unet'
  /** 工作流裡有沒有 LoRA 節點 */
  lora: boolean
  techniques: Technique[]
  model: string
  loras: { name: string; weight: number | null; clip: number | null }[]
  steps: number
  cfg: number
  seed: number
  sampler: string
  scheduler: string
  denoise: number
  /** 第一段採樣的 Latent 尺寸 */
  width: number
  height: number
  positive: string
  negative: string
}

const excerpt = (text: string) => (text.length > 46 ? `${text.slice(0, 46)}…` : text || '—')

export function buildRefGraph(src: RefGraphSource): JobGraph {
  const g = builder()
  const has = (t: Technique) => src.techniques.includes(t)
  // 已經做完的圖：所有節點都是完成狀態
  const node = (id: string, title: string, kind: JobNode['kind'], init: Partial<JobNode> = {}) =>
    g.node(id, title, kind, { state: 'done', ...init })

  let model: string
  let clip: string
  let vae: string

  if (src.base === 'ckpt') {
    node('ckpt', 'Load Checkpoint', 'loader', {
      outputs: [out('MODEL'), out('CLIP'), out('VAE')],
      widgets: [['ckpt_name', fileOf(src.model)]],
    })
    model = 'ckpt.MODEL'
    clip = 'ckpt.CLIP'
    vae = 'ckpt.VAE'
  } else {
    node('unet', 'Load Diffusion Model', 'loader', { outputs: [out('MODEL')], widgets: [['unet_name', fileOf(src.model)]] })
    node('dclip', 'DualCLIPLoader', 'loader', {
      outputs: [out('CLIP')],
      widgets: [
        ['clip_name1', 't5xxl_fp16.safetensors'],
        ['clip_name2', 'clip_l.safetensors'],
      ],
    })
    node('vae', 'Load VAE', 'loader', { outputs: [out('VAE')], widgets: [['vae_name', 'ae.safetensors']] })
    model = 'unet.MODEL'
    clip = 'dclip.CLIP'
    vae = 'vae.VAE'
  }

  if (src.lora) {
    node('lora', 'Power Lora Loader', 'loader', {
      inputs: [pin('model', 'MODEL'), pin('clip', 'CLIP')],
      outputs: [out('MODEL'), out('CLIP')],
      widgets: src.loras.map((l) => [l.name, `${l.weight?.toFixed(2) ?? '—'} / ${l.clip?.toFixed(2) ?? '—'}`]),
    })
    g.wire(model, 'lora.model')
    g.wire(clip, 'lora.clip')
    model = 'lora.MODEL'
    clip = 'lora.CLIP'
  }

  node('pos', 'CLIP Text Encode · Positive', 'conditioning', {
    inputs: [pin('clip', 'CLIP')],
    outputs: [out('CONDITIONING')],
    widgets: [['text', excerpt(src.positive)]],
  })
  g.wire(clip, 'pos.clip')
  node('neg', 'CLIP Text Encode · Negative', 'conditioning', {
    inputs: [pin('clip', 'CLIP')],
    outputs: [out('CONDITIONING')],
    widgets: [['text', excerpt(src.negative)]],
  })
  g.wire(clip, 'neg.clip')

  let positive = 'pos.CONDITIONING'
  let negative = 'neg.CONDITIONING'

  if (has('controlnet')) {
    node('cimg', 'Load Image', 'image', { outputs: [out('IMAGE')], widgets: [['image', 'pose_reference.png']] })
    node('pre', 'DWPose Estimator', 'image', {
      inputs: [pin('image', 'IMAGE')],
      outputs: [out('IMAGE')],
      widgets: [['resolution', '1024']],
    })
    g.wire('cimg.IMAGE', 'pre.image')
    node('cnet', 'Load ControlNet Model', 'loader', {
      outputs: [out('CONTROL_NET')],
      widgets: [['control_net_name', 'openpose_xl.safetensors']],
    })
    node('apply', 'Apply ControlNet', 'conditioning', {
      inputs: [pin('positive', 'CONDITIONING'), pin('negative', 'CONDITIONING'), pin('control_net', 'CONTROL_NET'), pin('image', 'IMAGE')],
      outputs: [pin('positive', 'CONDITIONING'), pin('negative', 'CONDITIONING')],
      widgets: [
        ['strength', '0.80'],
        ['end_percent', '0.70'],
      ],
    })
    g.wire(positive, 'apply.positive')
    g.wire(negative, 'apply.negative')
    g.wire('cnet.CONTROL_NET', 'apply.control_net')
    g.wire('pre.IMAGE', 'apply.image')
    positive = 'apply.positive'
    negative = 'apply.negative'
  }

  let latent: string
  if (has('inpaint')) {
    node('src', 'Load Image', 'image', { outputs: [out('IMAGE'), out('MASK')], widgets: [['image', 'source_masked.png']] })
    node('encode', 'VAE Encode (for Inpainting)', 'latent', {
      inputs: [pin('pixels', 'IMAGE'), pin('vae', 'VAE'), pin('mask', 'MASK')],
      outputs: [out('LATENT')],
      widgets: [['grow_mask_by', '6']],
    })
    g.wire('src.IMAGE', 'encode.pixels')
    g.wire(vae, 'encode.vae')
    g.wire('src.MASK', 'encode.mask')
    latent = 'encode.LATENT'
  } else if (has('img2img')) {
    node('src', 'Load Image', 'image', { outputs: [out('IMAGE')], widgets: [['image', 'source.png']] })
    node('encode', 'VAE Encode', 'latent', { inputs: [pin('pixels', 'IMAGE'), pin('vae', 'VAE')], outputs: [out('LATENT')] })
    g.wire('src.IMAGE', 'encode.pixels')
    g.wire(vae, 'encode.vae')
    latent = 'encode.LATENT'
  } else {
    node('empty', 'Empty Latent Image', 'latent', {
      outputs: [out('LATENT')],
      widgets: [
        ['width', String(src.width)],
        ['height', String(src.height)],
        ['batch_size', '1'],
      ],
    })
    latent = 'empty.LATENT'
  }

  const samplerPins = () => [
    pin('model', 'MODEL'),
    pin('positive', 'CONDITIONING'),
    pin('negative', 'CONDITIONING'),
    pin('latent_image', 'LATENT'),
  ]
  const samplerWidgets = (steps: number, denoise: number): [string, string][] => [
    ['seed', String(src.seed)],
    ['steps', String(steps)],
    ['cfg', src.cfg.toFixed(1)],
    ['sampler', src.sampler],
    ['scheduler', src.scheduler],
    ['denoise', denoise.toFixed(2)],
  ]
  const sampler = (id: string, title: string, steps: number, denoise: number, from: string) => {
    node(id, title, 'sampling', { inputs: samplerPins(), outputs: [out('LATENT')], widgets: samplerWidgets(steps, denoise) })
    g.wire(model, `${id}.model`)
    g.wire(positive, `${id}.positive`)
    g.wire(negative, `${id}.negative`)
    g.wire(from, `${id}.latent_image`)
    return `${id}.LATENT`
  }

  latent = sampler('ks', has('hires') ? 'KSampler · Base' : 'KSampler', src.steps, src.denoise, latent)

  if (has('hires')) {
    node('up', 'Upscale Latent', 'latent', {
      inputs: [pin('samples', 'LATENT')],
      outputs: [out('LATENT')],
      widgets: [
        ['method', 'bislerp'],
        ['scale_by', '1.50'],
      ],
    })
    g.wire(latent, 'up.samples')
    latent = sampler('ks2', 'KSampler · Hires', Math.round(src.steps * 0.6), 0.5, 'up.LATENT')
  }

  node('decode', 'VAE Decode', 'latent', { inputs: [pin('samples', 'LATENT'), pin('vae', 'VAE')], outputs: [out('IMAGE')] })
  g.wire(latent, 'decode.samples')
  g.wire(vae, 'decode.vae')
  let image = 'decode.IMAGE'

  if (has('detailer')) {
    node('detail', 'FaceDetailer', 'sampling', {
      inputs: [
        pin('image', 'IMAGE'),
        pin('model', 'MODEL'),
        pin('clip', 'CLIP'),
        pin('vae', 'VAE'),
        pin('positive', 'CONDITIONING'),
        pin('negative', 'CONDITIONING'),
      ],
      outputs: [out('IMAGE')],
      widgets: [
        ['bbox_detector', 'face_yolov8m.pt'],
        ['steps', '20'],
        ['denoise', '0.40'],
      ],
    })
    g.wire(image, 'detail.image')
    g.wire(model, 'detail.model')
    g.wire(clip, 'detail.clip')
    g.wire(vae, 'detail.vae')
    g.wire(positive, 'detail.positive')
    g.wire(negative, 'detail.negative')
    image = 'detail.IMAGE'
  }

  if (has('upscale')) {
    node('upmodel', 'Load Upscale Model', 'loader', {
      outputs: [out('UPSCALE_MODEL')],
      widgets: [['model_name', '4x-AnimeSharp.pth']],
    })
    node('upscale', 'Upscale Image (using Model)', 'image', {
      inputs: [pin('upscale_model', 'UPSCALE_MODEL'), pin('image', 'IMAGE')],
      outputs: [out('IMAGE')],
    })
    g.wire('upmodel.UPSCALE_MODEL', 'upscale.upscale_model')
    g.wire(image, 'upscale.image')
    image = 'upscale.IMAGE'
  }

  node('save', 'Save Image', 'image', { inputs: [pin('images', 'IMAGE')], widgets: [['filename_prefix', 'ComfyUI']] })
  g.wire(image, 'save.images')

  return { nodes: g.nodes, links: g.links }
}
