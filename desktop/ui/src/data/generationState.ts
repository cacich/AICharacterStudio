import { generationModels } from '../shared/generationModels'
import { modesOf } from '../shared/generationCapabilities'
import { CHECKPOINT_BASE, checkpointDefaults } from '../shared/modelFamilies'
import { live } from './workstation'
import { computed, reactive } from 'vue'
import { usePersisted } from '../composables/usePersisted'
import { type BuilderKey, type ReasonKey, type ReferencePreset, type TaskKind } from '../i18n/sections/generate'
import { type GenerateDraft } from './handoff'
import { type CastOutfits, type Character } from './charactersStore'
import { useRefsStore } from './refsStore'

/* ---------- 模型 ---------- */
/** checkpoint：已下載的模型（shared_models/checkpoints），選了哪個檔案記在 settings.checkpoint.checkpoint */
export type ModelId = 'anima' | 'moss' | 'krea' | 'checkpoint'
export const backendModel = {anima:'anima', krea:'krea2-turbo', moss:'moss-heal', checkpoint:'checkpoint'} as const
/** 內建模型；已下載的模型另外依檔案列出 */
export const MODEL_IDS: ModelId[] = ['anima', 'moss', 'krea']
export type GenMode = 'text' | 'reference' | 'img2img' | 'inpaint'
export const SAMPLERS = ['er_sde', 'euler', 'euler_ancestral', 'dpmpp_2m']
export const SCHEDULERS = ['simple', 'beta', 'normal', 'karras']

export interface ModelDef {
  id: ModelId
  name: string
  /** 對應 LoRA 一覽的基底模型；null 表示這個模型不能掛 LoRA */
  loraBase: string | null
  modes: GenMode[]
  /** LoRA 另外有 CLIP 強度 */
  clip: boolean
  maxSize: number
  defaults: { steps: number; cfg: number; sampler: string; scheduler: string; width: number; height: number }
}

export const MODELS: Record<ModelId, ModelDef> = {
  anima: {
    id: 'anima',
    name: generationModels[backendModel.anima].label,
    loraBase: 'Anima',
    modes: modesOf(backendModel.anima) as GenMode[],
    clip: false,
    maxSize: generationModels[backendModel.anima].maxSize,
    defaults: { steps: generationModels[backendModel.anima].steps, cfg: generationModels[backendModel.anima].cfg, sampler: generationModels[backendModel.anima].sampler, scheduler: 'simple', width: 832, height: 1216 },
  },
  moss: {
    id: 'moss',
    name: generationModels[backendModel.moss].label,
    loraBase: null,
    modes: modesOf(backendModel.moss) as GenMode[],
    clip: false,
    maxSize: generationModels[backendModel.moss].maxSize,
    defaults: { steps: generationModels[backendModel.moss].steps, cfg: generationModels[backendModel.moss].cfg, sampler: generationModels[backendModel.moss].sampler, scheduler: 'simple', width: 1024, height: 1024 },
  },
  krea: {
    id: 'krea',
    name: generationModels[backendModel.krea].label,
    loraBase: 'Krea 2',
    modes: modesOf(backendModel.krea) as GenMode[],
    clip: true,
    maxSize: generationModels[backendModel.krea].maxSize,
    defaults: { steps: generationModels[backendModel.krea].steps, cfg: generationModels[backendModel.krea].cfg, sampler: generationModels[backendModel.krea].sampler, scheduler: 'simple', width: 1024, height: 1024 },
  },
  // 已下載的模型：這裡是家族不明時的通用值；實際的名稱、尺寸上限與預設值依選的檔案（modelDefOf）
  checkpoint: {
    id: 'checkpoint',
    name: generationModels[backendModel.checkpoint].label,
    loraBase: CHECKPOINT_BASE,
    modes: modesOf(backendModel.checkpoint) as GenMode[],
    clip: true,
    maxSize: checkpointDefaults(null, null).maxSize,
    defaults: (({ steps, cfg, sampler, scheduler, width, height }) => ({ steps, cfg, sampler, scheduler, width, height }))(checkpointDefaults(null, null)),
  },
}

