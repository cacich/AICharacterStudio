/**
 * Esc 先交給最上層的浮層或正在輸入的欄位：原生彈窗（showModal）會自己關閉，展開的下拉選單也是，
 * 游標在輸入欄位裡時 Esc 只代表「不打了」。頁面層的 Esc（回上一層）要先問這裡，否則一次會連跳好幾層，
 * 打到一半的內容也會跟著頁面一起消失。
 */
const FIELD =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="range"]), textarea, select, [contenteditable=""], [contenteditable="true"]'

const overlayOpen = () => !!document.querySelector('dialog:modal, [popover]:popover-open')

/**
 * 游標在頁面上的輸入欄位裡。自繪的模態面板（aria-modal）不算：在面板裡按 Esc 是要關面板，和原生彈窗一致。
 */
export function escapeInField(e: KeyboardEvent) {
  if (e.key !== 'Escape') return false
  const target = e.target as Element | null
  return !!target?.matches?.(FIELD) && !target.closest('[aria-modal="true"]')
}

/** 這一下 Esc 屬於浮層或輸入欄位，頁面層不要處理。 */
export function escapeOwnedByOverlay(e: KeyboardEvent) {
  return e.key === 'Escape' && (overlayOpen() || escapeInField(e))
}

/* ---------- 同一下 Esc 開出來的確認框 ---------- */
// 「按 Esc 離開，有未儲存的變更就先問」會在按下時開確認框。若在這一下按鍵還沒處理完就 showModal，
// 瀏覽器會把同一下 Esc 當成要關掉剛開的彈窗，確認框一閃就消失。確認框用這裡的狀態判斷要不要晚一拍再開。
let held = false
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') held = true }, true)
window.addEventListener('keyup', (e) => { if (e.key === 'Escape') held = false }, true)
window.addEventListener('blur', () => { held = false })

/** Esc 正被按著（這一下按鍵還在處理中） */
export const escapeHeld = () => held

/**
 * 沒有浮層、游標在輸入欄位時的 Esc：離開這個欄位。
 * 欄位自己處理過（例如取消改名）就不再動它；搜尋框有內容時瀏覽器會先清空，留著游標讓人繼續打。
 * 回傳 true 表示這一下已經用掉。
 */
export function leaveFieldOnEscape(e: KeyboardEvent) {
  if (overlayOpen() || !escapeInField(e)) return false
  const field = e.target as HTMLInputElement
  const clearing = field.type === 'search' && field.value !== ''
  if (!e.defaultPrevented && !clearing) field.blur()
  return true
}
