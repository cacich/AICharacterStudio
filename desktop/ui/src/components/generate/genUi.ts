/**
 * 圖片生成頁的浮層狀態：兩種製作方式共用同一組選圖面板、角色選擇器、放大檢視。
 * 集中在這裡，Esc 才能由內而外一層一層關。
 */
import { reactive } from 'vue'
import type { Round, Session, SlotImage, SlotKey } from '../../data/generateStore'
import { live as workstation } from '../../data/workstation'
import type { ReasonKey, TaskKind } from '../../i18n/sections/generate'

/** 選圖面板要把圖放到哪裡：配方的插槽，或對話輸入框的附件 */
export type PickTarget = SlotKey | 'attach'
export type DrawerKind = 'builder' | 'loras'

/** 要填進輸入框的內容；context 是隨訊息附帶、按送出才生效的設定（例如檢視哪一輪） */
export interface ComposeFill {
  text: string
  attach?: SlotImage[]
  context?: ComposeContext
}
export interface ComposeContext {
  label: string
  options: { reviewOnly?: boolean; feedback?: { round: Round; reasons: ReasonKey[]; note: string } }
}

/**
 * 「這次要做什麼」視窗裡的一個用途。ref: 參考帶入的原圖（新對話）；kind: 一般的起頭方式；
 * remix: 進行中的對話的換角與討論方向；reproduce、inpaint 分別是重現原圖與局部重繪。
 */
export type PurposeKey =
  | 'ref:style' | 'ref:swap' | 'ref:light' | 'ref:camera' | 'ref:pose' | 'reproduce'
  | `kind:${TaskKind}` | 'inpaint'
  | 'remix:swap' | 'remix:style' | 'remix:camera' | 'remix:light'

/** 進行中的對話能用哪些改編方向：有參考原圖才能換角；工作站版本才有三個討論方向 */
export function remixOptions(w: Session) {
  const art = !!(w.recipe.images.style?.artworkId || w.referenceArt)
  return { swap: art, discuss: workstation && !!(art || w.originalArtwork || w.referencePreset) }
}

export const genUi = reactive({
  /** 等待輸入框接手的填寫內容：新對話畫面或進行中的對話讀取後清掉 */
  compose: null as ComposeFill | null,
  /** 開著的下拉選單（同時只會有一個） */
  menu: null as string | null,
  picker: null as PickTarget | null,
  characters: false,
  /** 角色選擇器裡要標成「使用中」的角色 */
  characterId: null as string | null,
  /** 正在設定連線的助手 id */
  setup: null as string | null,
  /** 放大檢視中的圖片 id */
  lightbox: null as string | null,
  /** 手動配方的抽屜 */
  drawer: null as DrawerKind | null,
  /** 「這次要做什麼」視窗：new 是開新對話前、edit 是修改進行中的那一場 */
  task: null as { mode: 'new' | 'edit'; kind: TaskKind } | null,
  /** 視窗按套用後要接著做的用途（例如開換角視窗）：視窗收起後才放進來，新對話畫面或進行中的對話讀取後清掉 */
  purpose: null as PurposeKey | null,
  /** 正在改名的對話（清單或標題列，值是「位置:對話 id」） */
  renaming: null as string | null,
  /** 等待確認刪除的對話 id */
  removing: null as string | null,
  toast: '',
})

// DOM 元素與回呼不需要響應式，放在外面
let pickerOrigin: HTMLElement | null = null
let pickerDone: ((image: SlotImage) => void) | null = null
let charactersDone: ((id: string | null) => void) | null = null
let setupDone: ((id: string) => void) | null = null
let taskOrigin: HTMLElement | null = null
let toastTimer = 0

const rectOf = (el: HTMLElement | null) => (el?.isConnected ? el.getBoundingClientRect() : null)

/** 開啟選圖面板；origin 是被點的插槽卡片，面板會從它放大出來、關閉時縮回去 */
export function openPicker(target: PickTarget, origin: HTMLElement | null, done: (image: SlotImage) => void) {
  pickerOrigin = origin
  pickerDone = done
  genUi.menu = null
  genUi.picker = target
}

export function closePicker(image?: SlotImage) {
  if (image) pickerDone?.(image)
  pickerDone = null
  genUi.picker = null
}

/** 插槽卡片目前在畫面上的位置（已經不在畫面上就是 null） */
export const pickerOriginRect = () => rectOf(pickerOrigin)

/** 開啟角色選擇器；選了（或選「不指定」）才呼叫 done */
export function openCharacters(current: string | null, done: (id: string | null) => void) {
  charactersDone = done
  genUi.menu = null
  genUi.characterId = current
  genUi.characters = true
}

export function closeCharacters(choice?: { id: string | null }) {
  if (choice) charactersDone?.(choice.id)
  charactersDone = null
  genUi.characters = false
}

/** 開啟助手的連線設定；存了之後呼叫 done，由開啟的地方決定要不要切過去 */
export function openSetup(id: string, done?: (id: string) => void) {
  setupDone = done ?? null
  genUi.menu = null
  genUi.setup = id
}

export function closeSetup(savedId?: string) {
  if (savedId) setupDone?.(savedId)
  setupDone = null
  genUi.setup = null
}

/** 開啟「這次要做什麼」視窗；origin 是被點的摘要列或按鈕，視窗從它展開 */
export function openTask(mode: 'new' | 'edit', kind: TaskKind, origin: HTMLElement | null) {
  taskOrigin = origin
  genUi.menu = null
  genUi.task = { mode, kind }
}

export const taskOriginRect = () => rectOf(taskOrigin)

export function notify(text: string) {
  genUi.toast = text
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (genUi.toast = ''), 1900)
}

/**
 * 收起最上面的一層；有收起就回傳 true（Esc 用）。
 * 刪除對話的確認框是原生 <dialog>，Esc 由它自己的 cancel 事件經 closeDialog() 收起，不在這裡處理。
 */
export function dismissTop() {
  if (genUi.menu) genUi.menu = null
  else if (genUi.setup) closeSetup()
  else if (genUi.picker) closePicker()
  else if (genUi.characters) closeCharacters()
  else if (genUi.lightbox) genUi.lightbox = null
  else if (genUi.renaming) genUi.renaming = null
  else if (genUi.task) genUi.task = null
  else if (genUi.drawer) genUi.drawer = null
  else return false
  return true
}

/** 離開這一頁時全部收掉 */
export function resetGenUi() {
  window.clearTimeout(toastTimer)
  closePicker()
  closeCharacters()
  closeSetup()
  Object.assign(genUi, { menu: null, lightbox: null, drawer: null, task: null, purpose: null, renaming: null, removing: null, toast: '' })
}