/** Krea 的五組 LoRA 預設：名稱、模型強度、CLIP 強度 */
export const KREA_PRESET: [name: string, weight: number, clip: number][] = [
  ['masterpieces-v51', 0.7, 1],
  ['Krea_2_in_real', 0.6, 0],
  ['houtei9_style', 0.7, 0],
  ['Krea2Rella', 0.3, 0],
  ['refusal_reduction_v2', 1, 1],
]

/** 常用比例與對應的尺寸（約一百萬像素） */
export const RATIOS: { label: string; width: number; height: number }[] = [
  { label: '1:1', width: 1024, height: 1024 },
  { label: '2:3', width: 832, height: 1216 },
  { label: '3:2', width: 1216, height: 832 },
  { label: '3:4', width: 896, height: 1152 },
  { label: '4:3', width: 1152, height: 896 },
  { label: '9:16', width: 768, height: 1344 },
  { label: '16:9', width: 1344, height: 768 },
]

/* ---------- 配方 ---------- */
export type SlotKey = 'style' | 'pose' | 'character' | 'outfit' | 'source'
export type PickSource = 'refs' | 'assets' | 'outputs' | 'upload'

/** 放進插槽的一張圖（示意：只有色塊的色相與種子） */
export interface SlotImage {
  recordId?: string
  annotated?: boolean
  sourceArtworkId?: string
  artworkId?: string
  hue: number
  seed: number
  /** 寬 ÷ 高 */
  ratio: number
  label: string
  from: PickSource
  /** 影響程度；動作參考的這個值就是姿勢重繪幅度 */
  strength: number
  /** 這張圖內嵌提示詞裡的標籤，讓 AI 助手知道圖的內容（串接後由助手直接看圖） */
  tags: string[]
  /** 使用者貼上或拖進來的圖：瀏覽器端的預覽網址 */
  url?: string
}

export const SLOT_STRENGTH: Record<SlotKey, number> = { style: 0.6, pose: 0.78, character: 1, outfit: 1, source: 1 }

export interface RecipeLora {
  uid: number
  name: string
  on: boolean
  weight: number
  clip: number
  appliedDefault?: { strength: number; clipStrength: number }
  fromCharacter?: string
  extendWorkflow?: boolean
}

/** 每個模型各自記住的設定：切走再切回來還在 */
export interface ModelSettings {
  mode: GenMode
  /** Krea：啟用第二階段精修 */
  stage2: boolean
  refinement?: GenerateDraft['refinement']
  steps: number
  cfg: number
  sampler: string
  scheduler: string
  width: number
  height: number
  denoise: number
  guidance: number
  referenceStrength: number
  loras: RecipeLora[]
  omittedDefaults?: { character: string; name: string }[]
  omittedDefault?: { character: string; name: string }
  /** 只有已下載的模型（settings.checkpoint）用：選的檔案（shared_models/checkpoints 底下的相對路徑） */
  checkpoint?: string
  /** 選檔案時記下的名稱、家族與變體；檔案之後被移除時畫面仍能說明是哪個模型 */
  checkpointName?: string
  family?: string
  variant?: string | null
  /** CLIP 跳過層數：1 表示不跳過 */
  clipSkip?: number
}

export const BUILDER_KEYS: BuilderKey[] = ['quality', 'identity', 'appearance', 'outfit', 'expression', 'action', 'environment', 'camera', 'shot', 'lighting', 'style', 'negative']

export interface Variant {
  uid: number
  text: string
  count: number
}

/**
 * 用途：使用者想拿這次生成做什麼。生成方式與圖片的用法由它推導（applyIntent），做不到時退到純提示詞。
 * free 只用文字；character 指定角色；edit 修改既有的圖；reproduce 重現原圖；
 * on-image 以原圖為底修改；style 借風格；pose 借姿勢
 */
export type IntentId = 'free' | 'character' | 'edit' | 'reproduce' | 'on-image' | 'style' | 'pose'
/** 保真度：pixel 構圖由原圖的像素帶過去；skeleton 姿勢大致保留；approx 靠文字描述 */
export type Fidelity = 'pixel' | 'skeleton' | 'approx'

