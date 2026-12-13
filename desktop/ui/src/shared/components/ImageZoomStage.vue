<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { text } from '../../i18n/sections/imageStatus'

const props = defineProps<{
  src?: string
  thumbnail?: string
  ratio?: number
  alt: string
  placeholder?: { background: string; ratio: number }
}>()
const emit = defineEmits<{ loaded: [size: { width: number; height: number }]; backdrop: [] }>()
const stage = ref<HTMLElement>()
const natural = ref({ width: 0, height: 0 })
const failed = ref(false)
watch(() => props.src, () => {
  natural.value = { width: 0, height: 0 }
  failed.value = false
})
const background = computed(() => {
  if (props.thumbnail && !natural.value.width) return 'center / contain no-repeat url(' + JSON.stringify(props.thumbnail) + ')'
  return props.placeholder?.background
})
const area = ref({ width: 0, height: 0 })
const scale = ref(1)
const offset = ref({ x: 0, y: 0 })
const zoomed = computed(() => scale.value > 1)
const fitted = computed(() => {
  const ratio = props.placeholder?.ratio || natural.value.width / natural.value.height ||
    (props.ratio && Number.isFinite(props.ratio) && props.ratio > 0 ? props.ratio : 1)
  const width = Math.min(area.value.width, area.value.height * ratio, natural.value.width || Infinity)
  return { width, height: width / ratio }
})
const nativeScale = computed(() => fitted.value.width ? natural.value.width / fitted.value.width : 1)

function loaded(event: Event) {
  const img = event.currentTarget as HTMLImageElement
  natural.value = { width: img.naturalWidth, height: img.naturalHeight }
  emit('loaded', natural.value)
}
function clampOffset(value: number, fittedLength: number) {
  // Keep the original fitted area covered, including when the image is smaller than the window.
  const limit = fittedLength * (scale.value - 1) / 2
  return Math.min(limit, Math.max(-limit, value))
}
function pan(x: number, y: number) {
  offset.value = { x: clampOffset(x, fitted.value.width), y: clampOffset(y, fitted.value.height) }
}
function zoom(to: number, anchor?: MouseEvent) {
  if (!stage.value || !fitted.value.width) return
  const next = Math.max(1, Math.min(Math.max(8, nativeScale.value), to))
  const factor = next / scale.value
  const rect = stage.value.getBoundingClientRect()
  const x = anchor ? anchor.clientX - rect.left - rect.width / 2 : 0
  const y = anchor ? anchor.clientY - rect.top - rect.height / 2 : 0
  scale.value = next
  pan(x + (offset.value.x - x) * factor, y + (offset.value.y - y) * factor)
}
function toggleNative() {
  const detailScale = nativeScale.value > 1 ? nativeScale.value : 2
  zoom(zoomed.value ? 1 : detailScale)
}
defineExpose({ zoomed, nativeScale, toggleNative })

function wheel(event: WheelEvent) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.value.height : 1
  zoom(scale.value * Math.exp(-event.deltaY * unit * 0.002), event)
}
let drag: { id: number; x: number; y: number; startX: number; startY: number } | undefined
const dragging = ref(false)
let suppressClick = false
function down(event: PointerEvent) {
  if (drag || event.button !== 0 || !event.isPrimary) return
  suppressClick = false
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: offset.value.x, startY: offset.value.y }
  const surface = event.currentTarget as HTMLElement
  surface.setPointerCapture(event.pointerId)
}
function move(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  if (!dragging.value && Math.hypot(dx, dy) < 4) return
  suppressClick = true
  dragging.value = true
  pan(drag.startX + dx, drag.startY + dy)
}
function release(event: PointerEvent) {
  if (event.pointerId !== drag?.id) return
  drag = undefined
  dragging.value = false
}
function click(event: MouseEvent) {
  if (!suppressClick || event.detail === 0) zoom(zoomed.value ? 1 : 2, event.detail ? event : undefined)
  suppressClick = false
}
let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    area.value = { width: entry.contentRect.width, height: entry.contentRect.height }
    pan(offset.value.x, offset.value.y)
  })
  observer.observe(stage.value!)
})
onBeforeUnmount(() => observer.disconnect())
</script>

<template>
  <div ref="stage" class="zoom-stage" @wheel.stop.prevent="wheel" @click.self="emit('backdrop')">
    <button class="zoom-surface" type="button" :aria-label="alt" :aria-pressed="zoomed"
      :class="{ zoomed, dragging }"
      :style="{ width: fitted.width + 'px', height: fitted.height + 'px', background,
        transform: 'translate(' + offset.x + 'px, ' + offset.y + 'px) scale(' + scale + ')' }"
      @pointerdown="down" @pointermove="move" @pointerup="release" @lostpointercapture="release" @pointercancel="release" @click.stop="click">
      <img v-if="src && !failed" :key="src" :src="src" :alt="alt" draggable="false" decoding="async" fetchpriority="high" @load="loaded" @error="failed = true" />
      <span v-if="failed" role="status">{{ text.missing }}</span>
    </button>
  </div>
</template>

<style scoped>
.zoom-stage { display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; min-width: 0; min-height: 0; overflow: hidden; touch-action: none; overscroll-behavior: contain }
.zoom-stage .zoom-surface { display: block; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; cursor: zoom-in; touch-action: none; user-select: none }
.zoom-stage .zoom-surface.zoomed { cursor: grab }
.zoom-stage .zoom-surface.dragging { cursor: grabbing }
.zoom-surface span { padding: 4px 8px; background: var(--card); color: var(--bad) }
.zoom-surface img { display: block; width: 100%; height: 100%; max-width: none; max-height: none }
</style>
