/**
 * 功能大廳的入口清單，順序即顯示順序。
 * 這裡只放結構；名稱、說明等文字在 src/i18n 的各語言檔（features 區塊）。
 */
export const FEATURES = [
  // code：卡片上的英文代號；spans：次級介面暫定區塊各佔 12 欄中的幾欄
  { id: 'characters', code: 'CHARACTERS', spans: [3, 6, 3] },
  { id: 'generate', code: 'GENERATE', spans: [3, 5, 4, 4, 4, 4] },
  { id: 'workflows', code: 'WORKFLOWS', spans: [4, 8, 6, 6] },
  { id: 'assets', code: 'ASSETS', spans: [12, 8, 4] },
  { id: 'lora', code: 'LORA', spans: [5, 7, 4, 4, 4] },
  { id: 'references', code: 'REFERENCES', spans: [4, 8, 12] },
  { id: 'jobs', code: 'MONITOR', spans: [12, 8, 4] },
] as const

export type Feature = (typeof FEATURES)[number]
export type FeatureId = Feature['id']
