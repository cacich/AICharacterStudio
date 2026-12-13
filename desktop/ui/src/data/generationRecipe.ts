import { loraPath, loraStem, loraKey, plainLoraName } from './loraNames'
import { capabilities, checkItem, inputParam, inputSlots, type InputSlot, type Issue } from '../shared/generationCapabilities'
import { usesNegativePrompt } from '../shared/generationCheck'
import { splitTags } from './tags'
import { animaLoraRegistered, findCheckpoint, flowModes, loraFileOf, type CheckpointFile } from './catalog'
import { checkpointDefaults, compatible, familyLabel, isKnown, variantLabel } from '../shared/modelFamilies'
import { imageUrl, thumb } from './production'
import type { GallerySelection } from '../shared/components/ReferenceGallery.vue'
import { live } from './workstation'
import { row } from './production'
import { type GenerateDraft } from './handoff'
import { characterLoraStack } from './charactersStore'
import { useLorasStore } from './lorasStore'
import {
  type ModelId, backendModel, type GenMode, type ModelDef, MODELS, type SlotKey, type SlotImage,
  SLOT_STRENGTH, type RecipeLora, type ModelSettings, type Recipe, nextUid, defaultSettings, ensureCheckpointSettings,
  type CarriedPart, workflowLabels, ws,
} from './generationState'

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

export function gallerySlot(kind: 'pose' | 'outfit', item: GallerySelection): SlotImage {
  const url = imageUrl(item.id)
  return { hue: 0, seed: thumb(url), ratio: item.width / item.height, label: item.name,
    from: 'assets', url, strength: SLOT_STRENGTH[kind], tags: splitTags(item.keywords) }
}

/**
 * 選用一個已下載的模型。換到不同家族或變體時，採樣設定、尺寸與 CLIP 跳過層數換成它的建議值；
 * 同一個家族與變體之間切換時保留使用者調過的值。LoRA 組合保留，不相容的由問題清單提醒並可一鍵停用。
 */
export function selectCheckpoint(file: CheckpointFile, recipe: Recipe = ws.value.recipe) {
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

export function sameLora(a: string, b: string) {
  if (loraKey(a) === loraKey(b)) return true
  const match = recipeLoraInfo(a)
  return !!match && match.id === recipeLoraInfo(b)?.id
}

export function proposalFile(lora: RecipeLora) {
  const known = recipeLoraInfo(lora.name)
  return known?.versions.find(v => v.file === lora.name)?.file ??
    known?.versions.find(v => v.id === known.current)?.file ?? lora.name
}

/** 這份配方出場的角色：主角在前，其餘依加入順序，不重複 */
export const castOf = (r: Pick<Recipe, 'characterId' | 'castIds'>) =>
  [...new Set([r.characterId, ...(r.castIds ?? [])].filter((id): id is string => !!id))]

/** 每位出場角色在 Krea 上預設要掛的 LoRA；多人場景時各角色的預設都會帶上 */
export function syncCharacterLora(r: Recipe) {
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

export const usesNegative = (recipe: Recipe) =>
  usesNegativePrompt(capabilities, backendModel[recipe.model], modelFamilyOf(recipe), recipe.settings[recipe.model].cfg)

/** 目前的生成方式會送進採樣器的圖片格；規則在能力表（configs/generation-capabilities.json） */
export function generationSlots(r: Recipe): SlotKey[] {
 return inputSlots(backendModel[r.model], r.settings[r.model].mode)
}

/* ---------- 配方能不能生成：問題清單與一鍵修正 ---------- */
/** 已下載的模型要送給排程的參數：檔案、家族與變體（排程以檔案本身為準重新判斷）、CLIP 跳過層數 */
export function checkpointParams(r: Recipe) {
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
  if (r.model === 'checkpoint') Object.assign(item, checkpointParams(r))
  for (const key of generationSlots(r)) if (r.images[key]) item[inputParam(key as InputSlot)] = true
  if (item.pose) item.poseDenoise = r.images.pose?.strength
  // 選用自訂工作流時，圖是依序填進它的圖片節點；節點數由後端解析工作流時算出
  const flow = r.workflowId ? Object.values(flowModes).find((f) => f.id === r.workflowId) : flowModes[r.workflow]
  if (flow && Number.isFinite(flow.imageSlots)) item.workflowImageSlots = s.mode === 'img2img' && flow.canEncodeSource ? 1 : flow.imageSlots
  return item
}

/** 配方的種子，一律當數字用。舊的草稿與對話可能存成字串；不是整數時當成隨機（-1） */
export function seedOf(r: { seed: unknown }): number {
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
export function loraProblem(r: Recipe, lora: RecipeLora): { kind: 'wrong'; base: string } | { kind: 'missing' } | null {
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
export function recipeIssues(r: Recipe): Issue[] {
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

/* ---------- 模型、工作流、LoRA ---------- */

/** 手動換了模型或模式之後，工作流跟著換成對得上的（原本就對得上就不動；同名的取最新版本） */
export function syncWorkflow(recipe: Recipe) {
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

export function setModel(model: ModelId, recipe: Recipe = ws.value.recipe) {
  if (model === 'checkpoint') ensureCheckpointSettings(recipe)
  recipe.model = model
  syncWorkflow(recipe)
}

export function setMode(mode: GenMode, recipe: Recipe = ws.value.recipe) {
  recipe.settings[recipe.model].mode = mode
  syncWorkflow(recipe)
}

export function setWorkflow(label: string, recipe: Recipe = ws.value.recipe) {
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
}

export function addLora(name: string, weight: number, clip: number, model?: ModelId, recipe: Recipe = ws.value.recipe) {
  const list = recipe.settings[model ?? recipe.model].loras
  const target = recipe.settings[model ?? recipe.model]
  if (target.omittedDefault && sameLora(target.omittedDefault.name, name)) delete target.omittedDefault
  if (target.omittedDefaults) target.omittedDefaults = target.omittedDefaults.filter(o => !sameLora(o.name, name))
  const existing = list.find((l) => sameLora(l.name,name))
  if (existing) Object.assign(existing, { on: true, weight, clip })
  else list.push({ uid: nextUid(), name, on: true, weight, clip })
}

function fitSize(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  const round = (value: number) => Math.max(128, Math.round((value * scale) / 16) * 16)
  return { width: round(width), height: round(height) }
}

export function refinementOf(s: ModelSettings) {
  return { width: s.width, height: s.height, steps: s.steps, denoise: s.denoise, ...s.refinement }
}

export function applyDraft(recipe: Recipe, draft: GenerateDraft): CarriedPart {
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
