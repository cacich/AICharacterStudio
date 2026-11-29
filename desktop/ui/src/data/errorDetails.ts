import { ref } from 'vue'
import { defineSection } from '../i18n/section'

export const errorText = defineSection({
  'zh-TW': { title: '錯誤詳情', view: '查看詳情', close: '關閉', copy: '複製訊息', copied: '已複製', manual: '請選取訊息後複製', failed: '生成失敗' },
  'zh-CN': { title: '错误详情', view: '查看详情', close: '关闭', copy: '复制信息', copied: '已复制', manual: '请选择信息后复制', failed: '生成失败' },
  en: { title: 'Error details', view: 'View details', close: 'Close', copy: 'Copy message', copied: 'Copied', manual: 'Select the message to copy it', failed: 'Generation failed' },
  ja: { title: 'エラー詳細', view: '詳細を表示', close: '閉じる', copy: 'メッセージをコピー', copied: 'コピーしました', manual: 'メッセージを選択してコピーしてください', failed: '生成失敗' },
})

export const errorNotices = ref<string[]>([])
export const errorDetail = ref<{message: string, context: string} | null>(null)
const noticeTimers = new Map<string, number>()

export function dismissNotice(message: string) {
  window.clearTimeout(noticeTimers.get(message))
  noticeTimers.delete(message)
  errorNotices.value = errorNotices.value.filter(item => item !== message)
}

export function report(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (!errorNotices.value.includes(message)) errorNotices.value.push(message)
  window.clearTimeout(noticeTimers.get(message))
  noticeTimers.set(message, window.setTimeout(() => dismissNotice(message), 10_000))
}

export function showError(message: string, context = '') {
  dismissNotice(message)
  errorDetail.value = { message, context }
}