export interface Recipe {
  sourceRecipeId?: string
  editSourceWorkflowMissing?: boolean
  editWorkflowOverride?: boolean
  editSourceKey?: string
  /** 用途；沒有這個欄位的舊對話照常運作 */
  intent?: IntentId
  model: ModelId
  settings: Record<ModelId, ModelSettings>
  characterId: string | null
  /** 同場的其他角色（多人場景）；characterId 是主角，不重複列在這裡 */
  castIds?: string[]
  castOutfits?: CastOutfits
  /** 「名稱 版本」 */
  workflowId?: string
  workflow: string
  positive: string
  negative: string
  /** -1 為隨機 */
  seed: number
  batch: number
  images: Record<SlotKey, SlotImage | null>
  builder: Record<BuilderKey, string>
  variants: Variant[]
}

let uid = live?Date.now()*256:1
export const nextUid = () => uid++

export function defaultSettings(id: ModelId): ModelSettings {
  const settings: ModelSettings = { mode: 'text', stage2: false, ...MODELS[id].defaults, denoise: 0.65, guidance: 4.5, referenceStrength: 1, loras: [] }
  if (id === 'checkpoint') settings.clipSkip = checkpointDefaults(null, null).clipSkip
  return settings
}

/** 舊的對話與配方沒有已下載模型的設定：用到時補上，其餘欄位不動 */
export function ensureCheckpointSettings(r: Recipe) {
  r.settings.checkpoint ??= defaultSettings('checkpoint')
  return r.settings.checkpoint
}

export const blankBuilder = (): Record<BuilderKey, string> => ({
  quality: 'masterpiece, best quality',
  identity: '',
  appearance: '',
  outfit: '',
  expression: '',
  action: '',
  environment: '',
  camera: '',
  shot: '',
  lighting: '',
  style: '',
  negative: '',
})

/* ---------- AI 協作 ---------- */
export interface Assistant {
  model?: string
  effort?: string
  id: string
  name: string
  via: 'cli' | 'api'
  /** 指令（CLI）或端點（API） */
  target: string
  connected: boolean
}

/** 一版提示詞當時的參數，回復版本時一起還原 */
export interface VersionParams {
  model: ModelId
  /** 已下載的模型：選的檔案與名稱（版本之間換了模型檔時列在差異裡） */
  checkpoint?: string
  checkpointName?: string
  steps: number
  cfg: number
  sampler: string
  scheduler: string
  width: number
  height: number
  seed: number
  /** 啟用中的 LoRA 權重 */
  loras: Record<string, number>
  loraStack?: RecipeLora[]
}

export interface ParamChange {
  key: 'model' | 'size' | 'steps' | 'cfg' | 'sampler' | 'seed' | 'lora'
  /** LoRA 名稱 */
  name?: string
  from: string | number
  to: string | number
}

export interface LoraSuggestion {
  file: string
  strength: number
  clip: number
  reason: string
  previous?: { on: boolean; strength: number; clip: number }
}

interface WorkflowEvidence {
  sha256?: string
  inputs?: {node: string; image: unknown; toSamplers: string[]; toSavedOutput: boolean}[]
  error?: string
}

export interface PromptVersion {
  /** fixes：在方案卡上按過的一鍵修正，依套用順序；notes：套用助手回覆時工作站自己調整了什麼 */
  plan?: {recipe: Recipe; fixes?: FixId[]; notes?: PlanNote[]; baseSignature?: string; workflowId?: string; graph?: WorkflowEvidence; wardrobe?: SwapOutfit; review?: string; direction?: {preserved:string; changed:string; expanded:string}}
  loraReview?: { items: LoraSuggestion[]; status: 'pending' | 'accepted' | 'dismissed' }
  id: number
  /** 以哪一版為基礎；差異就是和它比 */
  base: number | null
  /** 助手的 id，或 'manual'（把手動配方的修改記成一版） */
  author: string
  positive: string[]
  negative: string[]
  /** 這個模型與模式會不會用到負向提示詞 */
  usesNegative: boolean
  /** 寫這一版時指定的角色；之後換了角色，下一版要把核心設定一起換掉 */
  characterId: string | null
  params: VersionParams
  changes: ParamChange[]
  note: string
  createdAt: number
}

export interface RoundImage {
  id: string
  jobId?: string
  jobStatus?: string
  failure?: string
  hue: number
  art: number
  seed: number
  ratio: number
  /** 0–1 */
  progress: number
  done: boolean
  verdict: 'like' | 'dislike' | null
  /** 已加入我的產出 */
  kept: boolean
}

