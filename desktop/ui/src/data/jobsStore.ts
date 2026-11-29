import { live } from './workstation'
import { jobAction } from './production'
import { computed, reactive } from 'vue'
import { buildGraph, type GraphTemplate, type JobLink, type JobNode } from './jobGraph'

export type { JobLink, JobNode }

/** 任務監控狀態，預覽入口使用本機模擬進度。 */

export type JobType = 'generate' | 'train' | 'tag'
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'stopped'

export interface JobLora {
  name: string
  weight: number
}

export interface Job {
  id: string
  type: JobType
  /** text、reference、img2img、fresh、continued… */
  mode: string
  character: string
  model: string
  workflow: string
  loras: JobLora[]
  status: JobStatus
  createdAt: number
  step: number
  total: number
  /** 已耗時（秒） */
  elapsed: number
  /** VRAM 峰值（MiB） */
  vramPeak: number
  seed: number
  cfg: number
  sampler: string
  width: number
  height: number
  prompt: string
  outputs: number
  /** 縮圖佔位色塊的色相 */
  hue: number
  /** 節點圖：執行中才有內容 */
  nodes: JobNode[]
  links: JobLink[]
  /** 目前執行到的節點名稱 */
  node?: string
  error?: string
  train?: { epoch: number; epochs: number; lr: number; loss: number[] }
}

const C = { harune: '晴音・見習魔導士', robot: '幾何機器人', yoru: '白夜・旅團斥候' }
const M = { anima: 'Anima Base v1.0', moss: 'MOSS Image Heal', krea: 'Krea 2 Turbo', wd14: 'WD14 Tagger' }
const W = {
  animaText: 'Anima 文生圖 v3',
  animaRef: 'Anima 參考圖 v2',
  kreaTwo: 'Krea 雙階段 v1',
  mossHeal: 'MOSS 修復 v1',
  train: 'LoRA 訓練 v1',
  tag: 'WD14 標註',
}
const L = {
  aniframe: { name: 'AniFrame v1.1', weight: 0.9 },
  harune: { name: 'harune_mage_v3', weight: 0.8 },
  robot: { name: 'geo_robot_v1', weight: 1 },
  master: { name: 'masterpieces-v51', weight: 0.7 },
  real: { name: 'Krea_2_in_real', weight: 0.6 },
  houtei: { name: 'houtei9_style', weight: 0.7 },
}

const MIN = 60_000
const now = Date.now()
let serial = 100

function job(init: Partial<Job> & Pick<Job, 'type' | 'character' | 'model' | 'workflow'>): Job {
  return {
    id: `job-${serial++}`,
    mode: 'text',
    loras: [],
    status: 'done',
    createdAt: now,
    step: 0,
    total: 30,
    elapsed: 0,
    vramPeak: 0,
    seed: 42,
    cfg: 4.5,
    sampler: 'er_sde / simple',
    width: 1024,
    height: 1024,
    prompt: '',
    outputs: 0,
    hue: 200,
    nodes: [],
    links: [],
    ...init,
  }
}

/** 依任務決定節點圖樣板，並把圖掛到任務上 */
function attachGraph(j: Job) {
  const template: GraphTemplate = j.type === 'train' ? 'train' : j.type === 'tag' ? 'tag' : j.workflow === W.kreaTwo ? 'krea' : 'anima'
  const graph = buildGraph(template, j)
  j.nodes = graph.nodes
  j.links = graph.links
}

const PROMPT_HARUNE =
  'one anime girl with a short black bob and a leaf-shaped hairpin, green eyes, beige cardigan, reading under a tree, dappled sunlight'
const PROMPT_ROBOT = 'a small geometric robot with a cube head and yellow round eyes, sitting on a bench at a train station, soft light'
const PROMPT_YORU = 'a scout in a dark navy cloak standing on a rooftop at night, silver hair, city lights below, wind'

function lossSeries(count: number) {
  return Array.from({ length: count }, (_, i) => 0.21 * Math.exp(-i / 22) + 0.06 + Math.sin(i * 1.7) * 0.008)
}

