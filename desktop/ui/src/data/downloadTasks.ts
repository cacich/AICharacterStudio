/**
 * 參考資源下載模型與 LoRA 的進度。
 *
 * 每次下載是一筆 records（kind 'download'），由執行下載的後端程序寫入，跟其他紀錄一樣同步到每個分頁。
 * 畫面上的進度一律從這些紀錄算出來，不放在元件裡：離開再回來、整頁重新整理，看到的都一樣。
 */
import { computed, ref, watch } from 'vue'
import { desk, fail, recordsOf } from './production'
import { live, type RecordRow } from './workstation'
import type { DownloadStatusKey } from '../i18n/sections/downloads'

export type DownloadStatus = DownloadStatusKey

export interface DownloadTask {
  id: string
  resource: 'model' | 'lora'
  /** 參考圖 ID */
  art: string
  /** 參考圖清單上的名稱（前端送出安裝時的 name） */
  name: string
  file: string
  /** 相對於 shared_models 的目標路徑 */
  target: string
  /** 來源網頁或主機名稱 */
  source: string
  received: number
  /** 伺服器沒給大小時是 null */
  total: number | null
  /** 位元組／秒，後端平滑過 */
  speed: number | null
  /** epoch 秒 */
  started: number
  updated: number
  status: DownloadStatus
  error?: string
}

/** running／cancelling 超過這麼久沒更新，表示下載程序已經不在（服務重啟、電腦休眠） */
export const STALE_SECONDS = 60

/** 每秒更新一次的現在時間：有進行中的下載時才走，用來判斷中斷 */
const clock = ref(Date.now() / 1000)

const ACTIVE = new Set(['running', 'cancelling'])
const KNOWN = new Set<DownloadStatus>(['running', 'cancelling', 'done', 'failed', 'cancelled'])

function toTask(record: RecordRow, now: number): DownloadTask {
  const d = record.data || {}
  const updated = Number(d.updated || d.started || record.created) || 0
  let status = (KNOWN.has(record.status as DownloadStatus) ? record.status : 'failed') as DownloadStatus
  if (ACTIVE.has(status) && updated < now - STALE_SECONDS) status = 'interrupted'
  return {
    id: record.id, resource: d.resource === 'model' ? 'model' : 'lora', art: String(d.art || ''), name: String(d.name || d.file || ''),
    file: String(d.file || ''), target: String(d.target || ''), source: String(d.source || ''),
    received: Number(d.received) || 0, total: Number(d.total) > 0 ? Number(d.total) : null,
    speed: Number(d.speed) > 0 ? Number(d.speed) : null, started: Number(d.started || record.created) || 0, updated,
    status, error: d.error ? String(d.error) : undefined,
  }
}

/** 所有下載，新的在前 */
export const downloadTasks = computed<DownloadTask[]>(() => {
  const now = clock.value
  return recordsOf('download').map((record) => toTask(record, now)).sort((a, b) => b.started - a.started)
})

export const isActive = (task?: DownloadTask) => !!task && (task.status === 'running' || task.status === 'cancelling')
export const activeDownloads = computed(() => downloadTasks.value.filter(isActive).length)

/** 參考圖上某個模型或 LoRA 最近一次的下載 */
export function findDownload(resource: 'model' | 'lora', art: string, name: string) {
  return downloadTasks.value.find((task) => task.resource === resource && task.art === art && task.name === name)
}

export async function cancelDownload(id: string) {
  try { await desk('cancelDownload', { id }) } catch (error) { fail(error) }
}

export async function clearDownloads() {
  try { await desk('clearDownloads') } catch (error) { fail(error) }
}

/** 位元組換成 GiB／MiB／KiB；大檔案留兩位小數，看得出在動 */
export function formatBytes(bytes: number) {
  const units = [['GiB', 1024 ** 3, 2], ['MiB', 1024 ** 2, 1], ['KiB', 1024, 0]] as const
  for (const [unit, size, digits] of units) if (bytes >= size) return `${(bytes / size).toFixed(digits)} ${unit}`
  return `${Math.max(0, Math.round(bytes))} B`
}

export interface DownloadView {
  /** 0–100；不知道總量時是 null（進度條改成不定長度） */
  percent: number | null
  received: string
  total: string | null
  speed: string | null
  /** 剩餘秒數；算不出來時是 null */
  remaining: number | null
}

export function downloadView(task: DownloadTask): DownloadView {
  const total = task.total
  const done = task.status === 'done'
  const percent = total ? Math.min(100, Math.floor((task.received / total) * 100)) : done ? 100 : null
  const running = isActive(task)
  return {
    percent: done ? 100 : percent,
    received: formatBytes(task.received),
    total: total ? formatBytes(total) : null,
    speed: running && task.speed ? formatBytes(task.speed) : null,
    remaining: running && total && task.speed ? Math.max(0, (total - task.received) / task.speed) : null,
  }
}

let watching = false
/**
 * 在 App 啟動、目錄同步開始後呼叫一次：
 * - 下載完成時（不論使用者在哪個畫面）重新整理一次目錄，參考資源的安裝狀態、LoRA 與模型清單跟著更新；
 * - 有進行中的下載時每秒走時鐘，超過時限沒更新的顯示為已中斷，並請後端把它標成失敗、清掉暫存檔。
 */
export function watchDownloads(refresh: () => Promise<unknown>) {
  if (watching || !live) return
  watching = true
  const seen = new Map(downloadTasks.value.map((task) => [task.id, task.status]))
  const swept = new Set<string>()
  let timer = 0
  watch(downloadTasks, (list) => {
    let finished = false
    const ids = new Set<string>()
    for (const task of list) {
      ids.add(task.id)
      if (task.status === 'done' && seen.get(task.id) !== 'done') finished = true
      seen.set(task.id, task.status)
      if (task.status === 'interrupted' && !swept.has(task.id)) {
        swept.add(task.id)
        void desk('downloadsSweep').catch(fail)
      }
    }
    for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id)
    if (!finished) return
    // 同一批完成只重新整理一次
    clearTimeout(timer)
    timer = window.setTimeout(() => void refresh().catch(fail), 300)
  })
  let ticking = 0
  watch(() => downloadTasks.value.some((task) => ACTIVE.has(recordStatus(task))), (active) => {
    clearInterval(ticking)
    ticking = 0
    clock.value = Date.now() / 1000
    if (active) ticking = window.setInterval(() => { clock.value = Date.now() / 1000 }, 1000)
  }, { immediate: true })
}

/** 時鐘要看紀錄本身的狀態：已顯示為中斷的那筆，後端還沒改之前也要繼續走 */
function recordStatus(task: DownloadTask) {
  return task.status === 'interrupted' ? 'running' : task.status
}
