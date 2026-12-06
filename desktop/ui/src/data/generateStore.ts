import { loraPath, loraStem, loraKey, plainLoraName } from './loraNames'
import { generationModels } from '../shared/generationModels'
import { blocking, capabilities, checkItem, inputParam, inputSlots, modesOf, type InputSlot, type Issue } from '../shared/generationCapabilities'
import { issueText } from '../i18n/sections/generationIssues'
import { splitTags, joinTags } from './tags'
import {generationCommand} from './chatGeneration'
import {animaLoraRegistered, availableLoras, checkpointFiles, findCheckpoint, flowModes, flushStudioChanges, loraFileOf, type CheckpointFile} from './catalog'
import { CHECKPOINT_BASE, checkpointDefaults, compatible, familyLabel, familyOfBase, isKnown, variantLabel } from '../shared/modelFamilies'
import { externalUrl, imageUrl, thumb } from './production'
import type { GallerySelection } from '../shared/components/ReferenceGallery.vue'
import { live, StudioRequestError } from './workstation'
import { desk, row, owner, photo, fail } from './production'
// 正式工作室透過後端保存對話與排程，預覽入口以本機示例呈現同一套操作。

import { computed, nextTick, reactive, watchEffect } from 'vue'
import { usePersisted } from '../composables/usePersisted'
import { text, type BuilderKey, type ReasonKey, type ReferencePreset, type TaskKind } from '../i18n/sections/generate'
import { text as extraText } from '../i18n/sections/generateExtra'
import { handoff, type GenerateDraft } from './handoff'
import { castOutfit, characterLoraStack, characterPrompt, useCharactersStore, type CastOutfits, type Character } from './charactersStore'
import { useLorasStore } from './lorasStore'
import { useRefsStore } from './refsStore'
import { artworkDraft, artworkImage, endReference, outputDraft } from './referenceRemix'

/* ---------- 模型 ---------- */
/** checkpoint：已下載的模型（shared_models/checkpoints），選了哪個檔案記在 settings.checkpoint.checkpoint */
export type ModelId = 'anima' | 'moss' | 'krea' | 'checkpoint'
const backendModel = {anima:'anima', krea:'krea2-turbo', moss:'moss-heal', checkpoint:'checkpoint'} as const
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

/** 這份配方選的已下載模型；不是 checkpoint 或檔案已不在清單時回傳 undefined */
export function checkpointOf(r: Pick<Recipe, 'model' | 'settings'>): CheckpointFile | undefined {
  return r.model === 'checkpoint' ? findCheckpoint(r.settings.checkpoint?.checkpoint) : undefined
}

/** 這份配方的模型實際的家族（判斷不出來或內建的 MOSS 以外都可能是 unknown） */
export function modelFamilyOf(r: Pick<Recipe, 'model' | 'settings'>): string | null {
  if (r.model !== 'checkpoint') return null
  return checkpointOf(r)?.family ?? r.settings.checkpoint?.family ?? null
}

/** 已下載模型的顯示名稱：檔案名稱加家族（變體） */
export const checkpointName = (c: Pick<CheckpointFile, 'name' | 'family' | 'variant'>) => (isKnown(c.family) ? `${c.name} · ${variantLabel(c.family, c.variant)}` : c.name)

/**
 * 配方的模型定義：內建模型就是 MODELS；已下載的模型依選的檔案換上名稱、家族的尺寸上限與預設值。
 * 檔案已不在清單時沿用配方記下的名稱與家族，交給排程判斷。
 */
