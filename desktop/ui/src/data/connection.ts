import { reactive } from 'vue'
import { StudioRequestError } from '../shared/http'

/**
 * 與本機工作站的連線狀態：頂列下方的斷線橫條與任務監控的連線指示共用。
 * 訊號來自 shared/catalogSync 的版本探測（事件連線中斷時會立刻補探測）。
 * 連續失敗 OFFLINE_AFTER 次才判定離線，避免一次逾時就閃出橫條；任何一次成功立刻回到連線。
 */
export const OFFLINE_AFTER = 3

export const connection = reactive({
  online: true,
  /** 連續失敗次數，成功一次就歸零 */
  failures: 0,
})

export function markOnline() {
  connection.failures = 0
  connection.online = true
}

export function markFailure() {
  connection.failures++
  if (connection.failures >= OFFLINE_AFTER) connection.online = false
}

/** 服務有回應（即使回報錯誤）就算連得上；只有網路錯誤或閘道錯誤才算斷線 */
export function isConnectionError(error: unknown) {
  return !(error instanceof StudioRequestError) || [502, 503, 504].includes(error.status)
}

let retryHandler: (() => void) | undefined

/** 由負責連線的模組註冊「立即重試」要做的事 */
export function onRetryConnection(handler: () => void) {
  retryHandler = handler
  return () => {
    if (retryHandler === handler) retryHandler = undefined
  }
}

export function retryConnection() {
  retryHandler?.()
}