export interface PendingRound {
  token: string
  character: string | null
  items: Record<string, any>[]
  round: Round
}

export interface Round {
  reviewRequest?: string
  reviewed?: boolean
  id: number
  /** 第幾輪 */
  no: number
  version: number | null
  source: 'ai' | 'manual'
  model: string
  width: number
  height: number
  images: RoundImage[]
  feedback: { open: boolean; reasons: ReasonKey[]; note: string; sent: boolean }
}

export const REASONS: ReasonKey[] = ['face', 'hands', 'composition', 'outfit', 'dark', 'style', 'expression']

export type ChatItem =
  | { id: number; kind: 'user'; text: string; chips: string[]; target: string; attach: SlotImage[] }
  | { id: number; kind: 'ai'; assistant: string; text: string; version: number | null }
  | { id: number; kind: 'round'; round: number }
  | { id: number; kind: 'note'; note: 'restored' | 'manualSaved' | 'assistant' | 'setup'; value: string | number }

export type Intent = 'retry' | 'keep' | 'batch'

/** 工作內容：開新對話時選的預設，決定設定視窗先問什麼 */
export const TASK_KINDS: TaskKind[] = ['character', 'style', 'pose', 'text', 'edit']

/** 一場對話的設定：開始前在設定視窗填，進行中也可以再改 */
export interface SessionSetup {
  workflowChosen?: boolean
  kind: TaskKind
  characterId: string | null
  /** 同場的其他角色；第一位（characterId）是主角 */
  castIds?: string[]
  castOutfits?: CastOutfits
  workflow: string
  style: SlotImage | null
  pose: SlotImage | null
  outfit?: SlotImage | null
  /** 「拿既有的圖修改」的來源圖 */
  source: SlotImage | null
  assistant: string
}

/**
 * 一場對話：自己的設定、訊息、提示詞版本、各輪結果與配方，各場互不影響。
 * 沒有進行中的對話時用的草稿（state.draft）也是同一個形狀，手動配方編輯的就是它的配方。
 */
export interface Session {
  pendingRound?: PendingRound
  brief?: string
  awaitingChoice?: boolean
  focusPlan?: number
  referenceArt?: string
  referencePreset?: ReferencePreset
  originalArtwork?: {id:string; file:string; positive:string; negative:string}
  id: string
  /** 空字串表示還沒有標題，畫面上顯示工作內容的名稱 */
  title: string
  kind: TaskKind
  /** 這一場在跟哪個助手說話 */
  assistant: string
  createdAt: number
  updatedAt: number
  recipe: Recipe
  items: ChatItem[]
  versions: PromptVersion[]
  /** 目前採用的版本 */
  current: number | null
  rounds: Round[]
  thinking: boolean
}

export interface AssistantRequest {
  assistant: Assistant
  character: Character | null
  /** 同場的其他角色 */
  cast: Character[]
  workflow: string
  model: ModelDef
  styleRef: SlotImage | null
  poseRef: SlotImage | null
  /** 圖生圖的來源圖 */
  sourceRef: SlotImage | null
  attach: SlotImage[]
  history: ChatItem[]
  previous: PromptVersion | null
  message: string
  feedback: { reasons: ReasonKey[]; note: string; round: Round } | null
  intent: Intent | null
  /** 批量的張數 */
  batch: number
}

export interface AssistantReply {
  text: string
  draft: { positive: string[]; negative: string[]; params: VersionParams; note: string } | null
  generate: number
}

/* ---------- 帶入 ---------- */
export interface CarriedPart {
  kind: 'params' | 'lora' | 'character' | 'workflow'
  label: string
  /** 模型不在三種之內時：原本的模型名稱，以及改用的模型 */
  remapped?: { from: string; to: string }
  /** 帶入時因為不能用在這個模型而關掉的 LoRA 數量 */
  lorasOff?: number
  /** 原圖的模型就是已安裝的 checkpoint：改用的那個模型名稱 */
  checkpoint?: string
}

export interface Template {
  id: number
  name: string
  fields: Record<BuilderKey, string>
}