function initialState() {
  const running = job({
    type: 'generate',
    mode: 'reference',
    character: C.harune,
    model: M.anima,
    workflow: W.animaRef,
    loras: [L.aniframe, L.harune],
    status: 'running',
    createdAt: now - 1 * MIN,
    step: 11,
    total: 30,
    elapsed: 12.4,
    vramPeak: 9825,
    seed: 918273,
    prompt: PROMPT_HARUNE,
    hue: 330,
    node: 'KSampler',
  })
  // 開場就停在採樣中途：採樣器之前的節點都已完成
  attachGraph(running)
  for (const n of running.nodes) {
    if (n.main) {
      n.state = 'running'
      n.value = running.step
      break
    }
    if (n.state !== 'cached') {
      n.state = 'done'
      n.value = n.max
      n.time = 0.5
    }
  }

  const queue = [
    job({
      type: 'generate',
      character: C.yoru,
      model: M.krea,
      workflow: W.kreaTwo,
      loras: [L.master, L.real, L.houtei],
      status: 'queued',
      total: 16,
      cfg: 1,
      sampler: 'euler / simple',
      width: 1536,
      height: 1024,
      seed: -1,
      prompt: PROMPT_YORU,
      hue: 225,
    }),
    job({
      type: 'train',
      mode: 'fresh',
      character: C.harune,
      model: M.anima,
      workflow: W.train,
      status: 'queued',
      total: 1600,
      width: 512,
      height: 512,
      prompt: 'harune_mage',
      hue: 300,
      train: { epoch: 0, epochs: 8, lr: 0.0001, loss: [] },
    }),
    job({
      type: 'tag',
      mode: 'wd14',
      character: C.robot,
      model: M.wd14,
      workflow: W.tag,
      status: 'queued',
      total: 21,
      hue: 48,
    }),
  ]

  const done = (minutesAgo: number, init: Parameters<typeof job>[0]) =>
    job({ status: 'done', createdAt: now - minutesAgo * MIN, ...init, step: init.step ?? init.total ?? 30 })

  const history = [
    done(6, { type: 'generate', mode: 'reference', character: C.harune, model: M.anima, workflow: W.animaRef, loras: [L.aniframe, L.harune], elapsed: 31.6, vramPeak: 9664, seed: 918272, prompt: PROMPT_HARUNE, outputs: 1, hue: 335 }),
    done(14, { type: 'generate', character: C.harune, model: M.anima, workflow: W.animaText, loras: [L.aniframe], elapsed: 28.9, vramPeak: 9590, seed: 77120, prompt: PROMPT_HARUNE, outputs: 2, hue: 320 }),
    done(31, { type: 'generate', character: C.yoru, model: M.krea, workflow: W.kreaTwo, loras: [L.master, L.real], total: 16, elapsed: 44.2, vramPeak: 17320, cfg: 1, sampler: 'euler / simple', width: 1536, height: 1024, seed: 5521, prompt: PROMPT_YORU, outputs: 1, hue: 230 }),
    done(52, { type: 'generate', character: C.yoru, model: M.krea, workflow: W.kreaTwo, loras: [L.master, L.houtei], status: 'failed', total: 16, step: 3, elapsed: 9.1, vramPeak: 23980, cfg: 1, sampler: 'euler / simple', width: 2304, height: 1296, seed: 5522, prompt: PROMPT_YORU, hue: 215, error: 'CUDA out of memory. Tried to allocate 2.41 GiB (GPU 0; 23.99 GiB total capacity)' }),
    done(75, { type: 'tag', mode: 'wd14', character: C.harune, model: M.wd14, workflow: W.tag, total: 21, elapsed: 18.3, vramPeak: 3120, outputs: 21, hue: 44 }),
    done(118, { type: 'generate', mode: 'reference', character: C.robot, model: M.anima, workflow: W.animaRef, loras: [L.robot], total: 22, elapsed: 6.4, vramPeak: 9825, width: 512, height: 512, seed: 42, prompt: PROMPT_ROBOT, outputs: 1, hue: 55 }),
    done(131, { type: 'generate', character: C.robot, model: M.anima, workflow: W.animaText, loras: [L.robot, L.aniframe], status: 'cancelled', step: 0, elapsed: 0, vramPeak: 0, width: 512, height: 512, prompt: PROMPT_ROBOT, hue: 60 }),
    done(204, { type: 'train', mode: 'fresh', character: C.robot, model: M.anima, workflow: W.train, total: 1200, elapsed: 1486, vramPeak: 21870, width: 512, height: 512, prompt: 'geo_robot_ps', outputs: 6, hue: 70, train: { epoch: 6, epochs: 6, lr: 0.0001, loss: lossSeries(60) } }),
    done(262, { type: 'generate', mode: 'img2img', character: C.harune, model: M.moss, workflow: W.mossHeal, total: 16, elapsed: 12.7, vramPeak: 11240, cfg: 3, seed: 90211, prompt: PROMPT_HARUNE, outputs: 1, hue: 345 }),
    done(318, { type: 'train', mode: 'continued', character: C.harune, model: M.anima, workflow: W.train, status: 'stopped', total: 1600, step: 720, elapsed: 902, vramPeak: 21910, width: 512, height: 512, prompt: 'harune_mage', outputs: 3, hue: 310, train: { epoch: 3, epochs: 8, lr: 0.0001, loss: lossSeries(36) } }),
    done(1505, { type: 'generate', character: C.harune, model: M.anima, workflow: W.animaText, loras: [L.aniframe, L.harune], elapsed: 30.2, vramPeak: 9701, seed: 31337, prompt: PROMPT_HARUNE, outputs: 4, hue: 325 }),
    done(1533, { type: 'generate', mode: 'reference', character: C.yoru, model: M.anima, workflow: W.animaRef, loras: [L.aniframe], status: 'failed', step: 0, elapsed: 0.4, vramPeak: 2210, seed: 808, prompt: PROMPT_YORU, hue: 240, error: 'Reference image not found: yoru_ref_04.png' }),
    done(1570, { type: 'generate', character: C.robot, model: M.krea, workflow: W.kreaTwo, loras: [L.master, L.real, L.houtei], total: 16, elapsed: 41.8, vramPeak: 17110, cfg: 1, sampler: 'euler / simple', width: 1536, height: 1536, seed: 1200, prompt: PROMPT_ROBOT, outputs: 1, hue: 50 }),
    done(1642, { type: 'tag', mode: 'wd14', character: C.yoru, model: M.wd14, workflow: W.tag, total: 14, elapsed: 12.9, vramPeak: 3090, outputs: 14, hue: 40 }),
  ]

  return { running: running as Job | null, queue, history }
}

