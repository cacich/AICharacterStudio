import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue'

/**
 * 等高的 CSS Grid 保留自己的欄寬、間距與捲軸。只把視窗外的整列換成上下留白，
 * 所以開啟側欄、返回清單、用鍵盤跳到最後一張時，索引仍對應完整清單。
 */
export function useGridWindow<T>(items: Readonly<Ref<readonly T[]>>, selected?: () => number) {
  const scroller = ref<HTMLElement>()
  const grid = ref<HTMLElement>()
  const layout = shallowRef({ columns: 1, stride: 0, gap: 0, top: 0, height: 0 })
  const firstRow = ref(0)
  const buffer = 3
  // 已限制圖格數的長清單，連緩衝列一起載入縮圖，避免在剛捲進畫面時才發請求。
  const windowed = computed(() => items.value.length > 64 && layout.value.stride > 0)
  const range = computed(() => {
    const { columns, stride, height, gap } = layout.value
    const count = items.value.length
    if (!windowed.value) return { start: 0, end: stride ? count : 64, before: 0, height: undefined }
    const rows = Math.ceil(count / columns)
    const visible = Math.ceil(height / stride) + 1
    const at = Math.min(firstRow.value, Math.max(0, rows - visible))
    const start = Math.max(0, at - buffer)
    const end = Math.min(rows, at + visible + buffer)
    return { start: start * columns, end: end * columns, before: start * stride, height: (rows * stride - gap) + 'px' }
  })
  const visible = computed(() => items.value.slice(range.value.start, range.value.end))
  const space = computed(() => ({
    // 更新可見列時 DOM 會先移除舊圖。固定總高度，避免瀏覽器在這一刻把捲軸往上拉。
    // 精簡動態的全域極短轉場也會延後高度生效，跳到最後一列時會被舊捲動範圍截斷。
    paddingTop: range.value.before + 'px', height: range.value.height, alignContent: 'start', transitionProperty: 'none',
  }))

  function scroll() {
    const host = scroller.value
    const { top, stride } = layout.value
    if (host && stride) firstRow.value = Math.max(0, Math.floor((host.scrollTop - top) / stride))
  }

  function reveal(index: number) {
    const host = scroller.value
    const { columns, stride, top, height } = layout.value
    if (!host || !stride || index < 0) return
    const y = top + Math.floor(index / columns) * stride
    if (y < host.scrollTop) host.scrollTop = Math.max(0, y - 4)
    else if (y + stride > host.scrollTop + height) host.scrollTop = y + stride - height + 4
    scroll()
  }

  function measure() {
    const host = scroller.value, wall = grid.value
    if (!host || !wall || !wall.firstElementChild || !host.clientHeight) return
    const style = getComputedStyle(wall)
    const columns = style.gridTemplateColumns.split(' ').length
    const gap = parseFloat(style.rowGap) || 0
    const stride = parseFloat(getComputedStyle(wall.firstElementChild).height) + gap
    if (!stride) return
    const top = parseFloat(getComputedStyle(host).paddingTop) || 0
    const old = layout.value
    layout.value = { columns, stride, gap, top, height: host.clientHeight }
    if (old.stride && (old.columns !== columns || old.stride !== stride)) {
      // 右側面板展開時，優先保留正在看的圖。沒有選圖就維持原來的首列。
      const anchor = firstRow.value * old.columns
      const index = selected?.() ?? -1
      const inView = index >= anchor && index < anchor + Math.ceil(old.height / old.stride + 1) * old.columns
      const refocus = inView && wall.contains(document.activeElement)
      firstRow.value = Math.floor((inView ? index : anchor) / columns)
      void nextTick(() => {
        if (scroller.value !== host || grid.value !== wall) return
        if (!inView) host.scrollTop = Math.floor(anchor / columns) * stride
        reveal(inView ? index : anchor)
        if (refocus) focusTile(index)
      })
    } else {
      scroll()
      if (!old.stride && selected) void nextTick(() => reveal(selected()))
    }
  }

  watch([scroller, grid], ([host, wall], _, cleanup) => {
    if (!host || !wall) return
    host.addEventListener('scroll', scroll, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    measure()
    cleanup(() => { observer.disconnect(); host.removeEventListener('scroll', scroll) })
  }, { flush: 'post' })
  watch(() => items.value.length, (count, previous) => {
    if (!previous && count) measure()
    scroll()
  }, { flush: 'post' })
  function focusTile(index: number) {
    void nextTick(() => {
      if (selected?.() !== index) return
      grid.value?.children[index - range.value.start]?.querySelector<HTMLElement>('.otile__open')?.focus({ preventScroll: true })
    })
  }
  if (selected) watch(selected, index => {
    const focused = grid.value?.contains(document.activeElement)
    reveal(index)
    if (focused && index >= 0) focusTile(index)
  }, { flush: 'pre' })

  function reset() {
    if (scroller.value) scroller.value.scrollTop = 0
    firstRow.value = 0
  }
  return { scroller, grid, visible, space, reset, windowed }
}
