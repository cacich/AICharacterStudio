/**
 * 參考資源下載模型與 LoRA 的進度文字（四種語言）：參考圖詳情的下載列、任務監控的「下載」區與頂列捷徑。
 */
import { defineSection } from '../section'

export type DownloadStatusKey = 'running' | 'cancelling' | 'done' | 'failed' | 'cancelled' | 'interrupted'

export interface DownloadsText {
  /** 任務監控的區塊標題 */
  title: string
  resource: { model: string; lora: string }
  status: Record<DownloadStatusKey, string>
  cancel: string
  /** 清除已結束（完成、失敗、取消、中斷）的紀錄 */
  clear: string
  openReference: string
  /** 伺服器沒給檔案大小 */
  unknownTotal: string
  /** 已下載 / 總量 */
  of: (received: string, total: string) => string
  speed: (value: string) => string
  remaining: (seconds: number) => string
  /** 已送出下載、還沒開始收到資料 */
  preparing: string
  /** 參考圖詳情：上一次下載沒有完成的原因 */
  failedNote: (reason: string) => string
  cancelledNote: string
  interruptedNote: string
  /** 失敗後重新下載的提示（按鈕在展開的詳情裡） */
  retryHint: string
  /** 進度條的無障礙名稱 */
  progressLabel: (name: string) => string
  /** 頂列任務捷徑：進行中的下載 */
  chip: (count: number) => string
  /** 任務監控下載列的完成大小 */
  size: (value: string) => string
}

/** 剩餘秒數拆成時、分、秒；有小時就不顯示秒 */
const clock = (seconds: number, unit: (value: number, kind: 'h' | 'm' | 's') => string, sep: string) => {
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours) return [unit(hours, 'h'), unit(minutes, 'm')].join(sep)
  if (minutes) return [unit(minutes, 'm'), unit(rest, 's')].join(sep)
  return unit(rest, 's')
}
const cjk = (labels: Record<'h' | 'm' | 's', string>) => (value: number, kind: 'h' | 'm' | 's') => `${value} ${labels[kind]}`

export const text = defineSection<DownloadsText>({
  'zh-TW': {
    title: '下載',
    resource: { model: '模型', lora: 'LoRA' },
    status: { running: '下載中', cancelling: '取消中…', done: '已完成', failed: '失敗', cancelled: '已取消', interrupted: '已中斷' },
    cancel: '取消',
    clear: '清除已結束',
    openReference: '開啟參考圖',
    unknownTotal: '大小未知',
    of: (received, total) => `${received} / ${total}`,
    speed: (value) => `${value}/s`,
    remaining: (seconds) => `剩 ${clock(seconds, cjk({ h: '小時', m: '分', s: '秒' }), ' ')}`,
    preparing: '準備下載…',
    failedNote: (reason) => `下載失敗：${reason}`,
    cancelledNote: '已取消下載。',
    interruptedNote: '下載已中斷（服務重新啟動或電腦休眠）。',
    retryHint: '展開可重新下載',
    progressLabel: (name) => `${name} 的下載進度`,
    chip: (count) => `下載 ${count}`,
    size: (value) => `共 ${value}`,
  },
  'zh-CN': {
    title: '下载',
    resource: { model: '模型', lora: 'LoRA' },
    status: { running: '下载中', cancelling: '取消中…', done: '已完成', failed: '失败', cancelled: '已取消', interrupted: '已中断' },
    cancel: '取消',
    clear: '清除已结束',
    openReference: '打开参考图',
    unknownTotal: '大小未知',
    of: (received, total) => `${received} / ${total}`,
    speed: (value) => `${value}/s`,
    remaining: (seconds) => `剩余 ${clock(seconds, cjk({ h: '小时', m: '分', s: '秒' }), ' ')}`,
    preparing: '准备下载…',
    failedNote: (reason) => `下载失败：${reason}`,
    cancelledNote: '已取消下载。',
    interruptedNote: '下载已中断（服务重新启动或电脑休眠）。',
    retryHint: '展开可重新下载',
    progressLabel: (name) => `${name} 的下载进度`,
    chip: (count) => `下载 ${count}`,
    size: (value) => `共 ${value}`,
  },
  en: {
    title: 'Downloads',
    resource: { model: 'Model', lora: 'LoRA' },
    status: { running: 'Downloading', cancelling: 'Cancelling…', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted' },
    cancel: 'Cancel',
    clear: 'Clear finished',
    openReference: 'Open reference',
    unknownTotal: 'size unknown',
    of: (received, total) => `${received} / ${total}`,
    speed: (value) => `${value}/s`,
    remaining: (seconds) => `${clock(seconds, (value, kind) => `${value}${kind}`, ' ')} left`,
    preparing: 'Preparing download…',
    failedNote: (reason) => `Download failed: ${reason}`,
    cancelledNote: 'Download cancelled.',
    interruptedNote: 'Download interrupted (the service restarted or the computer slept).',
    retryHint: 'Expand to download again',
    progressLabel: (name) => `Download progress of ${name}`,
    chip: (count) => `${count} downloading`,
    size: (value) => `${value} total`,
  },
  ja: {
    title: 'ダウンロード',
    resource: { model: 'モデル', lora: 'LoRA' },
    status: { running: 'ダウンロード中', cancelling: '取り消し中…', done: '完了', failed: '失敗', cancelled: '取り消し', interrupted: '中断' },
    cancel: '取り消す',
    clear: '終了分をクリア',
    openReference: '参考画像を開く',
    unknownTotal: 'サイズ不明',
    of: (received, total) => `${received} / ${total}`,
    speed: (value) => `${value}/s`,
    remaining: (seconds) => `残り ${clock(seconds, cjk({ h: '時間', m: '分', s: '秒' }), ' ')}`,
    preparing: 'ダウンロードの準備中…',
    failedNote: (reason) => `ダウンロード失敗：${reason}`,
    cancelledNote: 'ダウンロードを取り消しました。',
    interruptedNote: 'ダウンロードが中断されました（サービスの再起動またはスリープ）。',
    retryHint: '展開すると再ダウンロードできます',
    progressLabel: (name) => `${name} のダウンロード進行状況`,
    chip: (count) => `ダウンロード ${count}`,
    size: (value) => `合計 ${value}`,
  },
})
