import { computed, shallowReactive, watch, watchEffect } from 'vue'
import { settings } from '../composables/useSettings'
import { LOCALES, type LocaleId } from './locales'
import type { Messages } from './types'
import zhTW from './zh-TW'

const table = shallowReactive<Partial<Record<LocaleId, Messages>>>({ 'zh-TW': zhTW })
const load = { en: () => import('./en'), ja: () => import('./ja'), 'zh-CN': () => import('./zh-CN') }
watch(() => settings.locale, async locale => {
  if (locale !== 'zh-TW' && !table[locale]) table[locale] = (await load[locale]()).default
}, { immediate:true })

/** 簡體字型只在切到簡體中文時才載入，平常不佔載入量 */
let simplifiedFontLoaded = false
function loadSimplifiedFont() {
  if (simplifiedFontLoaded) return
  simplifiedFontLoaded = true
  import('@fontsource/noto-sans-sc/400.css')
  import('@fontsource/noto-sans-sc/500.css')
  import('@fontsource/noto-sans-sc/700.css')
  import('@fontsource/noto-sans-sc/900.css')
}

/**
 * 目前語言的全部文字。元件裡寫 `const m = messages`，樣板用 `m.settings.title` 取字；
 * 切換設定裡的語言時會自動更新。
 */
export const messages = computed<Messages>(() => table[settings.locale] ?? zhTW)

watchEffect(() => {
  if (settings.locale === 'zh-CN') loadSimplifiedFont()
  document.documentElement.lang = LOCALES.find((l) => l.id === settings.locale)?.lang ?? 'zh-Hant'
  document.title = messages.value.brand
})

export { LOCALES, type LocaleId }
