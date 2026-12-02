/**
 * 對話設定（設定標籤列、設定視窗）裡說明圖片用途的文字（四種語言）。
 * 標籤本身（送進生成／給助手看）共用 generationRoles。
 */
import { defineSection } from '../section'

export interface GenSetupRoleText {
  /** 設定視窗參考圖下方：說明兩種標籤的差別 */
  split: string
}

export const text = defineSection<GenSetupRoleText>({
  'zh-TW': {
    split: '標示「給助手看」的圖只供助手觀察；「送進生成」的圖會進入採樣器。生成方式可在手動配方切換。',
  },
  'zh-CN': {
    split: '标示“给助手看”的图只供助手观察；“送进生成”的图会进入采样器。生成方式可在手动配方切换。',
  },
  en: {
    split: 'Images marked “Assistant only” are just for the assistant to look at; images marked “Used for generation” go to the sampler. Switch the mode in the manual recipe.',
  },
  ja: {
    split: '「アシスタント用」の画像はアシスタントが観察するだけで、「生成に使用」の画像はサンプラーに送られます。生成方式は手動レシピで切り替えられます。',
  },
})
