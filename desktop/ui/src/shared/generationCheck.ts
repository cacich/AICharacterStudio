/**
 * 生成任務的有效性檢查：一份任務參數能不能排入，缺什麼、哪裡超出範圍。
 *
 * 規則全部來自 configs/generation-capabilities.json 與 configs/generation-models.json。
 * 後端有一份逐條對應的實作（backend/generation_check.py），兩邊對同一份參數必須得到相同的問題清單，
 * 由 scripts/test-generation-check.py 逐一比對。改這裡的規則時要同步改那一份。
 *
 * 這個檔案不引入其他模組：比對測試會把它單獨轉成 JavaScript 執行。
 */

export type InputNeed = 'required' | 'optional'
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
  negative: 'always' | 'refinement'
  refinement: boolean
  lora: { strength?: number[]; clipStrength?: number[] } | null
  modes: Record<string, ModeCapability>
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
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

const issue = (code: Issue['code'], params: Record<string, unknown> = {}, level: IssueLevel = 'block'): Issue => ({ code, level, params })

/** 轉成數字；不是有限數字時回傳 null。只接受數字，或寫成一般十進位的字串（後端用同一條規則） */
function numberOf(value: unknown): number | null {
  if (typeof value === 'string') value = NUMERIC.test(value.trim()) ? Number(value.trim()) : null
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 有沒有給這一項：null、undefined、false、0、空字串算沒有 */
const present = (value: unknown) => value !== undefined && value !== null && value !== false && value !== 0 && value !== ''

function range(issues: Issue[], source: Record<string, unknown>, field: string, limit: Limit, maxSize: number, label = field) {
  if (source[field] === undefined || source[field] === null) return // 沒給就用預設值
  const low = limit.range[0]
  const high = limit.range[1] === 'maxSize' ? maxSize : limit.range[1]
  const value = numberOf(source[field])
  if (value === null || value < low || value > high || (limit.integer && !Number.isInteger(value)))
    issues.push(issue('out-of-range', { field: label, min: low, max: high }))
}

/** 回傳問題清單，順序固定 */
export function checkGeneration(item: GenerationItem, capabilities: Capabilities, models: Record<string, { maxSize: number }>): Issue[] {
  const issues: Issue[] = []
  const model = (item.baseModel as string) || 'anima'
  const cap = capabilities.models[model]
  if (!cap || !models[model]) return [issue('model-unknown', { model })]
  const mode = (item.mode as string) || 'text'
  const modeCap = cap.modes[mode]
  if (!modeCap) return [issue('mode-unsupported', { model, mode, modes: Object.keys(cap.modes) })]
  if (!String(item.prompt || '').trim()) issues.push(issue('prompt-empty'))

  const inputs = modeCap.inputs
  for (const name of IMAGE_INPUTS)
    if (inputs[name] === 'required' && !present(item[name])) issues.push(issue('input-missing', { input: name, role: modeCap.source ?? name, mode }))
  const textOnly = Object.keys(cap.modes).join() === 'text'
  for (const name of IMAGE_INPUTS)
    if (present(item[name]) && !(name in inputs)) issues.push(issue('input-unsupported', { input: name, model, mode, textOnly }))

  // 自訂工作流：這次要送的圖依序填進它的 LoadImage 節點，節點不夠就排不進去
  const slots = numberOf(item.workflowImageSlots)
  if (slots !== null) {
    const needed = IMAGE_INPUTS.filter((name) => present(item[name])).length
    if (needed > slots) issues.push(issue('workflow-inputs-short', { need: needed, have: Math.trunc(slots) }))
  }

  const loras = (Array.isArray(item.loras) ? item.loras : []) as Record<string, unknown>[]
  const enabled = loras.filter((lora) => lora.enabled !== false)
  if (enabled.length && !cap.lora) issues.push(issue('lora-unsupported', { model }))
  else if (cap.lora)
    for (const lora of enabled)
      for (const field of ['strength', 'clipStrength'] as const) {
        const bounds = cap.lora[field]
        if (!bounds || lora[field] === undefined || lora[field] === null) continue
        const value = numberOf(lora[field])
        if (value === null || value < bounds[0] || value > bounds[1])
          issues.push(issue('out-of-range', { field: 'lora.' + field, min: bounds[0], max: bounds[1], name: lora.name || '' }))
      }

  const maxSize = models[model].maxSize
  for (const field of ['steps', 'cfg', 'width', 'height', 'batch', 'guidance', 'reference_strength', 'denoise'])
    range(issues, item, field, capabilities.limits[field], maxSize)
  if (present(item.pose)) range(issues, item, 'poseDenoise', capabilities.limits.poseDenoise, maxSize)

  const stage = item.refinement
  if (present(stage)) {
    if (!cap.refinement) issues.push(issue('refinement-ignored', { model }, 'warn'))
    else if (typeof stage === 'object' && !Array.isArray(stage))
      for (const [field, limit] of Object.entries(capabilities.refinementLimits))
        range(issues, stage as Record<string, unknown>, field, limit, maxSize, 'refinement.' + field)
  }
  if (String(item.negative || '').trim() && cap.negative === 'refinement' && !present(stage)) issues.push(issue('negative-ignored', { model }, 'warn'))
  return issues
}

export const blocking = (issues: Issue[]) => issues.find((found) => found.level === 'block')
