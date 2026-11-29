/**
 * Esc 先交給最上層的浮層：開著的彈窗（showModal）會自己關閉，展開的下拉選單會自己收起。
 * 各頁「按 Esc 回上一層」的快捷鍵遇到這兩種情況時不處理，否則會整頁跳走。
 */
export function escapeOwnedByOverlay(e: KeyboardEvent) {
  return e.key === 'Escape' && !!document.querySelector('dialog:modal, [popover]:popover-open')
}
