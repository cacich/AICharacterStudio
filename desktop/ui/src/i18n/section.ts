/**
 * 單一功能自己的文字。
 * 每個功能可以把四種語言的文字放在自己的檔案裡（src/i18n/sections/<功能>.ts），
 * 不用動到全站的語言檔；缺任何一種語言或任何一個欄位，TypeScript 一樣會報錯。
 *
 * 用法：
 *   export const text = defineSection<MyText>({ 'zh-TW': {...}, 'zh-CN': {...}, en: {...}, ja: {...} })
 *   元件裡：const t = text，樣板用 t.title 取字。
 */
import { computed } from 'vue'
import { settings } from '../composables/useSettings'
import type { LocaleId } from './locales'

export function defineSection<T>(table: Record<LocaleId, T>) {
  return computed<T>(() => table[settings.locale])
}
