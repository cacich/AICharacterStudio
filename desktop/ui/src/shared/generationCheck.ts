/**
 * 生成任務的有效性檢查：一份任務參數能不能排入，缺什麼、哪裡超出範圍。
 *
 * 規則全部來自 configs/generation-capabilities.json 與 configs/generation-models.json。
 * 後端有一份逐條對應的實作（backend/generation_check.py），兩邊對同一份參數必須得到相同的問題清單，
 * 由 scripts/test-generation-check.py 逐一比對。改這裡的規則時要同步改那一份。
 *
 * 這個檔案不引入其他模組：比對測試會把它單獨轉成 JavaScript 執行。
 */

/**
 * accepted：後端收得下也會用（舊請求會帶），但桌面不會主動送，也不在畫面上標成「送進生成」。
 * ignored：後端收得下但不會用（例如文生圖附帶的參考圖）。
 */
export type InputNeed = 'required' | 'optional' | 'accepted' | 'ignored'
export interface Limit {
  range: [number, number | 'maxSize']
  integer?: boolean
}
export interface ModeCapability {
  /** reference 這個輸入在這個生成方式裡是哪一種圖 */
  source?: 'character' | 'source'
  mask?: string
  inputs: Partial<Record<ImageInput, InputNeed>>
  controls?: string[]
  ignores?: string[]
}
export interface ModelCapability {
  negative: 'always' | 'cfg'
  refinement: boolean
  lora: { strength?: number[]; clipStrength?: number[] } | null
  modes: Record<string, ModeCapability>
  /** 提示詞寫法；這裡只讀預設的負向字串 */
}
export interface Capabilities {
  limits: Record<string, Limit>
  refinementLimits: Record<string, Limit>
  models: Record<string, ModelCapability>
}

export type ImageInput = 'reference' | 'outfit' | 'pose'
export type IssueLevel = 'block' | 'warn'
export interface Issue {
  code:
    | 'model-unknown'
    | 'mode-unsupported'
    | 'prompt-empty'
    | 'input-missing'
    | 'input-unsupported'
    | 'workflow-inputs-short'
    | 'source-workflow-missing'
    | 'lora-unsupported'
    // 以下兩項要查已安裝的 LoRA 目錄，不在這份純檢查裡：前端由資料層補上，後端在排程時由 studio.py 回報
    | 'lora-incompatible'
    | 'lora-missing'
    | 'out-of-range'
    | 'refinement-ignored'
    | 'negative-ignored'
  level: IssueLevel
  params: Record<string, unknown>
}

/** 送給 enqueue 的任務參數；圖片輸入在還沒上傳時可以用 true 代表「有」 */
export type GenerationItem = Record<string, unknown>

const IMAGE_INPUTS: ImageInput[] = ['reference', 'outfit', 'pose']
// Python 的 int()、float() 接受的字串寫法：前後可有空白，數字之間可用單一底線分隔
const INT_TEXT = /^[+-]?\d+(_\d+)*$/
const FLOAT_TEXT = /^[+-]?((\d+(_\d+)*)(\.(\d+(_\d+)*)?)?|\.\d+(_\d+)*)([eE][+-]?\d+(_\d+)*)?$/

const issue = (code: Issue['code'], params: Record<string, unknown> = {}, level: IssueLevel = 'block'): Issue => ({ code, level, params })

/**
 * 轉成數字；轉不了或不是有限數字時回傳 null。
 * 和後端一樣比照 worker 的轉換：整數欄位用 Python 的 int()（小數無條件捨去、字串不能有小數點），其餘用 float()；布林當成 0／1。
 */
function numberOf(value: unknown, integer = false): number | null {
  if (typeof value === 'boolean') value = value ? 1 : 0
  if (typeof value === 'string') {
    const text = value.trim()
    if (!(integer ? INT_TEXT : FLOAT_TEXT).test(text)) return null
    value = Number(text.replace(/_/g, ''))
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return integer ? Math.trunc(value) : value
}

/** 比照 Python 的真假值：沒寫算啟用，null、false、0、空字串、空陣列、空物件算停用 */
function enabledOf(lora: Record<string, unknown>) {
  const value = lora.enabled
  if (value === undefined) return true
  if (value === null || value === false || value === 0 || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') return Object.keys(value as object).length > 0
  return !(typeof value === 'number' && Number.isNaN(value))
}

/** 有沒有給這一項：null、undefined、false、0、空字串算沒有 */
const present = (value: unknown) => value !== undefined && value !== null && value !== false && value !== 0 && value !== ''

function range(issues: Issue[], source: Record<string, unknown>, field: string, limit: Limit, maxSize: number, label = field) {
  if (source[field] === undefined) return // 沒給就用預設值
  const low = limit.range[0]
  const high = limit.range[1] === 'maxSize' ? maxSize : limit.range[1]
  const value = numberOf(source[field], !!limit.integer)
  if (value === null || value < low || value > high)
    issues.push(issue('out-of-range', { field: label, min: low, max: high }))
}

export const CHECKPOINT = 'checkpoint'

export function usesNegativePrompt(capabilities: Capabilities, model: string, family: unknown, cfg: unknown = 1) {
  const key = model === CHECKPOINT && family === 'krea2' ? 'krea2-turbo' : model
  const value = numberOf(cfg)
  return capabilities.models[key].negative === 'always' || (value !== null && Math.abs(value - 1) > 1e-6)
}

/** configs/model-families.json 的形狀：這裡只用到 checkpoint 的預設值 */
export interface FamilyTable {
  families: Record<string, { checkpoint?: Record<string, unknown>; variants?: Record<string, { like?: string; checkpoint?: Record<string, unknown> }> }>
}

type Plain = Record<string, any>
/** 物件自己的鍵（不含原型上的 constructor 之類）；後端用 dict.get，兩邊一致 */
function own(mapping: unknown, key: unknown): Plain | undefined {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) || typeof key !== 'string') return undefined
  return Object.prototype.hasOwnProperty.call(mapping, key) ? (mapping as Plain)[key] : undefined
}

