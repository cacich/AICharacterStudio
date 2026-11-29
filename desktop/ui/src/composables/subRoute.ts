/**
 * 次級介面以下的路由與頂列。
 * 網址是 #/<功能>/<第三層…>，第一段由 App 決定開哪個功能，後面的段落交給該功能自己處理。
 */
import { reactive } from 'vue'

const read = () =>
  location.hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part))

export const route = reactive({ parts: read() })

window.addEventListener('hashchange', () => (route.parts = read()))

/** 換頁。先同步更新狀態再改網址，畫面可以在同一個 tick 內換好（轉場需要）。 */
export function goTo(...parts: string[]) {
  route.parts = parts
  location.hash = `#/${parts.map((part) => encodeURIComponent(part)).join('/')}`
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