export function modelDefOf(r: Pick<Recipe, 'model' | 'settings'>): ModelDef {
  if (r.model !== 'checkpoint') return MODELS[r.model]
  const s = r.settings.checkpoint
  const found = checkpointOf(r)
  const family = found?.family ?? s?.family ?? null
  const variant = found?.variant ?? s?.variant ?? null
  const defaults = checkpointDefaults(family, variant)
  const name = found ? checkpointName(found) : s?.checkpointName ?? s?.checkpoint?.split('/').pop() ?? MODELS.checkpoint.name
  return { ...MODELS.checkpoint, name, maxSize: defaults.maxSize, defaults: { steps: defaults.steps, cfg: defaults.cfg, sampler: defaults.sampler, scheduler: defaults.scheduler, width: defaults.width, height: defaults.height } }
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

export function gallerySlot(kind: 'pose' | 'outfit', item: GallerySelection): SlotImage {
  const url = imageUrl(item.id)
  return { hue: 0, seed: thumb(url), ratio: item.width / item.height, label: item.name,
    from: 'assets', url, strength: SLOT_STRENGTH[kind], tags: splitTags(item.keywords) }
}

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
  /** Krea 2：CFG 1 時負向提示詞由 NAG 套用，這是推離負向的強度（NAG 的 phi）；沒有時用 NAG_STRENGTH */
  negativeStrength?: number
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
const nextUid = () => uid++

function defaultSettings(id: ModelId): ModelSettings {
  const settings: ModelSettings = { mode: 'text', stage2: false, ...MODELS[id].defaults, denoise: 0.65, guidance: 4.5, referenceStrength: 1, loras: [] }
  if (id === 'checkpoint') settings.clipSkip = checkpointDefaults(null, null).clipSkip
  return settings
}

/** 舊的對話與配方沒有已下載模型的設定：用到時補上，其餘欄位不動 */
function ensureCheckpointSettings(r: Recipe) {
  r.settings.checkpoint ??= defaultSettings('checkpoint')
  return r.settings.checkpoint
}

/**
 * 選用一個已下載的模型。換到不同家族或變體時，採樣設定、尺寸與 CLIP 跳過層數換成它的建議值；
 * 同一個家族與變體之間切換時保留使用者調過的值。LoRA 組合保留，不相容的由問題清單提醒並可一鍵停用。
 */
function selectCheckpoint(file: CheckpointFile, recipe: Recipe = ws.value.recipe) {
  const s = ensureCheckpointSettings(recipe)
  const same = s.checkpoint && s.family === file.family && (s.variant ?? null) === (file.variant ?? null)
  if (!same) {
    const d = checkpointDefaults(file.family, file.variant)
    Object.assign(s, { steps: d.steps, cfg: d.cfg, sampler: d.sampler, scheduler: d.scheduler, width: d.width, height: d.height, clipSkip: d.clipSkip })
  }
  Object.assign(s, { checkpoint: file.id, checkpointName: file.name, family: file.family, variant: file.variant })
  if (!MODELS.checkpoint.modes.includes(s.mode)) s.mode = 'text'
  setModel('checkpoint', recipe)
}

const blankBuilder = (): Record<BuilderKey, string> => ({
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

interface LoraSuggestion {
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

interface PendingRound {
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

/* ---------- 狀態 ---------- */
const characters = useCharactersStore()

function generationCharacter(id: string | null, choices?: CastOutfits) {
  const character = id ? characters.find(id) : null
  if (!character) return null
  const { outfitPresets, ...profile } = character
  const outfit = castOutfit(character, choices)
  return outfit ? { ...profile, corePrompt: characterPrompt(character, choices), appearance: { ...profile.appearance, outfit: outfit.prompt } } : profile
}

/** 只替換先前帶入的角色／造型文字；場景與其他角色的提示詞繼續沿用。 */
function changeOutfitText(text: string, core: string, before: string, after: string, leaving: boolean) {
  const block = (outfit: string) => [core, outfit].filter(Boolean).join('\n')
  // Match complete prompt fields so a short trigger such as "red" cannot modify "redhead".
  const indexOfField = (phrase: string) => {
    let at = text.indexOf(phrase)
    while (at >= 0) {
      if (/(?:^|[,，\n])[^\S\n]*$/.test(text.slice(0, at)) && /^\s*(?:$|[,，\n])/.test(text.slice(at + phrase.length))) return at
      at = text.indexOf(phrase, at + 1)
    }
    return -1
  }
  const replace = (at: number, old: string, value: string) =>
    (text.slice(0, at) + value + text.slice(at + old.length)).trim()
  if (before) {
    const oldBlock = block(before)
    const at = indexOfField(oldBlock)
    if (at >= 0) return replace(at, oldBlock, leaving ? '' : block(after))
    const outfitAt = indexOfField(before)
    if (outfitAt >= 0) return replace(outfitAt, before, after)
  }
  if (!after || indexOfField(block(after)) >= 0) return text
  const coreAt = core ? indexOfField(core) : -1
  if (coreAt >= 0) return replace(coreAt, core, block(after))
  return [text, block(after)].filter(Boolean).join('\n')
}

export function setRecipeCast(recipe: Recipe, ids: string[], choices = recipe.castOutfits) {
  const previous = castOf(recipe)
  const cast = [...new Set(ids)]
  const snapshots: CastOutfits = {}
  for (const id of new Set([...previous, ...cast])) {
    const character = characters.find(id)
    if (!character) continue
    const before = previous.includes(id) ? castOutfit(character, recipe.castOutfits) : null
    const leaving = !cast.includes(id)
    const after = leaving ? null : castOutfit(character, choices)
    if (!leaving && (after || character.outfitPresets?.options.length || choices?.[id] === null)) {
      snapshots[id] = after ? { ...after } : null
    }
    const oldText = before?.prompt.trim() ?? ''
    const newText = after?.prompt.trim() ?? ''
    if (oldText === newText) continue
    const update = (text: string) => changeOutfitText(text, character.corePrompt, oldText, newText, leaving)
    recipe.positive = update(recipe.positive)
    recipe.builder.identity = update(recipe.builder.identity)
  }
  recipe.characterId = cast[0] ?? null
  if (cast.length > 1) recipe.castIds = cast.slice(1)
  else delete recipe.castIds
  if (Object.keys(snapshots).length) recipe.castOutfits = snapshots
  else delete recipe.castOutfits
}
const refs = useRefsStore()
const loras = useLorasStore()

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

const workflowLabels = () => refs.state.library.map((w) => `${w.name} ${w.version}`)

/** 已存工作流使用版本資料。內建配方與參考圖的結構名稱沿用所在配方的模型。 */
export function modelOfWorkflow(label: string, recipe?: Recipe): { model: ModelId; mode: GenMode; stage2: boolean; checkpoint?: string } {
  if(live&&flowModes[label])return flowModes[label]
  if (recipe && (!label || label === recipe.workflow)) {
    const { model, settings } = recipe
    return { model, mode: settings[model].mode, stage2: model === 'krea' && settings.krea.stage2, ...(model === 'checkpoint' ? { checkpoint: settings.checkpoint.checkpoint } : {}) }
  }
  const model: ModelId = /krea/i.test(label) ? 'krea' : /moss/i.test(label) ? 'moss' : 'anima'
  return { model, mode: model === 'anima' && /參考|参考|reference/i.test(label) ? 'reference' : 'text', stage2: /雙階段|双阶段|two.?stage/i.test(label) }
}

/** 工作流選單旁標的模型名稱：認成已下載模型的工作流標那個檔案的名稱 */
export function workflowModelName(label: string, recipe?: Recipe) {
  const target = modelOfWorkflow(label, recipe)
  return target.model === 'checkpoint' ? findCheckpoint(target.checkpoint)?.name ?? MODELS.checkpoint.name : MODELS[target.model].name
}

function modelOfName(name: string): ModelId {
  return /krea/i.test(name) ? 'krea' : /moss/i.test(name) ? 'moss' : 'anima'
}

function initialRecipe(): Recipe {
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

/** 示意資料用的時鐘：預先放進去的對話要有過去的時間 */
let clock = () => Date.now()

function blankSession(id: string, kind: TaskKind, assistant: string): Session {
  const at = clock()
  return { id, title: '', kind, assistant, createdAt: at, updatedAt: at, recipe: initialRecipe(), items: [], versions: [], current: null, rounds: [], thinking: false }
}

const state = reactive({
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
const ws = computed<Session>(() => state.sessions.find((session) => session.id === state.activeId) ?? state.draft)

let itemId = live?Date.now()*256:1

/* ---------- 標籤 ---------- */
export { splitTags, joinTags } from './tags'

function unique(tags: string[]) {
  const seen = new Set<string>()
  return tags.filter((tag) => {
    const key = tag.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** 兩版之間的差異：新增了哪些、移除了哪些 */
export function diffTags(base: string[], next: string[]) {
  const before = new Set(base.map((tag) => tag.toLowerCase()))
  const after = new Set(next.map((tag) => tag.toLowerCase()))
  return {
    added: new Set(next.filter((tag) => !before.has(tag.toLowerCase())).map((tag) => tag.toLowerCase())),
    removed: base.filter((tag) => !after.has(tag.toLowerCase())),
  }
}

/* ---------- 示意的 AI：關鍵字 → 英文標籤 ---------- */
type Group = 'scene' | 'time' | 'weather' | 'action' | 'expression' | 'outfit' | 'shot' | 'camera' | 'light'

/** 使用者的描述裡出現 keys 的任何一個，就加上 tags。涵蓋繁中、簡中、英文、日文的常見說法。 */
const LEXICON: { group: Group; keys: string[]; tags: string[] }[] = live ? [] : [
  // 場景
  { group: 'scene', keys: ['夜市', '夜店', 'night market', '屋台', '縁日'], tags: ['night market', 'lanterns', 'food stalls'] },
  { group: 'scene', keys: ['咖啡', 'cafe', 'カフェ', '喫茶'], tags: ['cafe', 'indoors'] },
  { group: 'scene', keys: ['教室', 'classroom'], tags: ['classroom', 'school desk', 'indoors'] },
  { group: 'scene', keys: ['海邊', '海边', '沙灘', '沙滩', 'beach', '海辺', '浜辺'], tags: ['beach', 'ocean', 'horizon'] },
  { group: 'scene', keys: ['屋頂', '屋顶', '天台', 'rooftop', '屋上'], tags: ['rooftop', 'cityscape'] },
  { group: 'scene', keys: ['月台', '站台', '車站', '车站', 'platform', 'station', 'ホーム', '駅'], tags: ['train station', 'platform'] },
  { group: 'scene', keys: ['森林', '樹林', '树林', 'forest', '森の'], tags: ['forest', 'trees', 'dappled sunlight'] },
  { group: 'scene', keys: ['街', 'street', '通り'], tags: ['street', 'city'] },
  { group: 'scene', keys: ['房間', '房间', '臥室', '卧室', 'bedroom', '部屋'], tags: ['bedroom', 'indoors'] },
  { group: 'scene', keys: ['圖書館', '图书馆', 'library', '図書館'], tags: ['library', 'bookshelf'] },
  { group: 'scene', keys: ['神社', 'shrine', '鳥居'], tags: ['shrine', 'torii'] },
  { group: 'scene', keys: ['花田', '花海', 'flower field', '花畑'], tags: ['flower field', 'petals'] },
  { group: 'scene', keys: ['公園', '公园', 'park'], tags: ['park', 'bench'] },
  { group: 'scene', keys: ['廚房', '厨房', 'kitchen', 'キッチン', '台所'], tags: ['kitchen', 'indoors'] },
  { group: 'scene', keys: ['星空', 'stargaz', 'starry', '星を'], tags: ['starry sky', 'night sky'] },
  // 時間
  { group: 'time', keys: ['夜', '晚上', 'night'], tags: ['night'] },
  { group: 'time', keys: ['白天', '日間', '日间', 'daytime', '昼間', '日中'], tags: ['day'] },
  { group: 'time', keys: ['黃昏', '黄昏', '夕陽', '夕阳', '傍晚', 'dusk', 'sunset', '夕暮れ', '夕方', '夕焼け'], tags: ['sunset', 'golden hour'] },
  { group: 'time', keys: ['午後', '午后', '下午', 'afternoon'], tags: ['afternoon', 'warm sunlight'] },
  { group: 'time', keys: ['早晨', '清晨', '早上', 'morning', '朝の'], tags: ['morning', 'soft morning light'] },
  // 天氣
  { group: 'weather', keys: ['雨', 'rain'], tags: ['rain', 'wet ground'] },
  { group: 'weather', keys: ['雪', 'snow'], tags: ['snow', 'snowflakes'] },
  { group: 'weather', keys: ['風吹', '风吹', '起風', '起风', 'wind', '風にな', '風が'], tags: ['wind', 'floating hair'] },
  // 動作
  { group: 'action', keys: ['回頭', '回头', 'looking back', '振り返'], tags: ['looking back'] },
  { group: 'action', keys: ['坐', 'sitting', '座っ', '座る'], tags: ['sitting'] },
  { group: 'action', keys: ['站在', '站著', '站着', 'standing', '立つ', '立って', '立ち'], tags: ['standing'] },
  { group: 'action', keys: ['看書', '看书', '讀書', '读书', 'reading', '本を読'], tags: ['reading', 'holding book'] },
  { group: 'action', keys: ['瞌睡', '睡', 'sleep', 'dozing', 'うたた寝', '寝て'], tags: ['sleeping', 'closed eyes', 'head rest'] },
  { group: 'action', keys: ['奔跑', '跑', 'running', '走って'], tags: ['running', 'motion blur'] },
  { group: 'action', keys: ['跳', 'jump', 'ジャンプ'], tags: ['jumping', 'dynamic pose'] },
  { group: 'action', keys: ['揮手', '挥手', 'waving', '手を振'], tags: ['waving'] },
  { group: 'action', keys: ['喝', 'drink', '飲ん', '飲む'], tags: ['drinking', 'holding cup'] },
  { group: 'action', keys: ['吃', 'eating', '食べ'], tags: ['eating'] },
  { group: 'action', keys: ['躺', 'lying', '横になっ'], tags: ['lying'] },
  { group: 'action', keys: ['傘', '伞', 'umbrella'], tags: ['holding umbrella'] },
  // 表情
  { group: 'expression', keys: ['笑', 'smile', 'smiling'], tags: ['smile'] },
  { group: 'expression', keys: ['害羞', '臉紅', '脸红', 'shy', 'blush', '照れ'], tags: ['shy', 'blush'] },
  { group: 'expression', keys: ['哭', '淚', '泪', 'cry', 'tears', '泣'], tags: ['tears', 'crying'] },
  { group: 'expression', keys: ['生氣', '生气', 'angry', '怒っ'], tags: ['angry', 'frown'] },
  { group: 'expression', keys: ['驚訝', '惊讶', 'surpris', '驚い'], tags: ['surprised', 'open mouth'] },
  { group: 'expression', keys: ['認真', '认真', '嚴肅', '严肃', 'serious', '真剣'], tags: ['serious'] },
  { group: 'expression', keys: ['閉眼', '闭眼', 'closed eyes', '目を閉じ'], tags: ['closed eyes'] },
  // 服裝
  { group: 'outfit', keys: ['浴衣', 'yukata'], tags: ['yukata', 'obi'] },
  { group: 'outfit', keys: ['和服', 'kimono', '着物'], tags: ['kimono'] },
  { group: 'outfit', keys: ['制服', 'uniform'], tags: ['school uniform'] },
  { group: 'outfit', keys: ['泳裝', '泳装', 'swimsuit', '水着'], tags: ['swimsuit'] },
  { group: 'outfit', keys: ['洋裝', '連身裙', '连衣裙', 'dress', 'ワンピース'], tags: ['dress'] },
  { group: 'outfit', keys: ['雨衣', 'raincoat', 'レインコート'], tags: ['raincoat'] },
  { group: 'outfit', keys: ['便服', '休閒', '休闲', 'casual', '私服'], tags: ['casual clothes'] },
  { group: 'outfit', keys: ['睡衣', 'pajamas', 'パジャマ'], tags: ['pajamas'] },
  { group: 'outfit', keys: ['女僕', '女仆', 'maid', 'メイド'], tags: ['maid'] },
  { group: 'outfit', keys: ['外套', '夾克', '夹克', 'jacket', 'ジャケット'], tags: ['jacket'] },
  // 景別
  { group: 'shot', keys: ['全身', 'full body'], tags: ['full body'] },
  { group: 'shot', keys: ['半身', 'upper body', 'バストアップ'], tags: ['upper body'] },
  { group: 'shot', keys: ['特寫', '特写', 'close-up', 'close up', 'closeup', 'アップ'], tags: ['close-up'] },
  { group: 'shot', keys: ['全景', '寬景', '宽景', '遠景', '远景', 'wide shot', '引きで'], tags: ['wide shot'] },
  // 鏡頭
  { group: 'camera', keys: ['側臉', '侧脸', '側面', '侧面', 'profile', 'from side', '横顔'], tags: ['profile', 'from side'] },
  { group: 'camera', keys: ['背後', '背后', '背影', 'from behind', '後ろ姿', '後ろから'], tags: ['from behind'] },
  { group: 'camera', keys: ['俯視', '俯视', 'from above', '俯瞰', '見下ろ'], tags: ['from above'] },
  { group: 'camera', keys: ['仰視', '仰视', 'from below', '見上げ'], tags: ['from below'] },
  { group: 'camera', keys: ['看鏡頭', '看镜头', 'looking at viewer', 'カメラ目線'], tags: ['looking at viewer'] },
  // 光線
  { group: 'light', keys: ['陽光', '阳光', 'sunlight', 'sunny', 'afternoon sun', '日差し'], tags: ['sunlight'] },
  { group: 'light', keys: ['逆光', 'backlight'], tags: ['backlighting', 'rim light'] },
  { group: 'light', keys: ['霓虹', 'neon', 'ネオン'], tags: ['neon lights'] },
  { group: 'light', keys: ['窗', 'window', '窓'], tags: ['window light'] },
]

/** 標籤屬於哪一類：回饋時用來整組換掉（例如「表情不對」就拿掉所有表情詞） */
const TAG_GROUP = new Map<string, Group>()
if (!live) {
  for (const entry of LEXICON) for (const tag of entry.tags) TAG_GROUP.set(tag, entry.group)
  for (const tag of ['rule of thirds', 'dynamic angle']) TAG_GROUP.set(tag, 'camera')
  for (const tag of ['gentle smile', 'expressive face', 'laughing', 'pout']) TAG_GROUP.set(tag, 'expression')
}

const DARK_TAGS = new Set(['night', 'night sky', 'starry sky', 'dark', 'dim lighting', 'moonlight', 'low light'])
const BASE_NEGATIVE = ['worst quality', 'low quality', 'bad anatomy']
const FALLBACK_TAGS = ['looking at viewer', 'upper body', 'soft lighting', 'detailed background']
/** 對不到場景詞時輪流換的表情 */
const EXPRESSIONS = [['gentle smile'], ['shy', 'blush'], ['surprised', 'open mouth'], ['serious'], ['laughing'], ['pout']]

/** 參考圖內嵌提示詞裡，哪些算風格、哪些算動作 */
const STYLE_WORDS = ['watercolor (medium)', 'city pop', 'retro anime style', 'flat color', 'pastel colors', 'traditional media', 'game cg', 'science fiction', 'neon signs', 'paper texture', 'soft lighting', 'soft shadow', 'bokeh', 'dramatic sky']
const POSE_WORDS = ['looking back', 'standing', 'sitting', 'dynamic pose', 'from behind', 'hand on hip', 'full body', 'upper body', 'close-up', 'profile', 'from side', 'holding bouquet', 'side profile', 'back view', 'front view']
const STYLE_SETS = [['flat color', 'clean lineart'], ['watercolor (medium)', 'pastel colors'], ['retro anime style', 'city pop'], ['painterly', 'soft shading']]
const POSE_SETS = [['standing', 'hand on hip'], ['sitting', 'crossed legs'], ['dynamic pose', 'from side'], ['looking back', 'from behind']]

function matchLexicon(message: string) {
  const lower = message.toLowerCase()
  return LEXICON.filter((entry) => entry.keys.some((key) => lower.includes(key.toLowerCase())))
}

function refTags(image: SlotImage, words: string[], sets: string[][]) {
  const known = image.tags.filter((tag) => words.includes(tag.toLowerCase())).slice(0, 3)
  return known.length ? known : sets[image.seed % sets.length]
}

const QUOTE = (tags: string[]) => tags.join(', ')

/**
 * 原型預覽使用的助手回覆。
 * 回覆的說明文字用使用者目前的介面語言。
 */
function askAssistant(request: AssistantRequest, w: Session): AssistantReply {
  const t = text.value.ai
  const params = paramsOf(w.recipe)
  const prev = request.previous

  // 快速指令：不改提示詞，直接再跑
  if (request.intent === 'retry' || request.intent === 'batch') {
    if (!prev) return { text: t.needPrompt, draft: null, generate: 0 }
    return request.intent === 'retry' ? { text: t.retry(prev.id), draft: null, generate: 1 } : { text: t.batch(prev.id, request.batch), draft: null, generate: request.batch }
  }

  const lines: string[] = []
  let positive: string[]
  let negative: string[]
  const has = (list: string[], tag: string) => list.some((x) => x.toLowerCase() === tag.toLowerCase())
  const add = (...tags: string[]) => tags.forEach((tag) => has(positive, tag) || positive.push(tag))
  const addNeg = (...tags: string[]) => tags.forEach((tag) => has(negative, tag) || negative.push(tag))
  const drop = (test: (tag: string) => boolean) => (positive = positive.filter((tag) => !test(tag)))
  const groupOf = (tag: string) => TAG_GROUP.get(tag.toLowerCase())
  /** 這幾類同時只留一組：新的進來，舊的就拿掉 */
  const exclusive: Group[] = ['scene', 'expression', 'time', 'shot', 'outfit']
  const core = splitTags(request.character?.corePrompt ?? '').map((tag) => tag.toLowerCase())

  function applyMatches(matches: typeof LEXICON) {
    const added: string[] = []
    for (const entry of matches) {
      if (exclusive.includes(entry.group)) drop((tag) => groupOf(tag) === entry.group && !entry.tags.includes(tag) && !core.includes(tag.toLowerCase()) && !added.includes(tag))
      for (const tag of entry.tags) {
        if (!has(positive, tag)) added.push(tag)
        add(tag)
      }
    }
    return added
  }

  if (!prev) {
    // 第一版：角色核心＋品質詞＋從描述對應出來的場景
    lines.push(request.character ? t.introCharacter(request.character.name) : t.introGeneric)
    positive = unique(['masterpiece', 'best quality', ...(request.character ? splitTags(request.character.corePrompt) : ['1girl', 'solo'])])
    negative = unique([...BASE_NEGATIVE, ...splitTags(request.character?.negative ?? '')])

    const added = applyMatches(matchLexicon(request.message))
    if (added.length) lines.push(t.scene(QUOTE(added)))
    else {
      add(...FALLBACK_TAGS)
      lines.push(t.fallback)
    }

    // 景別決定尺寸
    const portrait = MODELS[params.model].defaults
    if (has(positive, 'wide shot')) Object.assign(params, { width: 1216, height: 832 })
    else if (has(positive, 'close-up')) Object.assign(params, { width: 1024, height: 1024 })
    else if (has(positive, 'full body')) Object.assign(params, { width: Math.min(portrait.width, 832), height: 1216 })
  } else {
    positive = [...prev.positive]
    negative = [...prev.negative]
    if (prev.author === 'manual') lines.push(t.introManual(prev.id))

    /** 把角色的核心設定放到品質詞後面 */
    const putCore = (incoming: string[]) => {
      const kept = positive.filter((tag) => !has(incoming, tag))
      const lead = kept.filter((tag) => /^(masterpiece|best quality)$/i.test(tag))
      positive = [...lead, ...incoming, ...kept.filter((tag) => !lead.includes(tag))]
    }

    if (prev.characterId !== (request.character?.id ?? null)) {
      // 對話中途在設定裡換了角色：上一個角色的核心設定整組換掉
      const old = generationCharacter(prev.characterId, w.recipe.castOutfits)
      const gone = new Set((old ? splitTags(old.corePrompt) : ['1girl', 'solo']).map((tag) => tag.toLowerCase()))
      const goneNeg = new Set(splitTags(old?.negative ?? '').map((tag) => tag.toLowerCase()))
      drop((tag) => gone.has(tag.toLowerCase()))
      putCore(request.character ? splitTags(request.character.corePrompt) : ['1girl', 'solo'])
      negative = negative.filter((tag) => !goneNeg.has(tag.toLowerCase()))
      addNeg(...splitTags(request.character?.negative ?? ''))
      lines.push(request.character ? t.swapCharacter(request.character.name) : t.introGeneric)
    } else if (prev.author === 'manual' && request.character && !has(positive, request.character.trigger)) {
      // 手動寫的（或從別處帶入的）提示詞裡沒有這個角色：補上核心設定
      putCore(splitTags(request.character.corePrompt))
      addNeg(...splitTags(request.character.negative))
      lines.push(t.introCharacter(request.character.name))
    }

    if (request.intent === 'keep') {
      // 保持構圖：鎖定 seed，只換表情
      const rounds = [...w.rounds].reverse()
      const liked = rounds.flatMap((round) => round.images).find((image) => image.verdict === 'like')
      const seed = (liked ?? rounds[0]?.images[0])?.seed ?? Math.floor(Math.random() * 4_294_967_295)
      const next = EXPRESSIONS.find((set) => !set.some((tag) => has(positive, tag))) ?? EXPRESSIONS[0]
      drop((tag) => groupOf(tag) === 'expression')
      add(...next)
      params.seed = seed
      lines.push(t.keep(seed, QUOTE(next)))
    }

    for (const reason of request.feedback?.reasons ?? []) {
      lines.push(t.fix[reason])
      if (reason === 'face') {
        add('detailed face', 'accurate character design')
        addNeg('off-model', 'wrong hair color')
        const trigger = request.character?.trigger.toLowerCase()
        const name = Object.keys(params.loras).find((key) => trigger && (key.toLowerCase().includes(trigger) || trigger.includes(key.toLowerCase())))
        if (name) params.loras[name] = Math.min(1.2, Number((params.loras[name] + 0.1).toFixed(2)))
        else params.cfg = Math.min(30, params.cfg + 0.5)
      } else if (reason === 'hands') {
        add('detailed hands')
        addNeg('bad hands', 'extra fingers', 'fused fingers')
        params.steps = Math.min(150, params.steps + 4)
      } else if (reason === 'composition') {
        drop((tag) => groupOf(tag) === 'camera' || groupOf(tag) === 'shot')
        add('rule of thirds', 'dynamic angle')
        params.seed = -1
      } else if (reason === 'outfit') {
        drop((tag) => groupOf(tag) === 'outfit' && !core.includes(tag.toLowerCase()))
        add('detailed outfit', 'consistent outfit')
        addNeg('wrong outfit', 'costume change')
      } else if (reason === 'dark') {
        drop((tag) => DARK_TAGS.has(tag.toLowerCase()))
        add('bright lighting', 'soft daylight')
        addNeg('dark', 'underexposed')
      } else if (reason === 'style') {
        add(...(request.styleRef ? refTags(request.styleRef, STYLE_WORDS, STYLE_SETS) : ['consistent art style', 'clean lineart']))
        addNeg('realistic', '3d', 'photo')
        if (params.cfg > 1.5) params.cfg = Number((params.cfg - 0.5).toFixed(1))
      } else if (reason === 'expression') {
        drop((tag) => groupOf(tag) === 'expression')
        add('expressive face')
      }
    }

    // 補充說明或新的描述：一樣用對照表找標籤
    const added = applyMatches(matchLexicon(`${request.message} ${request.feedback?.note ?? ''}`))
    if (added.length) lines.push(t.noteTags(QUOTE(added)))

    // 什麼都沒對到：至少換 seed，不要原封不動再來一次
    if (!diffTags(prev.positive, positive).added.size && !diffTags(prev.negative, negative).added.size && request.intent !== 'keep') {
      add('dynamic composition')
      params.seed = -1
      lines.push(t.reseed)
    }
  }

  // 參考圖：第一次提案或這次才放進來的，都說明加了什麼
  if (request.styleRef && (!prev || !has(prev.positive, refTags(request.styleRef, STYLE_WORDS, STYLE_SETS)[0]))) {
    const tags = refTags(request.styleRef, STYLE_WORDS, STYLE_SETS)
    add(...tags)
    lines.push(t.styleRef(request.styleRef.label, QUOTE(tags)))
  }
  if (request.poseRef && (!prev || !has(prev.positive, refTags(request.poseRef, POSE_WORDS, POSE_SETS)[0]))) {
    const tags = refTags(request.poseRef, POSE_WORDS, POSE_SETS)
    add(...tags)
    lines.push(t.poseRef(request.poseRef.label, QUOTE(tags)))
  }
  if (request.sourceRef && !prev) lines.push(t.sourceRef(request.sourceRef.label))
  for (const image of request.attach) lines.push(t.attachRef(image.label))

  const id = nextVersionId(w)
  return { text: prev ? t.revised(id) : t.lead(id), draft: { positive: unique(positive), negative: unique(negative), params, note: lines.join('\n') }, generate: 0 }
}

/* ---------- 版本 ---------- */
const nextVersionId = (w: Session) => w.versions.reduce((max, v) => Math.max(max, v.id), 0) + 1

function paramsOf(recipe: Recipe): VersionParams {
  const s = recipe.settings[recipe.model]
  return {
    model: recipe.model,
    ...(recipe.model === 'checkpoint' ? { checkpoint: s.checkpoint, checkpointName: modelDefOf(recipe).name } : {}),
    steps: s.steps,
    cfg: s.cfg,
    sampler: s.sampler,
    scheduler: s.scheduler,
    width: s.width,
    height: s.height,
    seed: recipe.seed,
    loraStack: s.loras.map(l => ({...l, appliedDefault: l.appliedDefault && {...l.appliedDefault}})),
    loras: Object.fromEntries(s.loras.filter((l) => l.on).map((l) => [l.name, l.weight])),
  }
}

function paramChanges(from: VersionParams, to: VersionParams): ParamChange[] {
  const out: ParamChange[] = []
  const named = (p: VersionParams) => (p.model === 'checkpoint' ? p.checkpointName ?? p.checkpoint ?? MODELS.checkpoint.name : MODELS[p.model].name)
  if (from.model !== to.model || from.checkpoint !== to.checkpoint) out.push({ key: 'model', from: named(from), to: named(to) })
  if (from.width !== to.width || from.height !== to.height) out.push({ key: 'size', from: `${from.width}×${from.height}`, to: `${to.width}×${to.height}` })
  if (from.steps !== to.steps) out.push({ key: 'steps', from: from.steps, to: to.steps })
  if (from.cfg !== to.cfg) out.push({ key: 'cfg', from: from.cfg, to: to.cfg })
  if (from.sampler !== to.sampler || from.scheduler !== to.scheduler) out.push({ key: 'sampler', from: `${from.sampler} / ${from.scheduler}`, to: `${to.sampler} / ${to.scheduler}` })
  if (from.seed !== to.seed) out.push({ key: 'seed', from: from.seed, to: to.seed })
  for (const name of new Set([...Object.keys(from.loras), ...Object.keys(to.loras)])) {
    if (from.loras[name] !== to.loras[name]) out.push({ key: 'lora', name, from: from.loras[name] ?? '—', to: to.loras[name] ?? '—' })
    const before = from.loraStack?.find(l => l.name === name)?.clip
    const after = to.loraStack?.find(l => l.name === name)?.clip
    if (before !== undefined && after !== undefined && before !== after)
      out.push({key: 'lora', name: name + ' CLIP', from: before, to: after})
  }
  return out
}

const usesNegative = (recipe: Recipe) => {
  const rule = capabilities.models[backendModel[recipe.model]].negative
  return rule === 'always' || (rule === 'refinement' && recipe.settings[recipe.model].stage2)
}
/** NAG 預設強度，與 scripts/workflow.py 的 NAG_SCALE 相同 */
export const NAG_STRENGTH = 4
/** 內建 Krea 2 Turbo 或已下載的 Krea 2 家族檔案：CFG 1 時負向提示詞改由 NAG 套用 */
export const usesNag = (recipe: Pick<Recipe, 'model' | 'settings'>) => recipe.model === 'krea' || modelFamilyOf(recipe) === 'krea2'
/** 換到 Krea 2 時，負向框是空的就填入它的預設負向字串；已經寫了的不動 */
function fillDefaultNegative(recipe: Recipe) {
  if (!usesNag(recipe) || recipe.negative.trim()) return
  recipe.negative = capabilities.models[backendModel.krea].promptStyle?.negativeDefault ?? ''
}

function addVersion(w: Session, author: string, positive: string[], negative: string[], params: VersionParams, note: string): PromptVersion {
  const version: PromptVersion = {
    id: nextVersionId(w),
    base: w.current,
    author,
    positive,
    negative,
    usesNegative: usesNegative(w.recipe),
    characterId: w.recipe.characterId,
    params,
    changes: paramChanges(paramsOf(w.recipe), params),
    note,
    createdAt: clock(),
  }
  w.versions.push(version)
  return version
}

const versionOf = (w: Session, id: number | null) => w.versions.find((v) => v.id === id) ?? null

/** 版本記的是已下載的模型：配方換回那個檔案（檔案還在清單裡時一併換上名稱與家族） */
function restoreCheckpoint(recipe: Recipe, p: VersionParams) {
  const s = ensureCheckpointSettings(recipe)
  if (!p.checkpoint || p.checkpoint === s.checkpoint) return
  const found = findCheckpoint(p.checkpoint)
  Object.assign(s, { checkpoint: p.checkpoint, checkpointName: found?.name ?? p.checkpointName, family: found?.family ?? s.family, variant: found?.variant ?? s.variant })
}

/** 把某一版寫進配方，並設為目前採用的版本 */
function adopt(w: Session, id: number) {
  const version = versionOf(w, id)
  if (!version) return
  if (version.plan) w.recipe = JSON.parse(JSON.stringify(version.plan.recipe))
  const recipe = w.recipe
  const p = version.params
  recipe.model = p.model
  if (p.model === 'checkpoint') restoreCheckpoint(recipe, p)
  Object.assign(recipe.settings[p.model], { steps: p.steps, cfg: p.cfg, sampler: p.sampler, scheduler: p.scheduler, width: p.width, height: p.height })
  if (p.loraStack) recipe.settings[p.model].loras = p.loraStack.map(l => ({...l, uid: nextUid()}))
  for (const lora of recipe.settings[p.model].loras) if (lora.name in p.loras) lora.weight = p.loras[lora.name]
  recipe.seed = p.seed
  recipe.positive = version.plan?.recipe.positive ?? joinTags(version.positive)
  recipe.negative = version.plan?.recipe.negative ?? joinTags(version.negative)
  w.current = id
  if (version.plan) { w.focusPlan=id; w.awaitingChoice=false }
}

const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((tag, i) => tag === b[i])

/** 配方是不是在手動模式被改過（和目前採用的版本不一樣了） */
function isEdited(w: Session) {
  const version = versionOf(w, w.current)
  const recipe = w.recipe
  if (!version) return splitTags(recipe.positive).length > 0
  return !sameTags(version.positive, splitTags(recipe.positive)) || !sameTags(version.negative, splitTags(recipe.negative)) || paramChanges(version.params, paramsOf(recipe)).length > 0
}

const edited = computed(() => isEdited(ws.value))

/** 回去找 AI 之前，先把手動改的內容記成一版，版本紀錄才接得起來 */
function saveManualVersion(w: Session) {
  if (!isEdited(w)) return null
  const recipe = w.recipe
  const version = addVersion(w, 'manual', splitTags(recipe.positive), splitTags(recipe.negative), paramsOf(recipe), '')
  // 手動那一版的差異是和上一版比，不是和「自己」比
  const base = versionOf(w, version.base)
  version.changes = base ? paramChanges(base.params, version.params) : []
  w.current = version.id
  w.items.push({ id: itemId++, kind: 'note', note: 'manualSaved', value: version.id })
  return version
}

/* ---------- 生成（示意） ---------- */
const characterOf = (w: Session) => (w.recipe.characterId ? characters.find(w.recipe.characterId) : null)
const character = computed(() => characterOf(ws.value))

/** instant：預先放進去的對話用，直接當作已經跑完 */
function submitRound(w: Session, count: number, source: 'ai' | 'manual', instant = false) {
  const recipe = w.recipe
  const s = recipe.settings[recipe.model]
  const hue = characterOf(w)?.hue ?? 210
  const base = seedOf(recipe) === -1 ? null : seedOf(recipe)
  w.rounds.push({
    id: nextUid(),
    no: w.rounds.length + 1,
    version: isEdited(w) ? null : w.current,
    source,
    model: modelDefOf(recipe).name,
    width: s.width,
    height: s.height,
    images: Array.from({ length: Math.min(32, Math.max(1, count)) }, (_, i) => ({
      id: `gen-${nextUid()}`,
      hue: Math.round((hue + (Math.random() - 0.5) * 50 + 360) % 360),
      art: Math.floor(Math.random() * 1000),
      seed: base === null ? Math.floor(Math.random() * 4_294_967_295) : base + i,
      ratio: s.width / s.height,
      progress: instant ? 1 : 0,
      done: instant,
      verdict: null,
      kept: false,
    })),
    feedback: { open: false, reasons: [], note: '', sent: false },
  })
  // 從狀態裡拿回來的才是會觸發畫面更新的那一份
  const round = w.rounds[w.rounds.length - 1]
  w.items.push({ id: itemId++, kind: 'round', round: round.id })
  w.updatedAt = clock()
  if (!instant) simulate(w, round)
  return round
}

/** 假裝在跑：每張圖錯開一點開始，約兩三秒完成。切到別場對話也會繼續跑完。 */
export function recipeLoraInfo(name: string) {
  const file = loraPath(name).toLowerCase()
  const stem = loraStem(file)
  const loras = useLorasStore().state.loras
  return loras.find(lora => lora.name === name ||
    lora.versions.some(version => loraPath(version.file).toLowerCase() === file ||
      (!file.includes('/') && loraStem(version.file).toLowerCase() === stem))) ??
    // 參考圖帶來的名稱含別人的資料夾或分類前綴：用原始檔名比對本機已安裝的權重
    loras.find(lora => lora.versions.some(version => [version.file, ...(version.aliases ?? [])].some(file => plainLoraName(file) === plainLoraName(name))))
}

function sameLora(a: string, b: string) {
  if (loraKey(a) === loraKey(b)) return true
  const match = recipeLoraInfo(a)
  return !!match && match.id === recipeLoraInfo(b)?.id
}

/** 助手的 LoRA 建議：不在相容清單、重複、強度超出範圍或沒寫原因的只略過那一項，其餘照常；dropped 是略過的數量 */
function validatedSuggestions(raw: unknown, recipe: Recipe): { items: LoraSuggestion[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: raw == null ? 0 : 1 }
  const catalog = availableLoras(MODELS[recipe.model].loraBase, modelFamilyOf(recipe))
  const seen = new Set<string>()
  const items: LoraSuggestion[] = []
  for (const item of raw) {
    const match = catalog.find(f => f.file === item?.file)
    const valid = match && !seen.has(match.file) && Number.isFinite(item.strength) && item.strength >= match.range[0] && item.strength <= match.range[1]
      && Number.isFinite(item.clip) && item.clip >= -3 && item.clip <= 3 && typeof item.reason === 'string' && item.reason.trim()
    if (!match || !valid) continue
    seen.add(match.file)
    items.push({file: match.file, strength: item.strength, clip: item.clip, reason: item.reason.trim()})
  }
  return { items, dropped: raw.length - items.length }
}

function proposalFile(lora: RecipeLora) {
  const known = recipeLoraInfo(lora.name)
  return known?.versions.find(v => v.file === lora.name)?.file ??
    known?.versions.find(v => v.id === known.current)?.file ?? lora.name
}

function confirmLoras(w: Session, version: PromptVersion) {
  const review = version.loraReview
  if (!review || review.status !== 'pending' || (!version.plan && (w.current !== version.id || w.recipe.model !== version.params.model))) return
  try {
    const recipe = version.plan?.recipe ?? w.recipe
    // 確認時再驗一次：提出建議之後檔案可能被移除或改了範圍，這時不能只套用一部分
    const { items, dropped } = validatedSuggestions(review.items, recipe)
    if (dropped) throw Error(extraText.value.store.loraIncompatible)
    const settings = recipe.settings[recipe.model]
    for (const item of items) {
      const prior = version.params.loraStack?.find(l => proposalFile(l) === item.file)
      const now = settings.loras.find(l => proposalFile(l) === item.file)
      if (prior?.weight !== now?.weight || prior?.clip !== now?.clip || prior?.on !== now?.on)
        throw Error(extraText.value.store.loraRecipeChanged)
    }
    for (const item of items) {
      const existing = settings.loras.find(l => proposalFile(l) === item.file)
      const values = {name: item.file, weight: item.strength, clip: item.clip, on: true}
      if (existing) Object.assign(existing, values)
      else settings.loras.push({uid: nextUid(), extendWorkflow: true, ...values})
    }
    const updated = paramsOf(recipe)
    const before = version.params
    version.params = {...before, loras: updated.loras, loraStack: updated.loraStack}
    version.changes.push(...paramChanges(before, version.params))
    review.status = 'accepted'
    if (version.plan && w.current === version.id) adopt(w, version.id)
    w.updatedAt = clock()
  } catch (error) { fail(error) }
}

/** 這份配方出場的角色：主角在前，其餘依加入順序，不重複 */
export const castOf = (r: Pick<Recipe, 'characterId' | 'castIds'>) =>
  [...new Set([r.characterId, ...(r.castIds ?? [])].filter((id): id is string => !!id))]

/** 每位出場角色在 Krea 上預設要掛的 LoRA；多人場景時各角色的預設都會帶上 */
function syncCharacterLora(r: Recipe) {
  const settings = r.settings.krea
  const ids = castOf(r)
  const profiles = ids.map(id => row(id))
  if (profiles.some(profile => !profile)) return
  const presetsOf = new Map(ids.map((id, i) =>
    [id, characterLoraStack(profiles[i]!.data.generationLoras?.['krea2-turbo']).filter(p => p.enabled !== false)]))
  const active = settings.loras.filter(l => !l.fromCharacter || presetsOf.get(l.fromCharacter)?.some(p => sameLora(l.name, p.name)))
  if (active.length !== settings.loras.length) settings.loras = active

  if (settings.omittedDefault) {
    (settings.omittedDefaults ??= []).push(settings.omittedDefault)
    delete settings.omittedDefault
  }
  const omitted = (settings.omittedDefaults ?? []).filter(o => presetsOf.get(o.character)?.some(p => sameLora(p.name, o.name)))
  if (settings.omittedDefaults && omitted.length !== settings.omittedDefaults.length) settings.omittedDefaults = omitted
  for (const [id, presets] of presetsOf) for (const preset of presets) {
    if (omitted.some(o => o.character === id && sameLora(o.name, preset.name))) continue
    const existing = settings.loras.find(l => sameLora(l.name, preset.name))
    const defaults = { strength: preset.strength, clipStrength: preset.clipStrength }
    if (!existing) {
      settings.loras.push({ uid: nextUid(), name: preset.name, on: true, weight: preset.strength,
        clip: preset.clipStrength, fromCharacter: id, appliedDefault: defaults })
    } else if (existing.fromCharacter === id) {
      const previous = existing.appliedDefault
      if (previous && previous.strength === defaults.strength && previous.clipStrength === defaults.clipStrength) continue
      if (previous && existing.weight === previous.strength) existing.weight = defaults.strength
      if (previous && existing.clip === previous.clipStrength) existing.clip = defaults.clipStrength
      existing.appliedDefault = defaults
    }
  }
}

if (live) watchEffect(() => syncCharacterLora(ws.value.recipe))

/**
 * 產出歸屬：單人歸該角色；多人場景沒有主角，同一部作品的角色一起出場時歸到該作品的一格，
 * 跨作品則歸到共用的「多人構圖」一格。
 */
async function outputOwner(cast: string[]): Promise<string | null> {
  if (cast.length <= 1) return cast[0] ?? null
  const games = new Set(cast.map(id => String(row(id)?.data.game ?? '').trim()))
  const [game] = games
  return games.size === 1 && game ? await desk('workRecord', { game }) : await desk('workRecord', { mixed: true })
}

/** 目前的生成方式會送進採樣器的圖片格；規則在能力表（configs/generation-capabilities.json） */
function generationSlots(r: Recipe): SlotKey[] {
 return inputSlots(backendModel[r.model], r.settings[r.model].mode)
}

/* ---------- 配方能不能生成：問題清單與一鍵修正 ---------- */
/** 已下載的模型要送給排程的參數：檔案、家族與變體（排程以檔案本身為準重新判斷）、CLIP 跳過層數 */
function checkpointParams(r: Recipe) {
  const s = ensureCheckpointSettings(r)
  const found = checkpointOf(r)
  const family = found?.family ?? s.family
  const variant = found ? found.variant : s.variant
  return { checkpoint: s.checkpoint ?? '', ...(family ? { family } : {}), ...(variant ? { variant } : {}), clipSkip: s.clipSkip ?? checkpointDefaults(family, variant).clipSkip }
}

/** 這份配方排入時會送出的參數，檢查用；圖片只記有沒有放 */
function draftItem(r: Recipe) {
  const s = r.settings[r.model]
  const item: Record<string, unknown> = {
    baseModel: backendModel[r.model], mode: s.mode, prompt: r.positive, negative: usesNegative(r) ? r.negative : '',
    width: s.width, height: s.height, steps: s.steps, cfg: s.cfg, denoise: s.denoise, guidance: s.guidance, reference_strength: s.referenceStrength, batch: 1,
    loras: s.loras.map((l) => ({ name: proposalFile(l), enabled: l.on, strength: l.weight, clipStrength: l.clip })),
  }
  if (r.model === 'krea' && s.stage2) item.refinement = refinementOf(s)
  if (usesNag(r)) item.negativeStrength = s.negativeStrength ?? NAG_STRENGTH
  if (r.model === 'checkpoint') Object.assign(item, checkpointParams(r))
  for (const key of generationSlots(r)) if (r.images[key]) item[inputParam(key as InputSlot)] = true
  if (item.pose) item.poseDenoise = r.images.pose?.strength
  // 選用自訂工作流時，圖是依序填進它的圖片節點；節點數由後端解析工作流時算出
  const flow = r.workflowId ? Object.values(flowModes).find((f) => f.id === r.workflowId) : flowModes[r.workflow]
  if (flow && Number.isFinite(flow.imageSlots)) item.workflowImageSlots = s.mode === 'img2img' && flow.canEncodeSource ? 1 : flow.imageSlots
  return item
}

/** 配方的種子，一律當數字用。舊的草稿與對話可能存成字串；不是整數時當成隨機（-1） */
function seedOf(r: { seed: unknown }): number {
  const seed = typeof r.seed === 'string' && r.seed.trim() !== '' ? Number(r.seed) : r.seed
  return typeof seed === 'number' && Number.isSafeInteger(seed) && seed >= -1 ? seed : -1
}

/** 畫面上稱呼一個 LoRA 的名字：去掉資料夾與副檔名 */
const loraLabel = (name: string) => name.replace(/\\/g, '/').split('/').pop()!.replace(/\.safetensors$/i, '')

/**
 * 這個 LoRA 為什麼不能用在這個模型；可以用時回傳 null。
 * 原則：只擋後端一定會拒絕的，後端收得下的一律不擋。目錄上記的基底只用來說明原因，不拿來當擋下的依據，
 * 因為那個欄位可能記錯。
 * wrong：基礎模型不同（例如把 SD 1.5 的 LoRA 帶進 Anima），檔案在也載不進去。
 * missing：不在這個模型已登錄的清單裡。
 */
function loraProblem(r: Recipe, lora: RecipeLora): { kind: 'wrong'; base: string } | { kind: 'missing' } | null {
  const model = r.model
  const base = MODELS[model].loraBase
  if (!base) return null
  if (model === 'checkpoint') {
    // 已下載的模型：LoRA 不必登錄，放在 LoRA 資料夾、家族和模型相容就能用；判斷不出家族時放行
    const file = loraFileOf(proposalFile(lora))
    if (file === null && live) return { kind: 'missing' }
    const family = file?.family ?? recipeLoraInfo(lora.name)?.family
    return compatible(modelFamilyOf(r), family) ? null : { kind: 'wrong', base: familyLabel(family) }
  }
  const info = recipeLoraInfo(lora.name)
  const wrong = info?.base && info.base !== base ? ({ kind: 'wrong', base: info.base } as const) : null
  if (live && model === 'anima') {
    // Anima 排程時只接受已登錄的 LoRA；已登錄就能用，清單還沒載入時交給後端決定
    const registered = animaLoraRegistered(proposalFile(lora))
    if (registered !== false) return null
    return wrong ?? { kind: 'missing' }
  }
  // Krea 2 的基底標示來自後端的登錄表，和排程時的判斷一致
  return wrong
}

/** 手動配方的 LoRA 列：這個 LoRA 和目前的模型基底不同（不能打開，已打開的仍可關掉） */
export function loraMismatch(r: Recipe, lora: RecipeLora) {
  if (r.model === 'checkpoint') return loraProblem(r, lora)?.kind === 'wrong'
  const info = recipeLoraInfo(lora.name)
  return !!info && info.base !== MODELS[r.model].loraBase
}

/** 這份配方現在的問題：level 是 block 的會擋下生成，warn 只是提醒 */
function recipeIssues(r: Recipe): Issue[] {
  const issues = checkItem(draftItem(r))
  if (r.intent === 'edit' && r.editSourceWorkflowMissing && !r.editWorkflowOverride) {
    issues.push({ code: 'source-workflow-missing', level: 'block', params: {} })
  }
  // 後端不擋空白的提示詞（別的工具可能這樣送），桌面要求先寫提示詞
  if (!r.positive.trim() && !issues.some((found) => found.code === 'prompt-empty')) issues.unshift({ code: 'prompt-empty', level: 'block', params: {} })
  // LoRA 屬不屬於這個模型要查已安裝的目錄，共用的純檢查做不到，在這裡補上
  const wrong: string[] = []
  const bases = new Set<string>()
  const missing: string[] = []
  for (const lora of r.settings[r.model].loras) {
    const problem = lora.on ? loraProblem(r, lora) : null
    if (problem?.kind === 'wrong') { wrong.push(loraLabel(lora.name)); bases.add(problem.base) }
    else if (problem) missing.push(loraLabel(lora.name))
  }
  // 已下載的模型：說明裡用模型的名稱與家族，不是通用的「Checkpoint」
  const model = r.model === 'checkpoint' ? modelDefOf(r).name : backendModel[r.model]
  // 自訂工作流裡的模型以前是照 Anima 的規則處理，家族不合的 LoRA 只是不生效、圖照樣出：只提醒，不擋下
  const lenient = r.model === 'checkpoint' && !!r.workflowId
  if (wrong.length) issues.push({ code: 'lora-incompatible', level: lenient ? 'warn' : 'block', params: { model, names: wrong, bases: [...bases] } })
  if (missing.length) issues.push({ code: 'lora-missing', level: 'block', params: { model, names: missing } })
  return issues
}

/** 套用助手回覆時，工作站調整或略過的事，顯示在方案卡上 */
export interface PlanNote {
  code: 'workflow-switched' | 'mode-fallback' | 'loras-dropped' | 'reissued'
  value?: string | number
}

/** 可以一鍵套用的修正 */
export type FixId = 'to-text' | 'style-as-source' | 'clamp' | 'disable-loras' | 'disable-unusable-loras' | 'remove-input'

/** 這個問題可以怎麼修，依建議的先後；沒有可自動處理的做法時是空陣列 */
function fixesFor(issue: Issue, r: Recipe): FixId[] {
  switch (issue.code) {
    case 'input-missing':
      // 圖生圖缺來源圖時，手上若有給助手看的參考圖，最常見的意思就是拿它當底
      return issue.params.mode === 'img2img' && r.images.style ? ['style-as-source', 'to-text'] : ['to-text']
    case 'mode-unsupported':
      return ['to-text']
    case 'out-of-range':
      return String(issue.params.field).startsWith('lora.') ? [] : ['clamp']
    case 'lora-unsupported':
      return ['disable-loras']
    case 'lora-incompatible':
    case 'lora-missing':
      return ['disable-unusable-loras']
    case 'input-unsupported':
      return ['remove-input']
    default:
      return []
  }
}

/** 把數值夾回能力表的範圍；寬高再對齊到 16 的倍數 */
function clampField(r: Recipe, field: string, min: number, max: number) {
  const s = r.settings[r.model]
  const key = field.replace(/^refinement\./, '')
  const integer = capabilities.limits[key]?.integer || capabilities.refinementLimits[key]?.integer
  const fit = (value: number) => {
    let next = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
    if (integer) next = Math.round(next)
    if (key === 'width' || key === 'height') next = Math.max(min, Math.floor(next / 16) * 16)
    return next
  }
  if (key === 'reference_strength') s.referenceStrength = fit(s.referenceStrength)
  else if (key === 'poseDenoise') { if (r.images.pose) r.images.pose.strength = fit(r.images.pose.strength) }
  else if (key === 'steps' || key === 'cfg' || key === 'width' || key === 'height' || key === 'denoise' || key === 'guidance') s[key] = fit(s[key])
}

/** 套用一項修正到配方上 */
function applyFix(r: Recipe, fix: FixId, issue: Issue) {
  const s = r.settings[r.model]
  if (fix === 'to-text') setMode('text', r)
  else if (fix === 'style-as-source') r.images.source = r.images.style && JSON.parse(JSON.stringify(r.images.style))
  else if (fix === 'disable-loras') for (const lora of s.loras) lora.on = false
  else if (fix === 'disable-unusable-loras') { for (const lora of s.loras) if (lora.on && loraProblem(r, lora)) lora.on = false }
  else if (fix === 'clamp') clampField(r, String(issue.params.field), issue.params.min as number, issue.params.max as number)
  else if (fix === 'remove-input') {
    const param = issue.params.input as string
    for (const key of ['character', 'source', 'outfit', 'pose'] as InputSlot[]) if (inputParam(key) === param) r.images[key] = null
  }
}

/* ---------- 用途與手段 ---------- */
/** 成品的快速調整每次動多少重繪幅度 */
const TUNE_STEP = 0.1

/** 以原圖為底時的重繪幅度起始值：改光影動得少，換人物動得多。之後由使用者或助手再調 */
export const INTENT_DENOISE = { relight: 0.4, swap: 0.6 } as const

/**
 * 依用途設定生成方式與圖片的用法。模型支援首選手段就用它，不支援就留在文生圖（靠提示詞，保真度是近似）。
 * detail 只對 on-image 有意義：決定重繪幅度的起始值。
 */
function applyIntent(r: Recipe, intent: IntentId, detail?: keyof typeof INTENT_DENOISE) {
  r.intent = intent
  const s = r.settings[r.model]
  const model = backendModel[r.model]
  const copy = (image: SlotImage, key: SlotKey): SlotImage => ({ ...JSON.parse(JSON.stringify(image)), strength: SLOT_STRENGTH[key] })
  if (intent === 'on-image') {
    const base = r.images.source ?? r.images.style
    if (base && inputSlots(model, 'img2img').includes('source')) {
      if (!r.images.source) r.images.source = copy(base, 'source')
      setMode('img2img', r)
      if (detail) s.denoise = INTENT_DENOISE[detail]
    } else if (s.mode !== 'text') setMode('text', r)
  } else if (intent === 'pose') {
    if (s.mode === 'img2img' || s.mode === 'inpaint') setMode('text', r)
    if (r.images.style && !r.images.pose && inputSlots(model, r.settings[r.model].mode).includes('pose')) r.images.pose = copy(r.images.style, 'pose')
  } else if (intent === 'style' || intent === 'free' || intent === 'character' || intent === 'reproduce') {
    // 這幾種用途不拿圖當底：原本是圖生圖或局部重繪就回到文生圖，放著的來源圖變成只給助手看
    if (s.mode === 'img2img' || s.mode === 'inpaint') setMode('text', r)
  }
}

/** 這份配方對原圖的保真度；和原圖無關的用途（只用文字、借風格等）回傳 null */
function fidelityOf(r: Recipe): Fidelity | null {
  const slots = generationSlots(r)
  if (slots.includes('source') && r.images.source) return 'pixel'
  if (slots.includes('pose') && r.images.pose) return 'skeleton'
  return r.intent === 'on-image' || r.intent === 'pose' ? 'approx' : null
}

/** 某一版實際會用來生成的配方：方案保存的配方，加上這一版的參數（和 adopt 寫進配方的結果相同，但不動對話） */
function versionRecipe(w: Session, version: PromptVersion): Recipe {
  const recipe: Recipe = JSON.parse(JSON.stringify(version.plan?.recipe ?? w.recipe))
  const p = version.params
  recipe.model = p.model
  if (p.model === 'checkpoint') restoreCheckpoint(recipe, p)
  Object.assign(recipe.settings[p.model], { steps: p.steps, cfg: p.cfg, sampler: p.sampler, scheduler: p.scheduler, width: p.width, height: p.height })
  if (p.loraStack) recipe.settings[p.model].loras = p.loraStack.map((l) => ({ ...l }))
  for (const lora of recipe.settings[p.model].loras) if (lora.name in p.loras) lora.weight = p.loras[lora.name]
  recipe.seed = p.seed
  recipe.positive = version.plan?.recipe.positive ?? joinTags(version.positive)
  recipe.negative = version.plan?.recipe.negative ?? joinTags(version.negative)
  return recipe
}

/**
 * 在方案卡上套用修正：直接改這一版方案保存的配方與參數，並記下修了什麼。
 * 會被擋下的方案還沒有產出過成品，所以就地修正不會讓既有的成品對不上版本。
 */
function fixPlan(w: Session, version: PromptVersion, fix: FixId, issue: Issue) {
  if (!version.plan) return
  const recipe = versionRecipe(w, version)
  applyFix(recipe, fix, issue)
  version.plan.recipe = recipe
  version.params = paramsOf(recipe)
  ;(version.plan.fixes ??= []).push(fix)
  // 修了就是要用這一版：改用它，設定列與配方欄才會顯示修正後的狀態。手動改過的內容先記成一版
  saveManualVersion(w)
  adopt(w, version.id)
  w.updatedAt = clock()
}

const submitting = reactive(new Set<string>())
async function finishSubmission(w: Session, pending: PendingRound) {
 let ids: string[]
 try {
   ids = await desk('queueRound', {session:w.id, submissionId:pending.token, character:pending.character, items:pending.items})
 } catch (error) {
   if (error instanceof StudioRequestError && error.status===400 && w.pendingRound?.token===pending.token) delete w.pendingRound
   throw error
 }
 if (!w.rounds.some(round => round.id === pending.round.id)) {
   const round = pending.round
   round.images = ids.map((id,i) => ({id,jobId:id,hue:0,art:0,seed:pending.items[i].seed,ratio:round.width/round.height,progress:0,done:false,verdict:null,kept:false}))
   w.rounds.push(round)
   w.items.push({id:itemId++,kind:'round',round:round.id})
 }
 if (w.pendingRound?.token === pending.token) delete w.pendingRound
 w.updatedAt=Date.now()
}

async function queueImages(w:Session,count:number,source:'ai'|'manual',r=w.recipe,version=w.current,review=''){
 const plan = versionOf(w, version)?.plan
 if (source !== 'ai' || !plan) syncCharacterLora(r)
 const flow=r.workflowId ? Object.values(flowModes).find(f=>f.id===r.workflowId) : flowModes[r.workflow]
 if (r.workflowId && !flow && !(source==='ai' && plan)) throw Error(extraText.value.store.workflowRemoved)
 const s=r.settings[r.model],cast=castOf(r)
 if (cast.some(id => !row(id))) throw Error(extraText.value.store.characterRemoved)
 let char=await outputOwner(cast)
 if(!r.positive.trim())throw Error(extraText.value.store.positiveRequired)
 if(!Number.isInteger(count)||count<1||count>128)throw Error(extraText.value.store.roundLimit)
 const baseModel=backendModel[r.model]
 const base:any={baseModel,mode:s.mode,width:s.width,height:s.height,steps:s.steps,cfg:s.cfg,sampler:s.sampler,scheduler:s.scheduler,negative:usesNegative(r)?r.negative:'',denoise:s.denoise,guidance:s.guidance,reference_strength:s.referenceStrength,workflowId:flow?.id,workflowLabel:r.workflow,batch:1}
 if(source==='ai' && plan){
   if (plan.graph?.error || (plan.workflowId && !plan.graph?.sha256)) throw Error(extraText.value.store.planWorkflowUnknown)
   base.workflowId=plan.workflowId;base.planWorkflowHash=plan.graph?.sha256;base.frozenPlan=true
 }
 if(r.model==='krea'&&s.stage2)base.refinement=refinementOf(s)
 if(usesNag(r))base.negativeStrength=s.negativeStrength??NAG_STRENGTH
 if(r.model==='checkpoint')Object.assign(base,checkpointParams(r))
 base.loras=s.loras.map(l=>({name:proposalFile(l),enabled:l.on,strength:l.weight,clipStrength:l.clip,...(l.extendWorkflow || l.fromCharacter ? {extendWorkflow: true} : {})}))
 for (const omitted of s.omittedDefaults ?? []) {
   if (cast.includes(omitted.character) && !s.loras.some(l => sameLora(l.name, omitted.name)))
     base.loras.push({name:omitted.name, enabled:false})
 }
 // 上傳圖片、排入之前先檢查：缺必要的圖、模型不支援的生成方式或輸入、超出範圍的數值都在這裡擋下。
 // 後端排程用同一套規則再檢查一次（backend/generation_check.py）。
 const blocked=blocking(recipeIssues(r))
 if(blocked) throw Error(issueText.value(blocked))
 // 來源圖與角色參考圖要掛在一位角色名下；沒有指定角色時用「自由創作」那一格，和這一輪的產出歸屬相同
 if(!char && generationSlots(r).some(key=>(key==='source'||key==='character')&&r.images[key])) char=await desk('generalRecord')
 for(const key of generationSlots(r)){const im=r.images[key];if(!im)continue
 const url=im.url||photo(im.seed)||'',ref=url.includes('/api/artworks/')?new URL(url,location.origin).searchParams.get('name'):null
 // 圖生圖以來源圖的原尺寸編碼：帶上模型的尺寸上限，後端在超過時先縮小一份
 const id=await desk('slot',{slot:key,id:ref?'':url.split('/').pop()?.split('?')[0],ref,name:im.label,character:char,...(key==='source'?{maxSize:modelDefOf(r).maxSize}:{})})
 if(key==='source'||key==='character'){base.reference=id;base.referenceCharacter=owner(id)||char}else base[key]=id
 if(key==='pose')base.poseDenoise=im.strength
 }
 const variants=source==='manual'&&r.variants.length?r.variants.flatMap(v=>Array(Math.max(1,v.count)*r.batch).fill(v.text)):Array(count).fill('')
 const items=variants.map((text,i)=>({...base,prompt:[r.positive,text].filter(Boolean).join(', '),seed:seedOf(r)<0?-1:seedOf(r)+i}))
 const round:Round={id:nextUid(),no:w.rounds.length+1,version,source,model:modelDefOf(r).name,width:s.width,height:s.height,feedback:{open:false,reasons:[],note:'',sent:false},images:[],reviewRequest:review}
 const pending: PendingRound = {token:crypto.randomUUID(), character:char, items, round}
 if(source==='ai') {
   w.pendingRound=pending
   await nextTick()
   await flushStudioChanges()
 }
 await finishSubmission(w,pending)

}
function simulate(w: Session, round: Round) {
  const started = Date.now()
  const plan = round.images.map((_, i) => ({ delay: Math.min(i * 420, 2600), duration: 1900 + Math.random() * 900 }))
  const timer = window.setInterval(() => {
    const now = Date.now() - started
    round.images.forEach((image, i) => {
      if (image.done) return
      image.progress = Math.min(1, Math.max(0, (now - plan[i].delay) / plan[i].duration))
      if (image.progress >= 1) image.done = true
    })
    if (round.images.every((image) => image.done)) {
      window.clearInterval(timer)
      // 最新的一輪跑完就把回饋列打開，等使用者說哪裡不滿意
      if (w.rounds[w.rounds.length - 1]?.id === round.id) round.feedback.open = true
    }
  }, 90)
}

/* ---------- 對話 ---------- */
const assistantOf = (w: Session) => state.assistants.find((a) => a.id === w.assistant && (live||a.connected)) ?? state.assistants.find((a) => a.connected) ?? state.assistants[0]
const activeAssistant = computed(() => assistantOf(ws.value))

export type SwapOutfit = 'reference' | 'character' | 'gallery'

interface SendOptions {
  deepReview?: boolean
  delegatePlan?: boolean
  characterId?: string
  reviewOnly?: boolean
  swapOutfit?: SwapOutfit
  galleryOutfit?: SlotImage
  intent?: Intent
  batch?: number
  attach?: SlotImage[]
  feedback?: { round: Round; reasons: ReasonKey[]; note: string }
}

/** 把使用者的訊息放進對話，並整理出要交給助手的內容 */
function pushUser(w: Session, message: string, options: SendOptions, recipe=w.recipe): AssistantRequest {
  const t = text.value
  const feedback = options.feedback ?? null
  const disliked = feedback ? feedback.round.images.map((image, i) => (image.verdict === 'dislike' ? i + 1 : 0)).filter(Boolean) : []

  w.items.push({
    id: itemId++,
    kind: 'user',
    text: message,
    chips: feedback ? feedback.reasons.map((reason) => t.round.reasons[reason]) : [],
    target: feedback ? `${t.round.title(feedback.round.no)}・${disliked.length ? t.round.target.images(disliked.join('、')) : t.round.target.round}` : '',
    attach: options.attach ?? [],
  })
  w.updatedAt = clock()

  if (!live) saveManualVersion(w)

  return {
    assistant: assistantOf(w),
    character: generationCharacter(recipe.characterId, recipe.castOutfits),
    cast: castOf(recipe).slice(recipe.characterId ? 1 : 0).flatMap((id) => generationCharacter(id, recipe.castOutfits) ?? []),
    workflow: recipe.workflow,
    model: modelDefOf(recipe),
    styleRef: recipe.images.style,
    poseRef: recipe.images.pose,
    sourceRef: generationSlots(recipe).includes('source') ? recipe.images.source : null,
    attach: options.attach ?? [],
    history: w.items,
    previous: versionOf(w, w.current),
    message,
    feedback,
    intent: options.intent ?? null,
    batch: options.batch ?? 8,
  }
}

/** 助手回覆之後：新的提示詞記成一版並套用，需要的話直接送出生成 */
function deliver(w: Session, request: AssistantRequest, instant = false) {
  const reply = askAssistant(request, w)
  let version: PromptVersion | null = null
  if (reply.draft) {
    version = addVersion(w, request.assistant.id, reply.draft.positive, reply.draft.negative, reply.draft.params, reply.draft.note)
    adopt(w, version.id)
  }
  w.items.push({ id: itemId++, kind: 'ai', assistant: request.assistant.id, text: reply.text, version: version?.id ?? null })
  w.thinking = false
  w.updatedAt = clock()
  if (reply.generate) submitRound(w, reply.generate, 'ai', instant)
}

const copyRecipe = (r: Recipe): Recipe => JSON.parse(JSON.stringify(r))
const latestPlan = (w: Session) => w.versions.find(v=>v.id===w.focusPlan && v.plan) ?? [...w.versions].reverse().find(v=>v.plan)

function imageInput(im: SlotImage | null | undefined, label: string) {
  if (!im) return null
  if (im.annotated) label = `修改位置標記（筆跡與文字指出修改範圍，請勿畫入成品） · ${label}`
  const url = im.url || photo(im.seed) || ''
  if (im.artworkId) return {ref: im.artworkId, label}
  if (url.includes('/api/artworks/')) return {ref: new URL(url, location.origin).searchParams.get('name'), label}
  if (url.startsWith('/files/')) return {id: decodeURIComponent(url.slice(7).split('?')[0]), label}
  return null
}

async function generatePlan(w: Session, v: PromptVersion, count: number, review='') {
  if (submitting.has(w.id)) return
  if (!Number.isInteger(count) || count<1 || count>128) throw Error(extraText.value.store.roundRange)
  if (v.loraReview?.status === 'pending') throw Error(extraText.value.store.loraPending)
  submitting.add(w.id)
  try {
    if (w.pendingRound) {
      if (w.pendingRound.round.version !== v.id || w.pendingRound.items.length !== count) throw Error(extraText.value.store.pendingRound)
      await finishSubmission(w,w.pendingRound)
      return
    }
    saveManualVersion(w)
    adopt(w,v.id)
    await queueImages(w,count,'ai',copyRecipe(w.recipe),v.id,review || v.plan?.review)
  } finally { submitting.delete(w.id) }
}

function recoverSubmission(w: Session) {
  if (!w.pendingRound || submitting.has(w.id)) return
  submitting.add(w.id)
  void finishSubmission(w,w.pendingRound).catch(fail).finally(() => submitting.delete(w.id))
}

function send(w: Session, message: string, options: SendOptions = {}) {
  if (w.thinking) return
  if (options.delegatePlan) message = [message.trim(), text.value.delegate.request].filter(Boolean).join('\n')
  const baseline = JSON.stringify(w.recipe)
  const recipe = copyRecipe(w.recipe)
  if (options.characterId) recipe.characterId = options.characterId
  if (options.swapOutfit) recipe.images.outfit = options.swapOutfit === 'gallery' ? options.galleryOutfit ?? null : null
  const attached = !options.swapOutfit ? options.attach?.find(a => a.artworkId || a.sourceArtworkId) : undefined
  const artworkId = attached?.artworkId || attached?.sourceArtworkId
  if (artworkId) w.referenceArt=artworkId
  const art = refs.state.arts.find(a => a.id === (artworkId || (!recipe.images.style && w.referenceArt)))
  if (art?.meta) {
    if (!w.items.length && recipe.intent !== 'edit') applyDraft(recipe, artworkDraft(art))
    recipe.images.style = artworkImage(art)
  }
  const sourceId = recipe.images.style?.artworkId
  const original = sourceId ? refs.state.arts.find(a => a.id === sourceId) : undefined
  if (original && !options.swapOutfit) {
    const instruction = message.includes(endReference) ? message.split(endReference).pop()! : message
    const compact = (v: string) => v.normalize('NFKC').toLowerCase().replace(/[\s·・．.\-－]/g, '')
    const named = characters.state.characters.filter(c => c.name && compact(instruction).includes(compact(c.name)))
    // 多人場景不改出場角色：只在單人（或尚未選角色）時依訊息裡的角色名換人
    if (named.length === 1 && castOf(recipe).length <= 1) recipe.characterId = named[0].id
  }
  if (live) syncCharacterLora(recipe)
  const swapRecipe = options.swapOutfit ? recipe : undefined
  const referenceDiscussion = w.referencePreset && !swapRecipe && !options.feedback && !options.reviewOnly
    ? { preset: w.referencePreset, stage: options.delegatePlan ? 'expand' : 'discuss' }
    : undefined
  const request = pushUser(w, message, options, recipe)
  if(live){
    w.thinking=true
    void (async()=>{
      try{
       const cfg=request.assistant
       const command = !options.delegatePlan && !referenceDiscussion && !options.swapOutfit && !options.feedback && !options.attach?.length ? generationCommand(message) : null
       const prior = latestPlan(w)
       const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(baseline))
       const baseSignature = Array.from(new Uint8Array(hash), byte=>byte.toString(16).padStart(2,'0')).join('')
       if (prior?.plan?.baseSignature===baseSignature && !attached && !swapRecipe && prior.id!==w.current && !options.feedback) {
         const characterId = recipe.characterId
         Object.assign(recipe, copyRecipe(prior.plan.recipe))
         if (characterId !== w.recipe.characterId) recipe.characterId=characterId
         request.character=generationCharacter(recipe.characterId, recipe.castOutfits)
         request.cast=castOf(recipe).slice(recipe.characterId ? 1 : 0).flatMap(id=>generationCharacter(id, recipe.castOutfits) ?? [])
         request.styleRef=recipe.images.style
         request.poseRef=recipe.images.pose
         request.sourceRef=generationSlots(recipe).includes('source') ? recipe.images.source : null
         request.model=modelDefOf(recipe)
         request.workflow=recipe.workflow
       }
       if (command) {
         if (!prior) {
           w.items.push({id:itemId++,kind:'ai',assistant:cfg.id,text:extraText.value.store.noPlan,version:null})
         } else if (w.awaitingChoice) {
           w.items.push({id:itemId++,kind:'ai',assistant:cfg.id,text:extraText.value.store.pickPlan,version:null})
         } else if (prior.id !== w.current && (prior.plan?.baseSignature !== baseSignature || (w.current !== null && w.current > prior.id))) {
           w.items.push({id:itemId++,kind:'ai',assistant:cfg.id,text:extraText.value.store.recipeDiffers,version:null})
         } else {
           await generatePlan(w,prior,command.count,command.review)
         }
         return
       }
       if(!cfg.connected)throw Error(extraText.value.store.assistantNotConnected)
       const images = [
         ...(!swapRecipe ? request.attach.filter(im=>im.annotated).map(im=>imageInput(im,im.label)) : []),
         imageInput(request.styleRef,'風格／參考原圖'), imageInput(request.poseRef,'姿勢參考'),
         imageInput(request.sourceRef,'來源圖'), imageInput(recipe.images.outfit,'服裝參考'),
         imageInput(recipe.images.character,'角色參考'), ...request.attach.map(im=>imageInput(im,im.label))
       ].filter(im=>!!im)
       const selectedArtId = recipe.images.style?.artworkId
       const selectedArt = refs.state.arts.find(a => a.id === selectedArtId)
       const referenceArtwork = selectedArt?.meta ? {id:selectedArt.id,file:selectedArt.file,positive:selectedArt.meta.positive,negative:selectedArt.meta.negative} : undefined
       if (!w.originalArtwork) {
         const earliestId = w.versions.find(v=>v.plan?.recipe.images.style?.artworkId)?.plan?.recipe.images.style?.artworkId
         const earliest = refs.state.arts.find(a=>a.id === (earliestId || selectedArtId))
         if (earliest?.meta) w.originalArtwork={id:earliest.id,file:earliest.file,positive:earliest.meta.positive,negative:earliest.meta.negative}
       }
       const libraryOutfit = options.swapOutfit === 'gallery' && options.galleryOutfit
         ? imageInput(options.galleryOutfit, '服裝庫參考 · ' + options.galleryOutfit.label) : null
       if (swapRecipe) {
         if (!original || images[0]?.ref !== original.id) throw Error(extraText.value.store.referenceMissing)
         images.splice(1)
         const portrait = request.character && photo(request.character.art)
         if (portrait?.startsWith('/files/')) images.push({id:portrait.slice(7),label:'角色肖像'})
         if (options.swapOutfit === 'gallery') {
           if (!libraryOutfit?.id) throw Error(extraText.value.store.outfitMissing)
           images.push(libraryOutfit)
         }
         for (const attachment of request.attach) {
           const input = imageInput(attachment, attachment.label)
           if (input) images.push(input)
         }
       }
       const targetRound = options.feedback?.round
       const evidenceVersion = targetRound ? versionOf(w,targetRound.version) : prior
       const source = evidenceVersion?.plan?.recipe.images.style
       const priorImage = imageInput(source,'該方案的參考原圖')
       if (priorImage && !swapRecipe) images.push(priorImage)
       if (!swapRecipe && w.originalArtwork && w.originalArtwork.id!==selectedArtId) images.push({ref:w.originalArtwork.id,label:'對話帶入的原稿'})
       if (targetRound) {
         const marked = targetRound.images.filter(im=>im.verdict==='dislike')
         for (const im of marked.length ? marked : targetRound.images) {
           if (im.done && row(im.id)) images.push({id:im.id,label:`第${targetRound.no}輪 第${targetRound.images.indexOf(im)+1}張成品`})
         }
       }
       const uniqueImages = images.filter((v,i) => images.findIndex(other => other.ref===v.ref && other.id===v.id)===i)
       // 助手可以用標籤指定哪一張圖當來源圖：記下每個標籤對應的圖
       const labelled = new Map<string, SlotImage>()
       for (const [im, label] of [[request.styleRef,'風格／參考原圖'],[request.poseRef,'姿勢參考'],[recipe.images.outfit,'服裝參考'],[recipe.images.character,'角色參考'],
         ...request.attach.map(im => [im, im.label] as const)] as [SlotImage | null | undefined, string][]) if (im && !labelled.has(label)) labelled.set(label, im)
       let workflowId = recipe.workflowId || flowModes[recipe.workflow]?.id
       const brief = w.brief
       const reply=await desk('assistant',{assistant:cfg,context:{...request,protocol:'studio-chat-v1',assistant:cfg.name,
         history:request.history.slice(-24),previous:request.previous && {positive:request.previous.positive,negative:request.previous.negative,note:request.previous.note},
         brief,latestPlan:prior && {version:prior.id,positive:prior.positive,negative:prior.negative,note:prior.note,params:prior.params,wardrobe:prior.plan?.wardrobe},
         originalArtwork:w.originalArtwork, referenceDiscussion, delegatePlan:options.delegatePlan, deepReview:options.deepReview === true,
         turnAttachments:request.attach.flatMap(im => { const input = imageInput(im, im.label); return input ? [input] : [] }),
         initialRecipe:w.versions[0]?.author==='manual' ? {positive:w.versions[0].positive,negative:w.versions[0].negative} : undefined,
         current:{...paramsOf(recipe),positive:recipe.positive,negative:recipe.negative,usesNegative:usesNegative(recipe),mode:recipe.settings[recipe.model].mode},
         // 後端依模型附上能力摘要（生成方式、需要的圖、數值範圍、提示詞寫法）；purpose 是使用者選的用途與配方目前的手段
         baseModel:backendModel[recipe.model],...(recipe.model==='checkpoint'?checkpointParams(recipe):{}),
         purpose:{intent:recipe.intent,mode:recipe.settings[recipe.model].mode,fidelity:fidelityOf(recipe)??undefined,denoise:recipe.settings[recipe.model].denoise,referenceStrength:recipe.settings[recipe.model].referenceStrength},
         referenceArtwork, builtinCatalog:Object.values(MODELS).filter(model=>model.id!=='checkpoint'||recipe.model==='checkpoint').flatMap(model=>model.modes.map(mode=>model.id+':'+mode)), selectedWorkflow:workflowId, workflowCatalog:Object.fromEntries(Object.entries(flowModes).map(([label,flow])=>[label,flow.id])),
         attachmentIndex:w.items.flatMap(item=>item.kind==='user' ? item.attach.flatMap((im,index)=>{
           const input=imageInput(im,im.label);return input ? [{...input,key:item.id+'-'+index}]:[]
         }) : []),
         generationInputs:generationSlots(recipe).filter(key=>recipe.images[key]).map(key=>({slot:key,label:recipe.images[key]!.label})),
         reviewRound:targetRound?.no, roundIndex:w.rounds.flatMap(r=>r.images.map((im,i)=>({round:r.no,number:i+1,job:im.jobId,status:im.jobStatus,version:r.version,
           original:imageInput(versionOf(w,r.version)?.plan?.recipe.images.style,'本輪參考原圖')}))),
         availableLoras:swapRecipe ? [] : availableLoras(MODELS[recipe.model].loraBase, modelFamilyOf(recipe)),
         characterSwap:options.swapOutfit ? {wardrobe:options.swapOutfit, outfitImageId:libraryOutfit?.id}:undefined},images:uniqueImages})
       if (w.id !== DRAFT_ID && !state.sessions.some(session=>session.id===w.id)) return
       if (reply.brief) w.brief=reply.brief
       if (reply.kind==='answer' || options.reviewOnly) {
         if (reply.needsChoice) w.awaitingChoice=true
         w.items.push({id:itemId++,kind:'ai',assistant:cfg.id,text:reply.note,version:null})
         return
       }
       if (swapRecipe && (reply.builtin || (reply.workflowId && reply.workflowId!==workflowId))) throw Error(extraText.value.store.swapWorkflowLocked)
       if (reply.builtin) {
         const [model,mode]=String(reply.builtin).split(':') as [ModelId,GenMode]
         // 已下載的模型要先由使用者選好檔案；助手只能在同一個檔案上換生成方式
         if (!MODELS[model]?.modes.includes(mode) || (model==='checkpoint' && recipe.model!=='checkpoint')) throw Error(extraText.value.store.builtinModeUnavailable)
         recipe.workflow=''
         delete recipe.workflowId
         recipe.model=model
         recipe.settings[model].mode=mode
         workflowId=undefined
       }
       const notes: PlanNote[] = []
       if (reply.reissued) notes.push({code:'reissued'})
       if (reply.workflowId && reply.workflowId !== workflowId) {
         const label = Object.keys(flowModes).find(name=>flowModes[name].id===reply.workflowId)
         if (!label) throw Error(extraText.value.store.planWorkflowUnavailable)
         setWorkflow(label,recipe)
         workflowId=reply.workflowId
         // 換工作流會連 LoRA 清單與採樣設定一起換成範本的值，讓使用者知道
         notes.push({code:'workflow-switched'})
       }
       if (reply.workflowId || reply.builtin) syncCharacterLora(recipe)
       const cloneImage = (im: SlotImage, key: SlotKey): SlotImage => ({...JSON.parse(JSON.stringify(im)), strength: SLOT_STRENGTH[key]})
       const canSource = () => generationSlots(recipe).includes('source')
       // 舊欄位：等同指定風格參考圖當來源圖。模型支援圖生圖才套用，不支援就照文生圖
       if (recipe.intent !== 'edit' && reply.useStyleAsSource && recipe.images.style && inputSlots(backendModel[recipe.model], 'img2img').includes('source')) {
         if (!canSource()) setMode('img2img', recipe)
         recipe.images.source = cloneImage(recipe.images.style, 'source')
       }
       // 助手用圖片標籤指定來源圖：生成方式真的會用到來源圖才放進去
       const picked = !swapRecipe && typeof reply.inputs?.source === 'string' ? labelled.get(reply.inputs.source) : undefined
       if (picked && canSource() && recipe.intent !== 'edit') recipe.images.source = cloneImage(picked, 'source')
       // 助手自己選了需要圖的生成方式卻沒給圖：退回文生圖，不留一份不能生成的方案
       if (reply.builtin && recipeIssues(recipe).some(issue => issue.code === 'input-missing')) {
         notes.push({code:'mode-fallback', value: recipe.settings[recipe.model].mode})
         setMode('text', recipe)
       }
       if (!recipe.intent && reply.intent) recipe.intent = reply.intent
       const proposed = swapRecipe ? {items: [], dropped: 0} : validatedSuggestions(reply.loraSuggestions ?? [], recipe)
       const suggestions = proposed.items
       if (proposed.dropped) notes.push({code:'loras-dropped', value: proposed.dropped})
       if (!swapRecipe && Number.isSafeInteger(reply.params?.seed) && reply.params.seed >= -1) recipe.seed=reply.params.seed
       const params=paramsOf(recipe)
       if (!swapRecipe) for(const k of ['steps','cfg','width','height'] as const){const n=reply.params?.[k];if(Number.isFinite(n))params[k]=n}
       // 重繪幅度與參考強度：使用者要求更像或更不像原圖時由助手調整
       if (!swapRecipe) {
         const tune = recipe.settings[recipe.model]
         if (Number.isFinite(reply.params?.denoise)) tune.denoise = reply.params.denoise
         if (Number.isFinite(reply.params?.referenceStrength)) tune.referenceStrength = reply.params.referenceStrength
       }
       const v=addVersion(w,cfg.id,splitTags(reply.positive),splitTags(reply.negative),params,reply.note)
       recipe.positive=reply.positive
       recipe.negative=reply.negative
       Object.assign(recipe.settings[recipe.model],{steps:params.steps,cfg:params.cfg,width:params.width,height:params.height})
       for (const slot of Object.values(recipe.images)) {
         if (slot && !slot.url) slot.url=slot.artworkId ? externalUrl(slot.artworkId) : photo(slot.seed)
       }
       const graph = reply.graph && {inputs:reply.graph.inputs,sha256:reply.graph.sha256,error:reply.graph.error}
       v.plan={recipe,notes:notes.length ? notes : undefined,baseSignature,workflowId,graph,direction:reply.direction ?? undefined,wardrobe:options.swapOutfit ?? (prior?.plan?.baseSignature===baseSignature ? prior?.plan?.wardrobe : undefined),review:reply.reviewRequested ? message : undefined}
       w.awaitingChoice=false
       w.focusPlan=v.id
       if (referenceDiscussion || swapRecipe) delete w.referencePreset
       v.characterId=recipe.characterId
       v.usesNegative=usesNegative(recipe)
       if (suggestions.length) {
         const items = suggestions.map(item => {
           const old = params.loraStack?.find(l => proposalFile(l) === item.file)
           return {...item, previous: old && {on: old.on, strength: old.weight, clip: old.clip}}
         })
         v.loraReview = {items, status: 'pending'}
       }
       w.items.push({id:itemId++,kind:'ai',assistant:cfg.id,text:reply.note,version:v.id})
      }catch(e){w.items.push({id:itemId++,kind:'ai',assistant:request.assistant.id,text:String(e),version:null});fail(e)}
      finally{w.thinking=false;w.updatedAt=Date.now()}
    })()
    return
  }
  w.thinking = true
  window.setTimeout(
    () => {
      // 這場對話在等回覆的時候被刪掉了，回覆就不要了
      if (w.id !== DRAFT_ID && !state.sessions.some((session) => session.id === w.id)) return
      deliver(w, request)
      // The user chooses the image count on the proposal.
    },
    1000 + Math.random() * 500,
  )
}

/* ---------- 模型、工作流、LoRA ---------- */

/** 手動換了模型或模式之後，工作流跟著換成對得上的（原本就對得上就不動；同名的取最新版本） */
function syncWorkflow(recipe: Recipe) {
  const wantReference = recipe.model === 'anima' && recipe.settings.anima.mode === 'reference'
  const fits = (label: string) => {
    const target = modelOfWorkflow(label)
    // 認成某個已下載模型的工作流，只配同一個檔案
    return target.model === recipe.model && (target.mode === 'reference') === wantReference && (recipe.model !== 'checkpoint' || target.checkpoint === recipe.settings.checkpoint?.checkpoint)
  }
  if(live){if(recipe.workflow && !fits(recipe.workflow)){recipe.workflow="";delete recipe.workflowId}return}
  if (fits(recipe.workflow)) return
  const match = workflowLabels().reverse().find(fits)
  if (match) recipe.workflow = match
}

function setModel(model: ModelId, recipe: Recipe = ws.value.recipe) {
  if (model === 'checkpoint') ensureCheckpointSettings(recipe)
  recipe.model = model
  syncWorkflow(recipe)
  fillDefaultNegative(recipe)
}

function setMode(mode: GenMode, recipe: Recipe = ws.value.recipe) {
  recipe.settings[recipe.model].mode = mode
  syncWorkflow(recipe)
}

function setWorkflow(label: string, recipe: Recipe = ws.value.recipe) {
  if(live && !label){recipe.workflow="";delete recipe.workflowId;return}
  const target = modelOfWorkflow(label, recipe)
  recipe.workflow = label
  if (live) recipe.workflowId = flowModes[label]?.id
  // 認成已下載模型的工作流：先換到那個檔案（家族的建議值），再由下面套上工作流範本的值
  const file = target.model === 'checkpoint' ? findCheckpoint(target.checkpoint) : undefined
  if (file && file.id !== recipe.settings.checkpoint?.checkpoint) selectCheckpoint(file, recipe)
  if (target.model === 'checkpoint') ensureCheckpointSettings(recipe)
  if(live && flowModes[label]){const p=flowModes[label].params;recipe.positive=p.positive||recipe.positive;recipe.negative=p.negative||recipe.negative
   const st=recipe.settings[target.model];for(const k of ['cfg','steps','width','height','sampler','scheduler'] as const)if(p[k])Object.assign(st,{[k]:p[k]})
   st.loras=MODELS[target.model].loraBase?p.loras.map((l:any)=>({uid:nextUid(),name:l.name,on:true,weight:l.weight??1,clip:l.clip??1})):[];st.mode=target.mode
  }
  recipe.model = target.model
  const s = recipe.settings[target.model]
  if (target.model === 'anima') {
    // 參考圖工作流切到參考圖模式；其他工作流不動圖生圖、重繪的選擇
    if (target.mode === 'reference') s.mode = 'reference'
    else if (s.mode === 'reference') s.mode = 'text'
  }
  if (target.model === 'krea') {
    s.stage2 = target.stage2
    delete s.refinement
  }
  fillDefaultNegative(recipe)
}

function addLora(name: string, weight: number, clip: number, model?: ModelId, recipe: Recipe = ws.value.recipe) {
  const list = recipe.settings[model ?? recipe.model].loras
  const target = recipe.settings[model ?? recipe.model]
  if (target.omittedDefault && sameLora(target.omittedDefault.name, name)) delete target.omittedDefault
  if (target.omittedDefaults) target.omittedDefaults = target.omittedDefaults.filter(o => !sameLora(o.name, name))
  const existing = list.find((l) => sameLora(l.name,name))
  if (existing) Object.assign(existing, { on: true, weight, clip })
  else list.push({ uid: nextUid(), name, on: true, weight, clip })
}

/* ---------- 對話紀錄 ---------- */
const cloneImage = (image: SlotImage | null) => (image ? { ...image, tags: [...image.tags] } : null)

/** 一場對話目前的設定（設定視窗用；圖是複本，改了要按套用才算數） */
function setupOf(w: Session): SessionSetup {
  const images = w.recipe.images
  return { kind: w.kind, characterId: w.recipe.characterId, castIds: castOf(w.recipe).slice(w.recipe.characterId ? 1 : 0), castOutfits: { ...w.recipe.castOutfits }, workflow: w.recipe.workflow, style: cloneImage(images.style), pose: cloneImage(images.pose), outfit: cloneImage(images.outfit), source: cloneImage(images.source), assistant: assistantOf(w).id }
}

/** 設定視窗裡選的用途：套用設定之後再設定用途，或像「局部重繪」一樣直接切到 Anima 局部重繪 */
export interface PreviewPurpose {
  intent?: IntentId
  detail?: keyof typeof INTENT_DENOISE
  inpaint?: boolean
}

/** 套用設定之後配方會是什麼樣子（不動原本的配方）；設定視窗用它在確認前標出每張圖的用途與生成方式 */
function previewSetup(w: Session, setup: SessionSetup, purpose: PreviewPurpose = {}): Recipe {
  const copy = { recipe: JSON.parse(JSON.stringify(w.recipe)) as Recipe, kind: w.kind, assistant: w.assistant } as Session
  applySetup(copy, setup)
  if (purpose.inpaint) {
    setModel('anima', copy.recipe)
    setMode('inpaint', copy.recipe)
  } else if (purpose.intent) applyIntent(copy.recipe, purpose.intent, purpose.detail)
  return copy.recipe
}

function applySetup(w: Session, setup: SessionSetup) {
  const recipe = w.recipe
  // 主角空著但有其他角色時，第一位補上主角
  const cast = castOf({ characterId: setup.characterId, castIds: setup.castIds })
  const changedWorkflow = setup.workflowChosen || (setup.workflow && setup.workflow !== recipe.workflow)
  recipe.images.style = setup.style
  recipe.images.pose = setup.pose
  if (setup.outfit !== undefined) recipe.images.outfit = setup.outfit
  if (setup.kind === 'edit') {
    // 拿既有的圖修改：來源圖接到圖生圖
    recipe.images.source = setup.source
    if (setup.source) {
      const image = setup.source
      const key = image.url || image.recordId || image.artworkId || image.from + ':' + image.seed
      if (key !== recipe.editSourceKey && !recipe.editWorkflowOverride) {
        const art = image.artworkId && refs.state.arts.find(a => a.id === image.artworkId)
        const id = image.recordId ?? image.url?.match(/^\/files\/([^?]+)/)?.[1]
        const draft = id ? outputDraft(id) : art && art.meta ? artworkDraft(art) : undefined
        const unknownGraph = art && art.meta && (art.meta.hasApi || art.meta.hasCanvas) && !draft?.workflow
        const unknownModel = art && art.meta && draft && !draft.checkpoint && !draft.workflow && !/anima|krea|moss/i.test(draft.model)
        recipe.editSourceWorkflowMissing = !!(unknownGraph || unknownModel)
        const sourceId = draft?.outputId ?? draft?.artworkId
        if (draft && !unknownModel && recipe.sourceRecipeId !== sourceId) applyDraft(recipe, draft)
      }
      if (key !== recipe.editSourceKey || w.kind !== 'edit') recipe.settings[recipe.model].mode = 'img2img'
      recipe.editSourceKey = key
    }
  } else if (setup.source !== undefined) {
    // 其他工作內容：生成方式需要來源圖時，設定視窗也會出現這一格，照視窗裡的選擇寫回（不改生成方式）
    recipe.images.source = setup.source
  }
  if (changedWorkflow) {
    setWorkflow(setup.workflow, recipe)
    recipe.editWorkflowOverride = true
    if (setup.kind === 'edit' && setup.source && recipe.settings[recipe.model].mode !== 'inpaint') recipe.settings[recipe.model].mode = 'img2img'
  }
  setRecipeCast(recipe, cast, setup.castOutfits)
  w.kind = setup.kind
  w.assistant = setup.assistant
}

/** 第一句話當標題，太長就截掉 */
function titleFrom(message: string) {
  const line = message.trim().split('\n')[0]
  return line.length > 26 ? `${line.slice(0, 26)}…` : line
}

/** 建立一場對話：配方從草稿複製一份（帶入的參數、手動調過的內容會跟著過去），再套上設定 */
function createSession(setup: SessionSetup, message: string) {
  const session = blankSession(`s${nextUid()}`, setup.kind, setup.assistant)
  // 從參考資源帶入的原圖：以原圖檔名當標題，原稿與參考也跟著這一場
  session.title = state.draft.title || titleFrom(message)
  if (state.draft.originalArtwork) session.originalArtwork = { ...state.draft.originalArtwork }
  if (state.draft.referenceArt) session.referenceArt = state.draft.referenceArt
  session.recipe = JSON.parse(JSON.stringify(state.draft.recipe)) as Recipe
  state.sessions.unshift(session)
  const created = state.sessions[0]
  applySetup(created, setup)
  return created
}

/** 草稿從別的功能帶入的內容（參考原圖、標題）一起清掉 */
function clearDraftCarry() {
  state.draft.kind = 'text'
  state.draft.title = ''
  delete state.draft.originalArtwork
  delete state.draft.referenceArt
  delete state.draft.referencePreset
}

function resetDraft() {
  const fresh = initialRecipe()
  // 選填欄位（例如多人場景的 castIds、工作流 ID）不在初始配方裡，Object.assign 蓋不掉，要另外清掉
  for (const key of Object.keys(state.draft.recipe) as (keyof Recipe)[]) if (!(key in fresh)) delete state.draft.recipe[key]
  Object.assign(state.draft.recipe, fresh)
  clearDraftCarry()
  if (state.carried?.target === DRAFT_ID) state.carried = null
}

/* ---------- 帶入 ---------- */
const snapshot = (w: Session) => JSON.stringify({ recipe: w.recipe, current: w.current })

function fitSize(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  const round = (value: number) => Math.max(128, Math.round((value * scale) / 16) * 16)
  return { width: round(width), height: round(height) }
}

function refinementOf(s: ModelSettings) {
  return { width: s.width, height: s.height, steps: s.steps, denoise: s.denoise, ...s.refinement }
}

function applyDraft(recipe: Recipe, draft: GenerateDraft): CarriedPart {
  recipe.sourceRecipeId = draft.outputId ?? draft.artworkId
  // 原圖的模型就是已安裝的 checkpoint：直接用它，採樣設定與 LoRA 照原圖、依它的家族判斷；否則照舊對應到內建模型
  const installed = draft.checkpoint ? findCheckpoint(draft.checkpoint) : undefined
  if (installed) selectCheckpoint(installed, recipe)
  const model = installed || draft.baseModel === 'checkpoint' ? 'checkpoint' : modelOfName(draft.model)
  if (model === 'checkpoint') {
    const st = ensureCheckpointSettings(recipe)
    if (!installed && draft.checkpoint) {
      Object.assign(st, defaultSettings('checkpoint'), { checkpoint: draft.checkpoint, checkpointName: draft.checkpoint, family: 'unknown', variant: null })
    }
    if (draft.clipSkip != null) st.clipSkip = draft.clipSkip
  }
  const s = recipe.settings[model]
  recipe.model = model
  const def = modelDefOf(recipe)
  Object.assign(s, { steps: draft.steps, cfg: draft.cfg, sampler: draft.sampler, scheduler: draft.scheduler, ...fitSize(draft.width, draft.height, def.maxSize) })
  s.loras = def.loraBase ? draft.loras.map((l) => ({ uid: nextUid(), name: l.name, on: l.enabled !== false, weight: l.weight, clip: l.clip, extendWorkflow: l.extendWorkflow })) : []
  // 原圖的模型換成工作站的模型後，它的 LoRA 不一定還能用：不能用的先關掉並留在清單裡，橫條上說明關了幾個
  let lorasOff = 0
  if (!draft.baseModel) for (const lora of s.loras) if (loraProblem(recipe, lora)) { lora.on = false; lorasOff++ }
  // 帶入的只有參數，沒有來源圖：一律從文生圖開始。原圖的 denoise 小於 1 多半是兩段採樣的精修段，
  // 不代表它是圖生圖；要以某張圖為底時，由使用者選來源圖或由方案指定。
  s.mode = 'text'
  // 原圖的重繪幅度小於 1 時照樣帶進來（不切換生成方式），之後使用者自己切到圖生圖時沿用
  if (draft.baseModel ? draft.denoise >= 0 && draft.denoise <= 1 : draft.denoise > 0 && draft.denoise < 1) s.denoise = draft.denoise
  if (draft.negativeStrength != null) s.negativeStrength = draft.negativeStrength
  if (model === 'krea') {
    s.refinement = draft.refinement && { ...draft.refinement }
    s.stage2 = draft.baseModel ? !!draft.refinement : (flowModes[draft.workflow]?.stage2 ?? /雙階段|双阶段|2 段採樣/.test(draft.workflow))
  }
  recipe.workflow = draft.workflowId === null ? '' : draft.workflow
  if (live) {
    recipe.workflowId = draft.workflowId === undefined ? flowModes[draft.workflow]?.id : draft.workflowId ?? undefined
    if (recipe.workflowId) recipe.workflow = Object.keys(flowModes).find(label => flowModes[label].id === recipe.workflowId) ?? draft.workflow
  }
  // 參考作品的中繼資料常把種子記成字串；不轉成數字的話，排入時加上張數序號會變成字串相接
  recipe.seed = seedOf({ seed: draft.seed })
  recipe.positive = draft.positive
  recipe.negative = draft.negative
  if (installed) return { kind: 'params', label: draft.source, checkpoint: def.name, lorasOff: lorasOff || undefined }
  return { kind: 'params', label: draft.source, remapped: draft.model === def.name ? undefined : { from: draft.model, to: def.name }, lorasOff: lorasOff || undefined }
}

/**
 * 消化其他功能帶過來的資料；回傳有沒有帶入東西。
 * 一律開一場新對話：清空草稿、放進帶來的參考圖、參數、工作流、角色或 LoRA，停在新對話畫面，
 * 使用者可以先選快速提示或自己打字，按開始才建立對話。
 */
function consumeHandoff() {
  if (!handoff.generate && !handoff.generateLora && !handoff.generateCharacter && !handoff.generateWorkflow && !handoff.generateInpaint) return false
  const w = state.draft
  const before = snapshot(w)
  const assistant = w.assistant
  resetDraft()
  w.assistant = assistant
  const recipe = w.recipe
  const parts: CarriedPart[] = []

  if (handoff.generate) {
    parts.push(applyDraft(recipe, handoff.generate))
    const artId = handoff.generate.artworkId
    const art = artId && refs.state.arts.find(a => a.id === artId)
    if (art) {
      // 參考資源的原圖：放進風格參考，原稿記在草稿上，開始對話時帶進那一場
      recipe.images.style = artworkImage(art)
      w.originalArtwork = { id: art.id, file: art.file, positive: handoff.generate.positive, negative: handoff.generate.negative }
      // 沒選用途時的預設：用這張圖的風格產圖（文生圖，原圖只給助手看）
      w.recipe.intent = 'style'
      w.title = art.file
    }
  }
  if (handoff.generateWorkflow) {
    setWorkflow(handoff.generateWorkflow, recipe)
    parts.push({ kind: 'workflow', label: handoff.generateWorkflow })
  }
  if (handoff.generateCharacter) {
    const found = characters.find(handoff.generateCharacter)
    if (found) {
      setRecipeCast(recipe, [found.id])
      parts.push({ kind: 'character', label: found.name })
    }
  }
  if (handoff.generateLora) {
    const draft = handoff.generateLora
    // LoRA 要掛在對得上基底的模型；目前的模型不能掛 LoRA 就換過去
    const info = loras.state.loras.find((l) => l.name === draft.name)
    const base = info?.base
    // 不是 Anima、Krea 2 的 LoRA：有同一個家族的已下載模型就改用它；沒有時照舊
    const family = info?.family && info.family !== 'unknown' ? info.family : familyOfBase(base).family
    const fitting = base !== MODELS.krea.loraBase && base !== MODELS.anima.loraBase && family !== 'unknown'
      ? checkpointFiles.find((file) => file.family === family) : undefined
    if (fitting) selectCheckpoint(fitting, recipe)
    const model: ModelId = fitting ? 'checkpoint' : base === MODELS.krea.loraBase ? 'krea' : base === MODELS.anima.loraBase || !MODELS[recipe.model].loraBase ? 'anima' : recipe.model
    if (recipe.model !== model) setModel(model, recipe)
    addLora(draft.name, draft.weight, draft.clip, model, recipe)
    const missing = draft.triggers.filter((trigger) => !splitTags(recipe.positive).some((tag) => tag.toLowerCase() === trigger.toLowerCase()))
    if (missing.length) recipe.positive = joinTags([...missing, ...splitTags(recipe.positive)])
    parts.push({ kind: 'lora', label: draft.name })
  }

  const inpaint = handoff.generateInpaint
  if (inpaint) {
    // 標記轉成的遮罩：直接開手動配方的 Anima 局部重繪，遮罩圖放在來源圖槽，可再用「繪製遮罩」調整
    setModel('anima', recipe)
    setMode('inpaint', recipe)
    const url = imageUrl(inpaint.id)
    recipe.images.source = { hue: 0, seed: thumb(url), ratio: inpaint.ratio, label: inpaint.label, from: 'upload', url, strength: SLOT_STRENGTH.source, tags: [] }
    if (inpaint.characterId && characters.find(inpaint.characterId)) recipe.characterId = inpaint.characterId
    if (inpaint.positive) recipe.positive = inpaint.positive
    if (inpaint.negative) recipe.negative = inpaint.negative
    parts.push({ kind: 'params', label: inpaint.label })
  }

  handoff.generate = null
  handoff.generateLora = null
  handoff.generateCharacter = null
  handoff.generateWorkflow = null
  handoff.generateInpaint = null
  state.activeId = null
  genPrefs.way = inpaint ? 'manual' : 'ai'
  if (!parts.length) return false
  state.carried = { parts, before, target: DRAFT_ID }
  return true
}

function undoCarried() {
  const carried = state.carried
  if (!carried) return
  const w = carried.target === DRAFT_ID ? state.draft : state.sessions.find((session) => session.id === carried.target)
  if (w) {
    const saved = JSON.parse(carried.before) as { recipe: Recipe; current: number | null }
    if (!saved.recipe.castOutfits) delete w.recipe.castOutfits
    Object.assign(w.recipe, saved.recipe)
    w.current = saved.current
    if (w.id === DRAFT_ID) clearDraftCarry()
  }
  state.carried = null
}

/* ---------- 預先放進去的對話紀錄 ---------- */

/**
 * 讓左側欄一開始就有內容：用和實際操作同一套函式把幾場對話「演」一遍
 * （描述 → 提案 → 生成 → 回饋 → 新版本），只是不等計時器。串接後改成讀取保存的對話。
 */
function seedSessions() {
  const HOUR = 3_600_000
  const base = Date.now()
  const at = (hoursAgo: number) => (clock = () => base - hoursAgo * HOUR)
  const fresh = initialRecipe()

  const refImage = (prefix: string, key: SlotKey): SlotImage | null => {
    const art = refs.state.arts.find((a) => a.file.startsWith(prefix))
    return art ? { hue: art.hue, seed: art.seed, ratio: art.width / art.height, label: art.file, from: 'refs', strength: SLOT_STRENGTH[key], tags: splitTags(art.meta?.positive ?? '') } : null
  }

  const open = (hoursAgo: number, setup: Partial<SessionSetup> & Pick<SessionSetup, 'kind'>, message: string) => {
    at(hoursAgo)
    const session = createSession({ characterId: null, workflow: fresh.workflow, style: null, pose: null, source: null, assistant: 'claude', ...setup }, message)
    say(session, message)
    return session
  }
  const say = (session: Session, message: string, options: SendOptions = {}) => deliver(session, pushUser(session, message, options), true)
  const run = (session: Session, count: number, hoursAgo: number) => {
    at(hoursAgo)
    return submitRound(session, count, 'ai', true)
  }
  /** 對某一輪回饋：標出不滿意的圖、選原因、補一句說明 */
  const react = (session: Session, round: Round, hoursAgo: number, reasons: ReasonKey[], note: string, disliked: number[] = []) => {
    at(hoursAgo)
    for (const i of disliked) if (round.images[i]) round.images[i].verdict = 'dislike'
    say(session, note, { feedback: { round, reasons, note } })
    Object.assign(round.feedback, { reasons, note, sent: true, open: false })
  }
  const like = (round: Round, liked: number[], kept: number[] = []) => {
    for (const i of liked) if (round.images[i]) round.images[i].verdict = 'like'
    for (const i of kept) if (round.images[i]) round.images[i].kept = true
  }

  // 指定角色：完整走過兩次回饋
  const a = open(1.6, { kind: 'character', characterId: 'harune' }, '夜市裡回頭微笑，浴衣')
  react(a, run(a, 1, 1.5), 1.4, ['hands', 'dark'], '改成黃昏，手上拿著蘋果糖', [0])
  const a2 = run(a, 4, 1.3)
  like(a2, [1, 2], [1])
  at(1.1)
  say(a, text.value.chat.quick.keep, { intent: 'keep' })
  like(run(a, 1, 0.7), [0])

  // 模仿動作：帶一張動作參考圖
  const b = open(4.5, { kind: 'pose', characterId: 'byakuya', pose: refImage('citypop_pose', 'pose'), assistant: 'codex' }, '站在屋頂上看夜景，風吹起披風')
  react(b, run(b, 4, 4.4), 4.2, ['composition'], '改成全身，從背後拍', [0, 3])
  like(run(b, 4, 4), [2], [2])

  // 模仿風格：帶一張風格參考圖，最後批量
  const c = open(27, { kind: 'style', characterId: 'luna', style: refImage('aquarelle', 'style') }, '咖啡廳靠窗坐著看書，午後陽光')
  react(c, run(c, 1, 26.9), 26.7, ['style', 'expression'], '表情改成微笑', [0])
  like(run(c, 8, 26.5), [0, 3, 6], [3, 6])

  // 其餘幾場比較短
  const d = open(30, { kind: 'character', characterId: 'geo-robot' }, '公園長椅上坐著，早晨')
  like(run(d, 4, 29.9), [1])

  const e = open(74, { kind: 'text', workflow: workflowLabels().find((label) => modelOfWorkflow(label).model === 'krea') ?? fresh.workflow, assistant: 'codex' }, '雨天的街道，霓虹燈，撐傘的少女，全身')
  react(e, run(e, 1, 73.9), 73.8, ['face'], '看鏡頭，特寫', [0])
  run(e, 1, 73.7)

  const source = refImage('tachie', 'source')
  const f = open(150, { kind: 'edit', characterId: 'kagari', source }, '表情改成認真，逆光')
  run(f, 1, 149.9)

  open(290, { kind: 'character', characterId: 'mirei' }, '屋頂上看星空，從背後拍')

  state.sessions.sort((x, y) => y.updatedAt - x.updatedAt)
  clock = () => Date.now()
}

if (!live) seedSessions()

/* ---------- 對外 ---------- */
export function useGenerateStore() {
  const recipe = computed(() => ws.value.recipe)
  const settings = computed(() => recipe.value.settings[recipe.value.model])
  const model = computed(() => modelDefOf(recipe.value))
  /** 進行中的對話；停在新對話畫面時是 null */
  const active = computed(() => (ws.value.id === DRAFT_ID ? null : ws.value))

  /** 工作流選項：工作流管理裡已存的，加上帶入時可能出現的其他名稱 */
  const workflows = computed(() => {
    const labels = workflowLabels()
    if(live)labels.unshift("")
    return recipe.value.workflow && !labels.includes(recipe.value.workflow) ? [recipe.value.workflow, ...labels] : labels
  })

  /** 這個模型與模式用得到的圖片插槽 */
  const slots = computed<SlotKey[]>(() => generationSlots(recipe.value))

  const allImages = computed(() => ws.value.rounds.flatMap((round) => round.images.map((image, index) => ({ image, round, index }))))
  const queue = computed(() => {
    const pending = allImages.value.filter(({image}) => image.jobStatus
      ? ['queued', 'running'].includes(image.jobStatus) : !image.done && !image.failure)
    const running = pending.filter(({image}) => image.jobStatus ? image.jobStatus === 'running' : image.progress > 0).length
    return { running, waiting: pending.length - running }
  })

  /** 手動配方一次會送出幾個任務、幾張圖 */
  const totals = computed(() => {
    const tasks = recipe.value.variants.length ? recipe.value.variants.reduce((sum, v) => sum + Math.max(1, v.count), 0) : 1
    return { tasks, images: tasks * recipe.value.batch }
  })

  return {
    state,
    submitting, recoverSubmission, generationSlots,
    /** 目前配方的問題清單（會擋下的與只提醒的） */
    issues: computed(() => recipeIssues(ws.value.recipe)),
    /** 某一版方案的問題清單 */
    planIssues: (version: PromptVersion) => recipeIssues(versionRecipe(ws.value, version)),
    /** 某一版方案實際會用來生成的配方（唯讀，用來顯示生成方式與圖片） */
    planRecipe: (version: PromptVersion) => versionRecipe(ws.value, version),
    /** 這個問題可以一鍵怎麼修 */
    fixesFor: (issue: Issue, version?: PromptVersion) => fixesFor(issue, version ? versionRecipe(ws.value, version) : ws.value.recipe),
    /** 在目前的配方上套用修正 */
    applyFix: (fix: FixId, issue: Issue) => applyFix(ws.value.recipe, fix, issue),
    /** 任一份配方（例如設定視窗預覽的配方）的問題清單、可用的修正，以及在那份配方上套用修正 */
    issuesOf: (r: Recipe) => recipeIssues(r),
    fixesOf: (issue: Issue, r: Recipe) => fixesFor(issue, r),
    applyFixTo: (r: Recipe, fix: FixId, issue: Issue) => applyFix(r, fix, issue),
    /** 在目前的配方（進行中的對話或新對話草稿）上設定用途，並推導生成方式與圖片的用法 */
    setIntent: (intent: IntentId, detail?: keyof typeof INTENT_DENOISE) => applyIntent(ws.value.recipe, intent, detail),
    fidelityOf,
    /**
     * 重現原圖：用帶入的原配方直接排入一張，不經過助手。reseed 為 true 時換一個隨機種子。
     * 會開一場以原圖檔名為標題的對話來放這一輪的成品。
     */
    async reproduce(reseed: boolean) {
      const setup = setupOf(state.draft)
      const session = createSession(setup, '')
      applyIntent(session.recipe, 'reproduce')
      if (reseed) session.recipe.seed = -1
      state.activeId = session.id
      resetDraft()
      if (live) await queueImages(session, 1, 'manual')
      else submitRound(session, 1, 'manual')
      return session
    },
    /** 帶入的原配方能不能照樣重現：工作流庫裡有同結構的工作流才算；否則只能用內建配方近似 */
    reproduction: computed(() => {
      const recipe = state.draft.recipe
      const carried = state.carried?.target === DRAFT_ID && state.carried.parts.some((part) => part.kind === 'params')
      if (!carried || !state.draft.originalArtwork) return null
      const saved = live ? !!recipe.workflowId : !!flowModes[recipe.workflow]
      return { exact: saved, issue: blocking(recipeIssues(recipe)) ?? null }
    }),
    previewSetup,
    /** 這一輪是不是以來源圖為底生成的（可以調整和原圖的接近程度） */
    canTune(round: Round) {
      const version = versionOf(ws.value, round.version)
      const recipe = version ? versionRecipe(ws.value, version) : ws.value.recipe
      return generationSlots(recipe).includes('source') && !!recipe.images.source
    },
    /**
     * 以這一輪的配方再生成一張，重繪幅度調一級：closer 為 true 時降低（更接近原圖），否則提高（差異更大）。
     * 回傳調整後的重繪幅度；這一輪不是以來源圖為底時回傳 null。
     */
    async tuneFidelity(round: Round, closer: boolean) {
      const w = ws.value
      const version = versionOf(w, round.version)
      const recipe = version ? versionRecipe(w, version) : (JSON.parse(JSON.stringify(w.recipe)) as Recipe)
      if (!generationSlots(recipe).includes('source') || !recipe.images.source) return null
      const s = recipe.settings[recipe.model]
      const [low, high] = capabilities.limits.denoise.range as [number, number]
      s.denoise = Math.min(high, Math.max(Math.max(low, 0.05), Math.round((s.denoise + (closer ? -TUNE_STEP : TUNE_STEP)) * 100) / 100))
      for (const lora of s.loras) lora.uid = nextUid()
      saveManualVersion(w)
      w.recipe = recipe
      if (version) w.current = version.id
      if (live) await queueImages(w, 1, 'manual')
      else submitRound(w, 1, 'manual')
      return s.denoise
    },
    /** 在方案卡上套用修正 */
    fixPlan: (version: PromptVersion, fix: FixId, issue: Issue) => fixPlan(ws.value, version, fix, issue),
    reviewRound: (w: Session, r: Round, note: string) => send(w,note,{reviewOnly:true,feedback:{round:r,reasons:[],note}}),
    /** 目前在編輯的那一份（進行中的對話或草稿） */
    ws,
    active,
    recipe,
    settings,
    model,
    character,
    workflows,
    slots,
    edited,
    activeAssistant,
    allImages,
    queue,
    totals,
    confirmLoras: (version: PromptVersion) => confirmLoras(ws.value, version),
    dismissLoras(version: PromptVersion) {
      if (version.loraReview?.status === 'pending') version.loraReview.status = 'dismissed'
    },
    versionOf: (id: number | null) => versionOf(ws.value, id),
    usesNegative: computed(() => usesNegative(recipe.value)),
    usesNag: computed(() => usesNag(recipe.value)),
    characterOf,
    assistantOf,

    setModel(id: ModelId, manual = true) {
      setModel(id)
      ws.value.recipe.editWorkflowOverride = manual
    },
    /** 已安裝、可以拿來生成的 checkpoint（shared_models/checkpoints） */
    checkpoints: checkpointFiles,
    /** 選用一個已下載的模型 */
    selectCheckpoint(file: CheckpointFile) {
      selectCheckpoint(file)
      ws.value.recipe.editWorkflowOverride = true
    },
    /** 目前模型的架構家族；內建模型是 null */
    modelFamily: computed(() => modelFamilyOf(recipe.value)),
    /** 使用者自己切換生成方式；新的方式和先前選的用途對不上時，用途就不再成立，拿掉它 */
    setMode(mode: GenMode) {
      const recipe = ws.value.recipe
      setMode(mode)
      const onImage = mode === 'img2img' || mode === 'inpaint'
      if (recipe.intent === 'on-image' ? !onImage : recipe.intent && recipe.intent !== 'edit' && onImage) delete recipe.intent
    },
    setWorkflow(label: string) {
      setWorkflow(label)
      ws.value.recipe.editWorkflowOverride = true
    },
    addLora: (name: string, weight: number, clip: number) => addLora(name, weight, clip),
    removeLora(uidToRemove: number) {
      const s = settings.value
      const removed = s.loras.find(l => l.uid === uidToRemove)
      // 拿掉的是某位出場角色的預設 LoRA：記下來，之後同步時不再自動補回
      const owners = removed?.fromCharacter ? [removed.fromCharacter] : castOf(recipe.value)
      if (removed && recipe.value.model === 'krea') for (const char of owners) {
        const presets = characterLoraStack(row(char)?.data.generationLoras?.['krea2-turbo'])
        const preset = presets.find(p => p.enabled !== false && sameLora(removed.name, p.name))
        if (preset) { (s.omittedDefaults ??= []).push({ character: char, name: preset.name }); break }
      }
      s.loras = s.loras.filter((l) => l.uid !== uidToRemove)
    },
    applyKreaPreset() {
      if(live){
        const files=['krea2-masterpieces-v51','Krea_2_in_real','houtei9_style','Krea2Rella','refusal_reduction_v2']
        recipe.value.settings.krea.loras=files.map((key,i)=>{const l=loras.state.loras.find(x=>x.versions.some(v=>v.file.toLowerCase().includes(key.toLowerCase())));if(!l)throw Error("缺少 "+key);return {uid:nextUid(),name:l.name,on:true,weight:KREA_PRESET[i][1],clip:KREA_PRESET[i][2]}});return
      }
      recipe.value.settings.krea.loras = KREA_PRESET.map(([name, weight, clip]) => ({ uid: nextUid(), name, on: true, weight, clip }))
    },
    addVariant() {
      recipe.value.variants.push({ uid: nextUid(), text: '', count: 1 })
    },
    resetBuilder() {
      Object.assign(recipe.value.builder, blankBuilder())
    },
    saveTemplate(name: string) {
      state.templates.push({ id: nextUid(), name, fields: { ...recipe.value.builder } })
    },

    /** 送訊息給 AI 助手 */
    send: (message: string, options: SendOptions = {}) => send(ws.value, message, options),
    /** 用某一版直接生成（不是目前採用的就先改用它） */
    generate(versionId: number, count: number) {
      const w = ws.value
      const selected = versionOf(w, versionId)
      if (live && selected) return generatePlan(w,selected,count).catch(fail)
      // 手動改過的內容先記成一版，才不會被蓋掉就找不回來
      saveManualVersion(w)
      if (w.current !== versionId) adopt(w, versionId)
      if(live)return
      return submitRound(w, count, 'ai')
    },
    /** 手動配方的提交 */
    async submitManual() {
      const { tasks, images } = totals.value
      if(live)await queueImages(ws.value,images,'manual');else submitRound(ws.value, images, 'manual')
      return tasks
    },
    /** 改用某一版（切到手動配方微調前呼叫） */
    adopt(id: number) {
      saveManualVersion(ws.value)
      adopt(ws.value, id)
    },
    restore(id: number) {
      const w = ws.value
      saveManualVersion(w)
      adopt(w, id)
      w.items.push({ id: itemId++, kind: 'note', note: 'restored', value: id })
      w.updatedAt = clock()
    },
    /** 這一場改找另一個助手；新對話也會預設找它 */
    switchAssistant(id: string) {
      const w = ws.value
      genPrefs.assistant = id
      if (assistantOf(w).id === id && w.assistant === id) return
      w.assistant = id
      const found = state.assistants.find((a) => a.id === id)
      if (found && w.items.length) w.items.push({ id: itemId++, kind: 'note', note: 'assistant', value: found.name })
    },

    /* ----- 對話紀錄 ----- */
    /** 切到某一場；null 回到新對話畫面 */
    openSession(id: string | null) {
      state.activeId = id
    },
    /** 開一場新對話，並把說明當成第一則訊息送出（沒填就用這個工作內容的預設開場） */
    startSession(setup: SessionSetup, message: string, attach: SlotImage[] = [], delegatePlan = false, deepReview = false,
      remix: { referencePreset?: ReferencePreset; swap?: Pick<SendOptions, 'characterId' | 'swapOutfit' | 'galleryOutfit'> } = {}) {
      const session = createSession(setup, message.trim() || (delegatePlan ? text.value.delegate.label : ''))
      // 新對話畫面選的改編方向或換角設定，和進行中的對話一樣隨第一則訊息送出
      if (remix.referencePreset) session.referencePreset = remix.referencePreset
      state.activeId = session.id
      genPrefs.assistant = setup.assistant
      state.draft.assistant = setup.assistant
      resetDraft()
      send(session, delegatePlan || attach.length || remix.swap?.swapOutfit ? message : message.trim() || text.value.tasks[setup.kind].opener, { attach, delegatePlan, deepReview, ...remix.swap })
      return session
    },
    setupOf: (w: Session = ws.value) => setupOf(w),
    /** 設定視窗的「填入對話框」：設定套到新對話草稿，停在新對話畫面，按開始對話才建立 */
    prepareDraft(setup: SessionSetup) {
      applySetup(state.draft, setup)
      state.activeId = null
    },
    /** 對話進行中修改設定：下一版提案就會用新的 */
    updateSetup(setup: SessionSetup) {
      const w = ws.value
      const before = assistantOf(w)
      applySetup(w, setup)
      if (!w.items.length) return
      w.items.push({ id: itemId++, kind: 'note', note: 'setup', value: '' })
      const after = assistantOf(w)
      if (after.id !== before.id) w.items.push({ id: itemId++, kind: 'note', note: 'assistant', value: after.name })
    },
    renameSession(id: string, title: string) {
      const session = state.sessions.find((item) => item.id === id)
      if (session && title.trim()) session.title = title.trim()
    },
    removeSession(id: string) {
      state.sessions = state.sessions.filter((session) => session.id !== id)
      if (state.activeId === id) state.activeId = null
      if (state.carried?.target === id) state.carried = null
    },

    consumeHandoff,
    undoCarried,
  }
}