/** 套用助手回覆時，工作站調整或略過的事，顯示在方案卡上 */
export interface PlanNote {
  code: 'workflow-switched' | 'mode-fallback' | 'loras-dropped' | 'reissued'
  value?: string | number
}

/** 可以一鍵套用的修正 */
export type FixId = 'to-text' | 'style-as-source' | 'clamp' | 'disable-loras' | 'disable-unusable-loras' | 'remove-input'

export type SwapOutfit = 'reference' | 'character' | 'gallery'

/**
 * 記在瀏覽器裡：上次用哪一種製作方式、新對話預設找哪個助手、兩個側欄的寬度與開合。
 * sideOpen 是 null 表示使用者還沒動過，由畫面寬度決定（窄的時候先收起來）。
 */
export const genPrefs = usePersisted('generate', {
  way: 'ai' as 'ai' | 'manual',
  assistant: live?'codex':'claude',
  /** null 表示使用者還沒動過，由畫面寬度決定（窄的時候先收起來） */
  listOpen: null as boolean | null,
  listWidth: 292,
  sideOpen: null as boolean | null,
  sideWidth: 348,
})

export const workflowLabels = () => useRefsStore().state.library.map((w) => `${w.name} ${w.version}`)

export function initialRecipe(): Recipe {
  const labels = live?[]:workflowLabels()
  return {
    model: 'anima',
    settings: { anima: defaultSettings('anima'), moss: defaultSettings('moss'), krea: defaultSettings('krea'), checkpoint: defaultSettings('checkpoint') },
    characterId: null,
    workflow: labels.find((l) => l.includes('v3')) ?? labels[0] ?? '',
    positive: '',
    negative: '',
    seed: -1,
    batch: 1,
    images: { style: null, pose: null, character: null, outfit: null, source: null },
    builder: blankBuilder(),
    variants: [],
  }
}

/** 草稿的 id：沒有進行中的對話時，帶入的內容與手動配方都放在草稿裡 */
export const DRAFT_ID = 'draft'

export function blankSession(id: string, kind: TaskKind, assistant: string, at = Date.now()): Session {
  return { id, title: '', kind, assistant, createdAt: at, updatedAt: at, recipe: initialRecipe(), items: [], versions: [], current: null, rounds: [], thinking: false }
}

export const state = reactive({
  /** 對話紀錄，最近更新的排前面 */
  sessions: [] as Session[],
  /** 進行中的對話；null 表示停在「新對話」畫面 */
  activeId: null as string | null,
  draft: blankSession(DRAFT_ID, 'text', genPrefs.assistant),
  assistants: [
    { id: 'claude', name: 'Claude', via: 'cli', target: 'claude', connected: true },
    { id: 'codex', name: 'Codex', via: 'cli', target: 'codex', connected: true },
    { id: 'gemini', name: 'Gemini', via: 'cli', target: 'agy', connected: false },
  ] as Assistant[],
  /** target：帶進了哪一場對話（或草稿），只有在那一場才顯示提示與復原 */
  carried: null as { parts: CarriedPart[]; before: string; target: string } | null,
  templates: [
    { id: 1, name: '立繪・全身', fields: { ...blankBuilder(), action: 'standing', environment: 'simple background', camera: 'straight-on', shot: 'full body', lighting: 'soft lighting', style: 'game cg' } },
    { id: 2, name: '半身特寫・柔光', fields: { ...blankBuilder(), expression: 'gentle smile', camera: 'looking at viewer', shot: 'upper body', lighting: 'soft window light, rim light', environment: 'indoors, blurry background' } },
    { id: 3, name: '夜景街拍', fields: { ...blankBuilder(), action: 'walking, looking back', environment: 'night street, neon signs, wet ground', camera: 'from side', shot: 'cowboy shot', lighting: 'neon lights, cinematic lighting', negative: 'daylight, overexposed' } },
  ] as Template[],
})

/** 目前在編輯的那一份：進行中的對話，沒有就是草稿。兩種製作方式都對它操作。 */
export const ws = computed<Session>(() => state.sessions.find((session) => session.id === state.activeId) ?? state.draft)

let itemId = live ? Date.now() * 256 : 1
export const nextItemId = () => itemId++

export const versionOf = (w: Session, id: number | null) => w.versions.find((v) => v.id === id) ?? null

export const submitting = reactive(new Set<string>())
