/**
 * 各生成模型的能力：支援哪些生成方式、每種方式會用到哪些圖、數值範圍。
 * 資料在 configs/generation-capabilities.json，後端排程檢查讀的是同一份。
 * 已下載的 checkpoint 依家族而定的預設值與尺寸上限在 configs/model-families.json（modelFamilies.ts）。
 */
import data from '../../../../configs/generation-capabilities.json'
import { blocking, checkGeneration, type Capabilities, type GenerationItem, type Issue } from './generationCheck'
import { generationModels, type ModelKey } from './generationModels'
import { families } from './modelFamilies'

export const capabilities = data as unknown as Capabilities

/** 這個模型支援的生成方式，依設定檔的順序 */
export const modesOf = (model: ModelKey) => Object.keys(capabilities.models[model].modes)

/** 送進採樣器的圖片格。後端只有一個 reference 參數，它在畫面上是「角色參考」或「來源圖」由生成方式決定 */
export type InputSlot = 'character' | 'source' | 'outfit' | 'pose'

/** 這個生成方式會用到的圖片格，依畫面上的順序；不支援的生成方式回傳空陣列 */
export function inputSlots(model: ModelKey, mode: string): InputSlot[] {
  const cap = capabilities.models[model]?.modes[mode]
  if (!cap) return []
  // accepted、ignored 的輸入只是後端收得下，桌面不會送
  return (Object.keys(cap.inputs) as (keyof typeof cap.inputs)[]).filter((name) => cap.inputs[name] === 'required' || cap.inputs[name] === 'optional').map((name) => (name === 'reference' ? (cap.source ?? 'source') : (name as InputSlot)))
}

/** 圖片格對應到任務參數的哪個欄位 */
export const inputParam = (slot: InputSlot) => (slot === 'character' || slot === 'source' ? 'reference' : slot)

/** 檢查一份任務參數，回傳問題清單 */
export const checkItem = (item: GenerationItem): Issue[] => checkGeneration(item, capabilities, generationModels, families)

export { blocking }
export type { Issue }