const SERIES = 44

export const HARDWARE = { vramTotal: 24564, ramTotal: 65536 }

const state = reactive({
  ...initialState(),
  /** 近期硬體使用率（百分比），由舊到新 */
  hw: {
    gpu: Array.from({ length: SERIES }, (_, i) => 92 + Math.sin(i / 3) * 5),
    vram: Array.from({ length: SERIES }, (_, i) => 40 + Math.sin(i / 7) * 1.2),
    ram: Array.from({ length: SERIES }, (_, i) => 29 + Math.sin(i / 9) * 0.6),
  },
})

function push(series: number[], value: number) {
  series.push(Math.min(100, Math.max(0, value)))
  if (series.length > SERIES) series.shift()
}

function startNext() {
  const next = state.queue.shift()
  if (!next) {
    state.running = null
    return
  }
  next.status = 'running'
  next.step = 0
  next.elapsed = 0
  attachGraph(next)
  next.node = undefined
  state.running = next
}

/** 讓目前節點前進一格；全部節點跑完時回傳 true */
function advance(run: Job): boolean {
  let current = run.nodes.find((n) => n.state === 'running')
  if (!current) {
    current = run.nodes.find((n) => n.state === 'pending')
    if (!current) return true
    current.state = 'running'
    run.node = current.title
    return false
  }
  // 主要節點偶爾慢一拍，看起來比較像真的
  current.time += TICK / 1000
  if (current.main && Math.random() < 0.2) return false
  current.value = Math.min(current.max, current.value + (current.inc ?? 1))
  if (current.main) {
    run.step = Math.min(
      run.total,
      run.nodes.filter((n) => n.main).reduce((sum, n) => sum + n.value, 0),
    )
    if (run.train) {
      run.train.epoch = Math.min(run.train.epochs, Math.floor((run.step / run.total) * run.train.epochs) + 1)
      const n = run.train.loss.length
      run.train.loss.push(0.21 * Math.exp(-n / 22) + 0.06 + Math.sin(n * 1.7) * 0.008)
    }
  }
  if (current.value < current.max) return false
  current.state = 'done'
  const next = run.nodes.find((n) => n.state === 'pending')
  if (!next) return true
  next.state = 'running'
  run.node = next.title
  return false
}

