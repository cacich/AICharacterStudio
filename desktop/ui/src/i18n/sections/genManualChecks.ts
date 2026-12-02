/**
 * 手動配方的檢查提示（四種語言）：選了生成方式後，提醒這個方式需要哪些圖。
 * 圖片格名稱、「必要」等字沿用 generationRoles，這裡只放手動配方自己用的句型。
 */
import { defineSection } from '../section'

export interface GenManualCheckText {
  /** 生成方式需要的圖；list 是已用分隔符號串好的圖片格名稱 */
  needs: (list: string) => string
}

export const text = defineSection<GenManualCheckText>({
  'zh-TW': {
    needs: (list) => `需要：${list}`,
  },
  'zh-CN': {
    needs: (list) => `需要：${list}`,
  },
  en: {
    needs: (list) => `Needs: ${list}`,
  },
  ja: {
    needs: (list) => `必要な画像：${list}`,
  },
})
