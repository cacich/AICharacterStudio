/** 任務監控共用的數字格式，刻意不帶語言文字，四種語言通用。 */

const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')

/** 計時器樣式：00:19、12:04、1:02:33 */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const rest = `${pad((s % 3600) / 60)}:${pad(s % 60)}`
  return h ? `${h}:${rest}` : rest
}

/** 耗時：一分鐘內顯示到小數一位，超過改用計時器樣式 */
export function duration(seconds: number) {
  if (seconds <= 0) return '—'
  return seconds < 60 ? `${seconds.toFixed(1)} s` : clock(seconds)
}

export function gigabytes(mib: number) {
  return mib > 0 ? `${(mib / 1024).toFixed(1)} GB` : '—'
}

/** 今天只顯示時間，其他日子加上月／日 */
export function timestamp(ms: number) {
  const d = new Date(ms)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const today = new Date().setHours(0, 0, 0, 0)
  return ms >= today ? time : `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${time}`
}

/** 縮圖佔位用的漸層，依任務的色相產生 */
export function swatch(hue: number) {
  return `linear-gradient(135deg, hsl(${hue} 62% 62%), hsl(${(hue + 50) % 360} 48% 34%))`
}
