import { effectScope, reactive, watch } from 'vue'

/**
 * 會記在瀏覽器裡的介面狀態（面板位置、寬度、開關）。
 * 和 useSettings 的使用者偏好分開，避免「恢復預設值」把版面也清掉。
 */
const shared = new Map<string,object>()
window.addEventListener('storage', event => {
  if (!event.key || !event.newValue) return
  const state=shared.get(event.key)
  if (state) try { Object.assign(state,JSON.parse(event.newValue)) } catch { /* Ignore invalid preferences. */ }
})
export function usePersisted<T extends object>(key: string, defaults: T): T {
  const storageKey = `character-studio-ui:${key}`
  if (shared.has(storageKey)) return shared.get(storageKey) as T
  let saved: Partial<T> = {}
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Partial<T>
  } catch {
    /* 讀不到就用預設值 */
  }
  const state = reactive({ ...defaults, ...saved }) as T
  const sharedRecent = key === 'assets-recent-characters'
  if (sharedRecent) shared.set(storageKey,state)
  const persist = () => watch(
    () => ({ ...state }),
    (value) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value))
      } catch {
        /* 無法寫入時僅本次有效 */
      }
    },
  )
  if (sharedRecent) effectScope(true).run(persist)
  else persist()
  return state
}
