import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { DURATION } from '../../composables/motion'
import { isReducedMotion } from '../../composables/useSettings'
import { rosterSize, SKEW_TAN } from './shared'

/** 整數部分決定哪個角色排第一，捲動中的小數部分只平移整列，不複製角色。 */
export function useRosterRail(ids: Ref<string[]>, active: Ref<boolean>) {
  const viewport = ref<HTMLElement>()
  const rail = ref<HTMLElement>()
  const row = ref<HTMLElement>()
  const size = ref(rosterSize(window.innerWidth))
  const capacity = ref(1)
  const sideCount = ref(0)
  const slots = computed(() => Math.min(capacity.value, ids.value.length))
  const overflow = computed(() => ids.value.length > slots.value)
  const pitch = computed(() => size.value.frame + size.value.gap)
  const railStyle = computed(() => ({
    '--chr-w': size.value.frame + 'px',
    '--chr-wide': size.value.wide + 'px',
    '--chr-gap': size.value.gap + 'px',
    '--chr-slots': slots.value,
  }))
  const first = ref(0)
  const moving = ref(false)
  const wrap = (i: number) => {
    const n = ids.value.length
    return n ? ((i % n) + n) % n : 0
  }
  let position = 0
  let target = 0
  let raf = 0

  function place(at: number) {
    position = at
    first.value = wrap(Math.floor(at))
    if (row.value) row.value.style.translate = (Math.floor(at) - at) * pitch.value + 'px 0'
  }

  function stop(at = Math.round(position)) {
    cancelAnimationFrame(raf)
    raf = 0
    moving.value = false
    target = overflow.value ? wrap(at) : 0
    place(target)
  }

  function glide(to: number) {
    target = Math.round(to)
    if (isReducedMotion()) return stop(target)
    if (raf) return
    moving.value = true
    const step = () => {
      const diff = target - position
      if (Math.abs(diff) * pitch.value < 0.5) return stop(target)
      place(position + diff * 0.24)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }

  function move(dir: number) {
    if (active.value && overflow.value) glide(target + dir)
  }

  // 只有滑鼠停在邊緣才連續換位，點一下或觸控操作仍只移動一格。
  let edgeTimer = 0
  function leaveEdge() {
    window.clearInterval(edgeTimer)
    edgeTimer = 0
  }
  function enterEdge(e: PointerEvent, dir: number) {
    leaveEdge()
    if (e.pointerType !== 'mouse' || e.buttons || !active.value || !overflow.value) return
    edgeTimer = window.setInterval(() => move(dir), DURATION.move)
  }

  let wheelDelta = 0
  let lastWheel = 0
  function onWheel(e: WheelEvent) {
    if (!active.value || !overflow.value || e.ctrlKey) return
    leaveEdge()
    e.preventDefault()
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (e.timeStamp - lastWheel > 160 || delta * wheelDelta < 0) wheelDelta = 0
    lastWheel = e.timeStamp
    wheelDelta += delta * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? pitch.value : 1)
    if (Math.abs(wheelDelta) >= 60) {
      move(Math.sign(wheelDelta))
      wheelDelta = 0
    }
  }

  let drag: { id: number; x: number; start: number } | undefined
  let suppressClick = false
  function onPointerDown(e: PointerEvent) {
    if (!active.value || !overflow.value || !e.isPrimary || e.button !== 0) return
    stop()
    drag = { id: e.pointerId, x: e.clientX, start: position }
  }
  function onPointerMove(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    if (!e.buttons) return onPointerUp(e)
    const dx = drag.x - e.clientX
    if (!moving.value && Math.abs(dx) < 6) return
    rail.value!.setPointerCapture(e.pointerId)
    moving.value = true
    place(drag.start + dx / pitch.value)
  }
  function onPointerUp(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    drag = undefined
    if (!moving.value) return
    suppressClick = true
    window.setTimeout(() => { suppressClick = false }, 0)
    glide(position)
  }
  function onClickCapture(e: MouseEvent) {
    if (!suppressClick) return
    e.preventDefault()
    e.stopPropagation()
  }

  /** 方向鍵與角色檔案返回時，先確定目標在可見範圍內，再聚焦或量測。 */
  function reveal(id: string) {
    const at = ids.value.indexOf(id)
    if (at < 0 || !overflow.value) return
    if (wrap(at - first.value) >= slots.value) {
      stop(at === wrap(first.value - 1) ? at : at - slots.value + 1)
    }
  }
  async function onKeydown(e: KeyboardEvent) {
    if (!active.value || !ids.value.length || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if ((e.target as Element)?.closest?.('.chrr__bar, input, textarea, select, [contenteditable], dialog')) return
    e.preventDefault()
    leaveEdge()
    stop()
    const dir = e.key === 'ArrowRight' ? 1 : -1
    const current = document.activeElement?.closest<HTMLElement>('.chrs')?.dataset.chr
    const at = current ? ids.value.indexOf(current) : -1
    const id = ids.value[wrap(at < 0 ? first.value + (dir < 0 ? -1 : 0) : at + dir)]
    reveal(id)
    await nextTick()
    row.value?.querySelector<HTMLElement>(`[data-chr="${CSS.escape(id)}"] .chrs__open`)?.focus({ preventScroll: true })
  }

  watch(ids, (next, old) => {
    if (next.length === old.length && next.every((id, i) => id === old[i])) return
    leaveEdge()
    drag = undefined
    stop(0)
  })
  watch(active, enabled => {
    if (!enabled) { leaveEdge(); drag = undefined; stop() }
  })
  const resize = new ResizeObserver(([{ contentRect: { width, height } }]) => {
    if (!width) return // 角色檔案開啟時陣容會暫時隱藏
    size.value = rosterSize(width)
    const { frame, gap, wide } = size.value
    // 中間保留可完整展開的角色，兩側補到斜邊完全超出視窗為止。
    const available = width - Math.max(100, height * SKEW_TAN + 36) - (wide - frame)
    capacity.value = Math.max(1, Math.floor((available + gap) / pitch.value))
    const rest = capacity.value * pitch.value - gap
    sideCount.value = Math.ceil((width - rest + height * SKEW_TAN) / (2 * pitch.value))
    if (!overflow.value) { leaveEdge(); stop(0) }
  })
  onMounted(() => {
    resize.observe(viewport.value!)
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('blur', leaveEdge)
    document.addEventListener('visibilitychange', leaveEdge)
  })
  onBeforeUnmount(() => {
    leaveEdge()
    cancelAnimationFrame(raf)
    resize.disconnect()
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('blur', leaveEdge)
    document.removeEventListener('visibilitychange', leaveEdge)
  })
  return { viewport, rail, row, first, slots, sideCount, overflow, moving, railStyle, move, reveal, enterEdge, leaveEdge,
    onWheel, onPointerDown, onPointerMove, onPointerUp, onClickCapture }
}
