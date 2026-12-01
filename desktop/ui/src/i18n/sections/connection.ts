/**
 * 與本機工作站的連線狀態（四種語言）：頂列下方的斷線橫條與任務監控的連線指示。
 */
import { defineSection } from '../section'

export interface ConnectionText {
  /** 斷線橫條的說明 */
  lost: string
  /** 斷線橫條的按鈕 */
  retryNow: string
  /** 任務監控左下角，離線時取代「本機工作站已連線」 */
  offline: string
}

export const text = defineSection<ConnectionText>({
  'zh-TW': { lost: '與本機工作站失去連線，正在重試…', retryNow: '立即重試', offline: '連線中斷' },
  'zh-CN': { lost: '与本机工作站失去连接，正在重试…', retryNow: '立即重试', offline: '连接中断' },
  en: { lost: 'Lost connection to the local workstation. Retrying…', retryNow: 'Retry now', offline: 'Disconnected' },
  ja: { lost: 'ローカルのワークステーションとの接続が切れました。再試行しています…', retryNow: '今すぐ再試行', offline: '接続が切断されました' },
})
