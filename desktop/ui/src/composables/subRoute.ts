/**
 * 次級介面以下的路由與頂列。
 * 網址是 #/<功能>/<第三層…>，第一段由 App 決定開哪個功能，後面的段落交給該功能自己處理。
 */
import { computed, reactive } from 'vue'

const read = () =>
  location.hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part))

const hashOf = (parts: string[]) => `#/${parts.map((part) => encodeURIComponent(part)).join('/')}`

export const route = reactive({ parts: read() })

window.addEventListener('hashchange', () => {
  route.parts = read()
  keepTrail()
})

/** 換頁。先同步更新狀態再改網址，畫面可以在同一個 tick 內換好（轉場需要）。 */
export function goTo(...parts: string[]) {
  route.parts = parts
  location.hash = hashOf(parts)
}

/* ---------- 跨工作區跳轉的來源 ---------- */

interface Origin {
  /** 來源畫面的名稱，顯示在返回鈕上 */
  label: string
  /** 來源畫面的網址 */
  hash: string
  /** 跳到的網址；只有停在這一頁時返回鈕才回來源 */
  arrival: string
}

/** 一路跳過來的來源，最後一筆是目前這一頁的來源 */
const trail = reactive<{ list: Origin[] }>({ list: [] })

/** 離開了跳轉抵達的頁面（回首頁、開別的功能）就不再記來源；往下進到它的子頁時先留著 */
function keepTrail() {
  const top = trail.list.at(-1)
  if (!top) return
  const now = hashOf(route.parts)
  if (now !== top.arrival && !now.startsWith(`${top.arrival}/`)) trail.list = []
}

/**
 * 從一個畫面跳到另一個功能或子頁，並記下來源：目的頁的返回鈕會顯示「回到〈label〉」。
 * from 預設是目前的網址；送出後原畫面已經沒有東西可回時，可以指定回到別處。
 */
export function travel(parts: string[], label: string, from = location.hash) {
  const arrival = hashOf(parts)
  trail.list.push({ label, hash: from && from !== '#' ? from : '#/', arrival })
  // 同一個功能內換頁要同步更新；換功能則等網址變了再一起換，原畫面才不會在淡出前先變樣
  if (parts[0] === route.parts[0]) goTo(...parts)
  else location.hash = arrival
}

/** 目前這一頁的來源；不是跳轉來的，或已經往下進到子頁時是 null */
export const origin = computed(() => {
  const top = trail.list.at(-1)
  return top && top.arrival === hashOf(route.parts) ? top : null
})

export function returnToOrigin() {
  const top = trail.list.pop()
  if (top) location.hash = top.hash
}

/**
 * 第三層畫面可以改寫頂列：標題換成自己的名稱，返回鈕改成回上一層。
 * 都是 null 時使用預設（功能名稱、回功能大廳）。離開時記得還原。
 */
export const subBar = reactive({
  guardLeave: null as ((action: () => void) => void) | null,
  title: null as string | null,
  backLabel: null as string | null,
  back: null as (() => void) | null,
})

export function resetSubBar() {
  subBar.guardLeave = null
  subBar.title = null
  subBar.backLabel = null
  subBar.back = null
}
