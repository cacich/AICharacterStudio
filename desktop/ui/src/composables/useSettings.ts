import { computed, reactive, ref, watch, watchEffect } from 'vue'
import { DEFAULT_LOCALE, isLocale, type LocaleId } from '../i18n/locales'
import { normalizeHex, readableOn } from './color'
import { BOOT_CUSTOM_KEY, DEFAULT_CUSTOM, customBase, customTokens, type CustomColors } from './palette'

/** custom：自己選背景與前景顏色 */
export type ThemeMode = 'dark' | 'light' | 'system' | 'custom'
/** system：跟隨作業系統的「減少動態效果」 */
export type MotionMode = 'full' | 'reduced' | 'system'

export interface AccentTone {
  accent: string
  on: string
}

export interface Accent {
  id: string
  dark: AccentTone
  light: AccentTone
}

/** 預設色票。每個顏色分別給黑夜／白天兩組值，確保兩種底色上都夠清楚。名稱在語言檔的 accents。 */
export const ACCENTS: Accent[] = [
  { id: 'vermilion', dark: { accent: '#ff5b35', on: '#140805' }, light: { accent: '#dc3f18', on: '#ffffff' } },
  { id: 'lime', dark: { accent: '#c8f03c', on: '#121405' }, light: { accent: '#587f00', on: '#ffffff' } },
  { id: 'cyan', dark: { accent: '#3fd5f2', on: '#04141a' }, light: { accent: '#0a7f9f', on: '#ffffff' } },
  { id: 'sakura', dark: { accent: '#ff6f9c', on: '#17060c' }, light: { accent: '#d02b62', on: '#ffffff' } },
  { id: 'violet', dark: { accent: '#9d8cff', on: '#0b0820' }, light: { accent: '#5a44dd', on: '#ffffff' } },
  { id: 'gold', dark: { accent: '#f2c14e', on: '#171003' }, light: { accent: '#9a6a00', on: '#ffffff' } },
]

/** 使用調色盤自訂顏色時的 accent 代號 */
export const CUSTOM_ACCENT = 'custom'

export interface Settings {
  locale: LocaleId
  mode: ThemeMode
  /** 預設色票的 id，或 'custom' */
  accent: string
  /** 調色盤選的顏色（#rrggbb），accent 為 'custom' 時生效 */
  customAccent: string
  motion: MotionMode
  /** 外觀模式選「自訂」時的背景與前景顏色 */
  custom: CustomColors
  grid: boolean
  /** 背景任務完成通知 */
  notify: NotifySettings
}

/** 背景任務完成時的通知：應用程式右下角、Windows 通知，以及各類任務的開關 */
export interface NotifySettings {
  app: boolean
  windows: boolean
  /** Windows 通知只在工作室不在前景（最小化或切到其他程式）時跳出 */
  backgroundOnly: boolean
  generate: boolean
  train: boolean
  tag: boolean
  /** AI 比對、AI 填寫、生成對話的助手回覆 */
  ai: boolean
}

const NOTIFY_DEFAULTS: NotifySettings = { app: true, windows: true, backgroundOnly: true, generate: true, train: true, tag: true, ai: true }

const STORAGE_KEY = 'character-studio-ui:settings'

