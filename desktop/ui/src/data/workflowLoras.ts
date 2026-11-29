import { recipeLoraInfo } from './generateStore'

/** LoRA 一覽裡分類為「角色」的權重；存成工作流時預設不帶，只保留畫風 */
export const isCharacterLora = (name: string) => recipeLoraInfo(name)?.type === 'character'

/** 預設要從工作流移除的 LoRA：角色 LoRA */
export const defaultDrops = (loras: { name: string }[]) => loras.map((lora) => lora.name).filter(isCharacterLora)
