import { defineSection } from '../section'

export const text = defineSection({
  'zh-TW': {
    title: '自訂配色', hint: '卡片、次要文字與線條會依這兩個顏色自動調配',
    bg: '背景', bgHint: '設定應用程式內容的背景顏色', fg: '前景', fgHint: '選擇主要文字顏色',
    reset: '恢復預設配色', low: (ratio: string) => `前景與背景的對比只有 ${ratio}:1，文字可能不易閱讀，建議至少 4.5:1。`,
  },
  'zh-CN': {
    title: '自定义配色', hint: '卡片、次要文字与线条会依这两个颜色自动调配',
    bg: '背景', bgHint: '设置应用内容的背景颜色', fg: '前景', fgHint: '选择主要文字颜色',
    reset: '恢复默认配色', low: (ratio: string) => `前景与背景的对比只有 ${ratio}:1，文字可能不易阅读，建议至少 4.5:1。`,
  },
  en: {
    title: 'Custom colors', hint: 'Cards, secondary text, and lines are derived from these two colors',
    bg: 'Background', bgHint: 'Set the background color of app content', fg: 'Foreground', fgHint: 'Choose the main text color',
    reset: 'Restore default colors', low: (ratio: string) => `Foreground and background contrast is only ${ratio}:1, so text may be hard to read. Aim for at least 4.5:1.`,
  },
  ja: {
    title: 'カスタム配色', hint: 'カード、補助テキスト、線はこの 2 色から自動で調整されます',
    bg: '背景', bgHint: 'アプリの背景色を設定', fg: '前景', fgHint: 'メインの文字色を選択',
    reset: '既定の配色に戻す', low: (ratio: string) => `前景と背景のコントラストが ${ratio}:1 しかなく、文字が読みにくい可能性があります。4.5:1 以上をおすすめします。`,
  },
})
