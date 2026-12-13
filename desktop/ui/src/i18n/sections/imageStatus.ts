import { defineSection } from '../section'

export const text = defineSection({
  'zh-TW': {
    detail: '正在讀取任務參數…', detailError: '無法讀取任務參數', missing: '無法讀取原圖', saving: '儲存中', retry: '重試', show: '查看', dismiss: '略過',
    failed: (n: number) => `${n} 張標記未儲存`, conflict: (n: number) => `${n} 張已變更，保留最新狀態`,
    noPortrait: '自訂立繪已失效，尚無可用的替代圖', auto: '自訂立繪已失效，目前使用自動立繪', reassign: '重新指定',
  },
  'zh-CN': {
    detail: '正在读取任务参数…', detailError: '无法读取任务参数', missing: '无法读取原图', saving: '保存中', retry: '重试', show: '查看', dismiss: '忽略',
    failed: (n: number) => `${n} 张标记未保存`, conflict: (n: number) => `${n} 张已变更，保留最新状态`,
    noPortrait: '自定义立绘已失效，暂无可用的替代图', auto: '自定义立绘已失效，当前使用自动立绘', reassign: '重新指定',
  },
  en: {
    detail: 'Loading job parameters…', detailError: 'Could not load job parameters', missing: 'Original unavailable', saving: 'Saving', retry: 'Retry', show: 'View', dismiss: 'Dismiss',
    failed: (n: number) => `Unsaved marks (${n})`, conflict: (n: number) => `Kept latest changes (${n})`,
    noPortrait: 'The portrait is missing. No other images are available.', auto: 'The selected portrait is missing. Using automatic selection.', reassign: 'Choose portrait',
  },
  ja: {
    detail: 'タスクの設定を読み込み中…', detailError: 'タスクの設定を読み込めません', missing: '元画像を読み込めません', saving: '保存中', retry: '再試行', show: '表示', dismiss: '閉じる',
    failed: (n: number) => `${n} 枚のマークが未保存です`, conflict: (n: number) => `${n} 枚は更新済みのため最新の状態を保持しました`,
    noPortrait: '指定した立ち絵と代替画像が見つかりません', auto: '指定した立ち絵が見つからないため、自動選択中です', reassign: '再指定',
  },
})
