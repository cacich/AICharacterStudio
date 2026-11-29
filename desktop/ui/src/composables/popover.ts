/**
 * 下拉選單的水平位置：預設對齊按鈕左緣往右展開；
 * 右邊放不下就往左移到剛好放得下，左邊也一樣，確保不會被外框裁掉。
 * 外框是最近一個帶有 data-popover-bounds 的祖先（沒有就用整個視窗）。
 * 回傳相對於按鈕容器左緣的位移（px）。
 */
export function popoverLeft(anchor: HTMLElement, width: number) {
  const a = anchor.getBoundingClientRect()
  const bounds = anchor.closest('[data-popover-bounds]')?.getBoundingClientRect()
  const min = (bounds?.left ?? 0) + 8
  const max = Math.max(min, (bounds?.right ?? window.innerWidth) - 8 - width)
  return Math.round(Math.min(max, Math.max(min, a.left)) - a.left)
}
