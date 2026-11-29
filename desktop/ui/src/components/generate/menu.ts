/**
 * 下拉選單的開合與定位，GenSelect 與助手選擇器共用。
 * 清單掛在整頁的浮層 #gen-layer 上（不在會捲動的欄位裡），位置自己算：
 * 預設往下開，下面放不下就往上；左右超出就往內推。
 */
import { computed, nextTick, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'
import { genUi } from './genUi'

export function useMenu(minWidth = 190) {
  const id = useId()
  const open = computed(() => genUi.menu === id)
  const button = ref<HTMLElement>()
  const pop = ref<HTMLElement>()
  const place = reactive({ left: 0, top: 0, width: 0, maxHeight: 300, up: false })

  function measure() {
    const layer = document.getElementById('gen-layer')
    if (!layer || !button.value) return
    const a = button.value.getBoundingClientRect()
    const b = layer.getBoundingClientRect()
    const below = b.bottom - a.bottom - 14
    const above = a.top - b.top - 14
    place.up = below < 200 && above > below
    place.maxHeight = Math.max(140, Math.min(320, place.up ? above : below))
    place.width = Math.max(a.width, minWidth)
    place.left = Math.round(Math.min(Math.max(8, b.width - place.width - 8), Math.max(8, a.left - b.left)))
    place.top = Math.round(place.up ? a.top - b.top - 6 : a.bottom - b.top + 6)
  }

  async function toggle() {
    if (open.value) return (genUi.menu = null)
    measure()
    genUi.menu = id
    await nextTick()
    ;(pop.value?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus()
  }

  /** 收起清單；用鍵盤或選了選項時把焦點還給按鈕 */
  function close() {
    genUi.menu = null
    button.value?.focus()
  }

  /** 上下鍵在選項之間移動 */
  function onArrow(e: KeyboardEvent, delta: number) {
    const items = [...(pop.value?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const i = items.findIndex((item) => item === e.target || item.contains(e.target as Node))
    items[(i + delta + items.length) % items.length]?.focus()
  }

  function onOutside(e: Event) {
    const target = e.target as Node
    if (button.value?.contains(target) || pop.value?.contains(target)) return
    genUi.menu = null
  }

  // 開著的時候才監聽：點外面、外層捲動、視窗大小改變都收起來
  function listen(on: boolean) {
    if (on) {
      document.addEventListener('pointerdown', onOutside, true)
      document.addEventListener('scroll', onOutside, true)
      window.addEventListener('resize', onOutside)
    } else {
      document.removeEventListener('pointerdown', onOutside, true)
      document.removeEventListener('scroll', onOutside, true)
      window.removeEventListener('resize', onOutside)
    }
  }

  watch(open, (value) => {
    listen(value)
    // 用鍵盤（Esc）收起時，焦點回到按鈕上
    if (!value && pop.value?.contains(document.activeElement)) button.value?.focus()
  })

  onBeforeUnmount(() => {
    if (open.value) genUi.menu = null
    listen(false)
  })

  const popStyle = computed(() => ({ left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, maxHeight: `${place.maxHeight}px` }))

  return { open, button, pop, place, popStyle, toggle, close, onArrow }
}
