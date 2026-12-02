/**
 * 模型家族：LoRA 能不能掛在某個模型上，看的是兩邊的架構家族（SD 1.5、SDXL、Anima…），不是寫死的三個內建模型。
 * 資料在 configs/model-families.json，後端 backend/model_families.py 讀的是同一份。
 * 檔案實際屬於哪個家族由後端讀 safetensors 的檔頭判斷（checkpoints、loras 操作回報），這裡只做對照與預設值。
 */
import data from '../../../../configs/model-families.json'
import { checkpointProfile, type FamilyTable } from './generationCheck'

interface PromptStyle {
  form: string
  language: string
  order: string
  prefix: string
  negativeDefault: string
  rules: string[]
  source: string
  sources?: string[]
}
interface Variant {
  label: string
  like?: string
  civitai?: string[]
  keywords?: string[]
  checkpoint?: Record<string, unknown>
  promptStyle?: PromptStyle
}
interface Family {
  label: string
  builtin?: string
  civitai: string[]
  civitaiPrefix?: string[]
  defaultVariant?: string
  checkpoint?: Record<string, unknown>
  promptStyle?: PromptStyle
  variants?: Record<string, Variant>
}

export const families = data as unknown as FamilyTable & { families: Record<string, Family> }
const table = families.families
const has = (key: string) => Object.prototype.hasOwnProperty.call(table, key)

export const UNKNOWN = 'unknown'

/** availableLoras 與模型定義的 loraBase：已下載的 checkpoint（LoRA 依家族判斷，不看登錄） */
export const CHECKPOINT_BASE = 'checkpoint'

/** 判斷不出家族：一律放行，交給實際執行決定 */
export const isKnown = (family: string | null | undefined): family is string => !!family && family !== UNKNOWN && has(family)

/** 兩個家族能不能一起用：架構相同，或任一邊不知道 */
export const compatible = (model: string | null | undefined, lora: string | null | undefined) => !isKnown(model) || !isKnown(lora) || model === lora

/** 家族的顯示名稱；不認得的原樣回傳 */
export const familyLabel = (family: string | null | undefined) => (family && has(family) ? table[family].label : family || table[UNKNOWN].label)

/** 變體的顯示名稱（例如 Illustrious）；沒有變體時用家族名稱 */
export function variantLabel(family: string | null | undefined, variant: string | null | undefined) {
  const found = family && has(family) && variant ? table[family].variants?.[variant] : undefined
  return found?.label ?? familyLabel(family)
}

/** 內建模型屬於哪個家族（backendModel 的鍵，例如 krea2-turbo） */
export function builtinFamily(model: string): string | null {
  return Object.keys(table).find((key) => table[key].builtin === model) ?? null
}

/** Civitai 的 baseModel（或 LoRA 目錄上記的基底）對應到的家族與變體；認不出時家族是 unknown */
export function familyOfBase(text: string | null | undefined): { family: string; variant: string | null } {
  const value = String(text ?? '').trim().toLowerCase()
  if (!value) return { family: UNKNOWN, variant: null }
  for (const [key, family] of Object.entries(table)) {
    for (const [name, variant] of Object.entries(family.variants ?? {}))
      if ((variant.civitai ?? []).some((item) => item.toLowerCase() === value)) return { family: key, variant: name }
    if (family.civitai.some((item) => item.toLowerCase() === value)) return { family: key, variant: null }
  }
  for (const [key, family] of Object.entries(table))
    if ((family.civitaiPrefix ?? []).some((prefix) => value.startsWith(prefix))) return { family: key, variant: null }
  return { family: UNKNOWN, variant: null }
}

/** 已下載的 checkpoint 依家族與變體的預設值與尺寸上限 */
export function checkpointDefaults(family: string | null | undefined, variant: string | null | undefined) {
  const profile = checkpointProfile({ family, variant }, families)
  return {
    steps: Number(profile.steps), cfg: Number(profile.cfg), sampler: String(profile.sampler), scheduler: String(profile.scheduler),
    width: Number(profile.width), height: Number(profile.height), maxSize: Number(profile.maxSize), clipSkip: Number(profile.clipSkip),
  }
}
