/** 可選語言。要新增語言：在這裡加一筆，再照 zh-TW.ts 的結構補一份翻譯並登記到 index.ts。 */
export const LOCALES = [
  { id: 'zh-TW', name: '繁體中文', lang: 'zh-Hant' },
  { id: 'zh-CN', name: '简体中文', lang: 'zh-Hans' },
  { id: 'en', name: 'English', lang: 'en' },
  { id: 'ja', name: '日本語', lang: 'ja' },
] as const

export type LocaleId = (typeof LOCALES)[number]['id']

export const DEFAULT_LOCALE: LocaleId = 'zh-TW'

export function isLocale(value: unknown): value is LocaleId {
  return LOCALES.some((l) => l.id === value)
}