function finish(status: JobStatus) {
  const run = state.running
  if (!run) return
  run.status = status
  run.node = undefined
  run.nodes = []
  run.links = []
  if (status === 'done') {
    run.step = run.total
    run.outputs = run.type === 'tag' ? run.total : run.type === 'train' ? (run.train?.epochs ?? 1) : 1
  }
  state.history.unshift(run)
  startNext()
}

const TICK = 500

function tick() {
  const run = state.running
  const t = Date.now() / 1000

  // 硬體：有任務時接近滿載，閒置時回落
  const busy = !!run
  const heavy = run?.type === 'train' || run?.model === M.krea
  push(state.hw.gpu, busy ? 93 + Math.sin(t * 1.3) * 5 : 4 + Math.sin(t) * 2)
  push(state.hw.vram, busy ? (heavy ? 78 : run?.type === 'tag' ? 13 : 40) + Math.sin(t / 2) * 1.5 : 7 + Math.sin(t / 3) * 0.4)
  push(state.hw.ram, (busy ? 29.5 : 26) + Math.sin(t / 4) * 0.6)

  if (!run) return
  run.elapsed += TICK / 1000
  run.vramPeak = Math.max(run.vramPeak, Math.round((state.hw.vram[state.hw.vram.length - 1] / 100) * HARDWARE.vramTotal))

  if (advance(run)) finish('done')
}

let users = 0
let timer = 0

/** 訓練工作台送出的任務：排進佇列最後面 */
export function enqueueTraining(init: { mode: string; subject: string; name: string; steps: number; epochs: number; learningRate: number; resolution: number }) {
  state.queue.push(
    job({
      type: 'train',
      mode: init.mode,
      character: init.subject,
      model: M.anima,
      workflow: W.train,
      status: 'queued',
      total: init.steps,
      width: init.resolution,
      height: init.resolution,
      prompt: init.name,
      hue: Math.floor(Math.random() * 360),
      train: { epoch: 0, epochs: init.epochs || Math.max(1, Math.round(init.steps / 200)), lr: init.learningRate, loss: [] },
    }),
  )
}

export function useJobsStore() {
  /** 畫面掛載時開始模擬、卸載時停止 */
  function start() {
    if(live)return
    if (users++ === 0) timer = window.setInterval(tick, TICK)
  }
  function stop() {
    if(live)return
    if (--users === 0) window.clearInterval(timer)
  }

  const counts = computed(() => ({
    running: state.running ? 1 : 0,
    queued: state.queue.length,
    doneToday: state.history.filter((j) => j.status === 'done' && j.createdAt >= new Date().setHours(0, 0, 0, 0)).length,
    failed: state.history.filter((j) => j.status === 'failed').length,
  }))

  return {
    state,
    counts,
    start,
    stop,
    /** 安全停止目前任務 */
    stopRunning: () => live && state.running ? jobAction('cancel',state.running.id) : finish('stopped'),
    /** 取消等待中的任務 */
    cancelQueued(id: string) {
      if(live)return jobAction("cancel",id)
      const i = state.queue.findIndex((j) => j.id === id)
      if (i < 0) return
      const [cancelled] = state.queue.splice(i, 1)
      cancelled.status = 'cancelled'
      state.history.unshift(cancelled)
    },
    /** 以原參數重新排入佇列 */
    rerun(source: Job) {
      if(live)return jobAction("retry",source.id)
      const copy: Job = {
        ...source,
        id: `job-${serial++}`,
        status: 'queued',
        createdAt: Date.now(),
        step: 0,
        elapsed: 0,
        vramPeak: 0,
        outputs: 0,
        error: undefined,
        node: undefined,
        nodes: [],
        links: [],
        loras: source.loras.map((l) => ({ ...l })),
        train: source.train ? { ...source.train, epoch: 0, loss: [] } : undefined,
      }
      state.queue.push(copy)
      if (!state.running) startNext()
    },
  }
}