const DEFAULTS: Settings = {
  locale: DEFAULT_LOCALE,
  mode: 'light',
  accent: 'cyan',
  customAccent: '#2f6bff',
  // 預設尊重系統的「減少動態效果」；已存過的選擇照舊
  motion: 'system',
  custom: { ...DEFAULT_CUSTOM },
  grid: true,
  notify: { ...NOTIFY_DEFAULTS },
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    const saved = JSON.parse(raw) as Partial<Settings>
    const merged = { ...DEFAULTS, ...saved, notify: { ...NOTIFY_DEFAULTS, ...(saved.notify ?? {}) } }
    if (!['dark', 'light', 'system', 'custom'].includes(merged.mode)) merged.mode = DEFAULTS.mode
    merged.custom = {
      bg: normalizeHex(String(saved.custom?.bg ?? '')) ?? DEFAULT_CUSTOM.bg,
      fg: normalizeHex(String(saved.custom?.fg ?? '')) ?? DEFAULT_CUSTOM.fg,
    }
    if (!isLocale(merged.locale)) merged.locale = DEFAULTS.locale
    if (merged.accent !== CUSTOM_ACCENT && !ACCENTS.some((a) => a.id === merged.accent)) merged.accent = DEFAULTS.accent
    if (!['full', 'reduced', 'system'].includes(merged.motion)) merged.motion = DEFAULTS.motion
    merged.customAccent = normalizeHex(String(merged.customAccent)) ?? DEFAULTS.customAccent
    return merged
  } catch {
    return { ...DEFAULTS }
  }
}

export const settings = reactive<Settings>(load())

const systemQuery = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(systemQuery.matches)
systemQuery.addEventListener('change', (e) => {
  systemDark.value = e.matches
})

/** 實際套用的明暗基底；自訂模式依背景亮度決定 */
export const resolvedTheme = computed<'dark' | 'light'>(() =>
  settings.mode === 'system' ? (systemDark.value ? 'dark' : 'light') : settings.mode === 'custom' ? customBase(settings.custom) : settings.mode,
)

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
const systemReduced = ref(motionQuery.matches)
motionQuery.addEventListener('change', (e) => {
  systemReduced.value = e.matches
})

/** 目前是否精簡動態：設定選「精簡」，或選「跟隨系統」且系統要求減少動態效果 */
export const reducedMotion = computed(() =>
  settings.motion === 'system' ? systemReduced.value : settings.motion === 'reduced',
)

/** 目前實際套用的主色調與壓在上面的文字色 */
export const accentTone = computed<AccentTone>(() => {
  if (settings.accent === CUSTOM_ACCENT) {
    return { accent: settings.customAccent, on: readableOn(settings.customAccent) }
  }
  const preset = ACCENTS.find((a) => a.id === settings.accent) ?? ACCENTS[0]
  return preset[resolvedTheme.value]
})

const CUSTOM_TOKEN_NAMES = Object.keys(customTokens(DEFAULT_CUSTOM))

watchEffect(() => {
  const root = document.documentElement
  root.dataset.theme = resolvedTheme.value
  root.dataset.motion = reducedMotion.value ? 'reduced' : 'full'
  root.dataset.grid = settings.grid ? 'on' : 'off'
  root.style.setProperty('--accent', accentTone.value.accent)
  root.style.setProperty('--on-accent', accentTone.value.on)
  // 自訂模式：從背景、前景推算的顏色寫成行內變數；白天、黑夜回到 style.css
  const tokens = settings.mode === 'custom' ? customTokens(settings.custom) : {}
  for (const name of CUSTOM_TOKEN_NAMES) {
    if (tokens[name]) root.style.setProperty(name, tokens[name])
    else root.style.removeProperty(name)
  }
  // 啟動畫面在 Vue 之前就要用對顏色
  try {
    localStorage.setItem(BOOT_CUSTOM_KEY, JSON.stringify({ theme: customBase(settings.custom), bg: settings.custom.bg, raise: customTokens(settings.custom)['--card'], fg: settings.custom.fg }))
  } catch {
    /* 無法寫入時啟動畫面用白天或黑夜的顏色 */
  }
})

watch(
  settings,
  (value) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    } catch {
      /* 無法寫入時僅本次有效 */
    }
  },
  { deep: true },
)

export function resetSettings() {
  Object.assign(settings, DEFAULTS, { notify: { ...NOTIFY_DEFAULTS }, custom: { ...DEFAULT_CUSTOM } })
}

// 多個分頁共用同一份設定：其他分頁改了就跟著更新（寫入相同內容不會再觸發）
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && e.newValue) Object.assign(settings, load())
})

export function isReducedMotion() {
  return reducedMotion.value
}