/**
 * 已下載的 checkpoint 依家族與變體的預設值（configs/model-families.json）。
 * 依序疊上：未知家族的中性值、家族的值、變體所沿用（like）的變體、變體本身。認不出的家族或變體只用前面幾層。
 */
export function checkpointProfile(item: GenerationItem, families: FamilyTable | null | undefined): Plain {
  const table = families?.families ?? {}
  const profile: Plain = { ...(own(table, 'unknown')?.checkpoint ?? {}) }
  const family = own(table, item.family || '') ?? {}
  Object.assign(profile, family.checkpoint ?? {})
  const variants = family.variants ?? {}
  const variant = own(variants, item.variant || '') ?? {}
  Object.assign(profile, own(variants, variant.like || '')?.checkpoint ?? {})
  Object.assign(profile, variant.checkpoint ?? {})
  return profile
}

/**
 * 回傳問題清單，順序固定。
 * families 是 configs/model-families.json：給了才認得已下載的 checkpoint 依家族而定的尺寸上限，沒給時用模型設定的通用上限。
 */
export function checkGeneration(item: GenerationItem, capabilities: Capabilities, models: Record<string, { maxSize: number; cfg?: number }>, families?: FamilyTable | null): Issue[] {
  const issues: Issue[] = []
  const model = (item.baseModel as string) || 'anima'
  const cap = capabilities.models[model]
  if (!cap || !models[model]) return [issue('model-unknown', { model })]
  const profile = model === CHECKPOINT && families ? checkpointProfile(item, families) : models[model]
  const maxSize = profile.maxSize ?? models[model].maxSize
  const cfg = item.cfg === undefined ? profile.cfg ?? models[model].cfg : item.cfg
  const mode = (item.mode as string) || 'text'
  const modeCap = cap.modes[mode]
  if (!modeCap) return [issue('mode-unsupported', { model, mode, modes: Object.keys(cap.modes) })]
  // 只擋沒有提示詞欄位的情況；空白的提示詞後端照樣能跑，桌面在資料層另外擋
  if (item.prompt === undefined || item.prompt === null) issues.push(issue('prompt-empty'))

  const inputs = modeCap.inputs
  for (const name of IMAGE_INPUTS)
    if (inputs[name] === 'required' && !present(item[name])) issues.push(issue('input-missing', { input: name, role: modeCap.source ?? name, mode }))
  const textOnly = Object.keys(cap.modes).join() === 'text'
  for (const name of IMAGE_INPUTS)
    if (present(item[name]) && !(name in inputs)) issues.push(issue('input-unsupported', { input: name, model, mode, textOnly }))

  // 自訂工作流：這次要送的圖依序填進它的 LoadImage 節點，節點不夠就排不進去
  const slots = numberOf(item.workflowImageSlots)
  if (slots !== null) {
    // ignored 的輸入不會送進工作流，不佔圖片節點
    const needed = IMAGE_INPUTS.filter((name) => present(item[name]) && inputs[name] !== 'ignored').length
    if (needed > slots) issues.push(issue('workflow-inputs-short', { need: needed, have: Math.trunc(slots) }))
  }

  const loras = (Array.isArray(item.loras) ? item.loras : []) as Record<string, unknown>[]
  const enabled = loras.filter(enabledOf)
  if (enabled.length && !cap.lora) issues.push(issue('lora-unsupported', { model }))
  else if (cap.lora)
    for (const lora of enabled)
      for (const field of ['strength', 'clipStrength'] as const) {
        const bounds = cap.lora[field]
        if (!bounds || lora[field] === undefined) continue
        const value = numberOf(lora[field])
        if (value === null || value < bounds[0] || value > bounds[1])
          issues.push(issue('out-of-range', { field: 'lora.' + field, min: bounds[0], max: bounds[1], name: lora.name || '' }))
      }

  for (const field of ['steps', 'cfg', 'width', 'height', 'batch', 'guidance', 'reference_strength', 'denoise'])
    range(issues, item, field, capabilities.limits[field], maxSize)
  if (present(item.pose)) range(issues, item, 'poseDenoise', capabilities.limits.poseDenoise, maxSize)
  // CLIP 跳過層數只有 checkpoint 會用；其他模型帶這個欄位照舊不理會
  if (model === CHECKPOINT) range(issues, item, 'clipSkip', capabilities.limits.clipSkip, maxSize)

  const stage = item.refinement
  if (present(stage)) {
    if (!cap.refinement) issues.push(issue('refinement-ignored', { model }, 'warn'))
    else if (typeof stage === 'object' && !Array.isArray(stage))
      for (const [field, limit] of Object.entries(capabilities.refinementLimits))
        range(issues, stage as Record<string, unknown>, field, limit, maxSize, 'refinement.' + field)
  }
  if (String(item.negative || '').trim() && !usesNegativePrompt(capabilities, model, item.family, cfg)) issues.push(issue('negative-ignored', { model }, 'warn'))
  return issues
}

export const blocking = (issues: Issue[]) => issues.find((found) => found.level === 'block')
