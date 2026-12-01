<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AnnotationColorPicker from './AnnotationColorPicker.vue'
import { text as sectionText } from '../i18n/sections/generate'

const props = defineProps<{ src: string; file: string; saveLabel: string; save: (file: File) => Promise<void>
  /** 另外提供「轉成遮罩重繪」與「標記交給 Gemini」；由父層接手後續流程 */
  convert?: { mask: (file: File, ratio: number) => Promise<void>; handoff: (file: File) => void } }>()
const emit = defineEmits<{ cancel: []; saved: []; busy: [value: boolean] }>()
type Tool = 'pen' | 'ellipse' | 'text'
type Point = { x: number; y: number }
type Mark = { tool: Tool; points: Point[]; color: string; width: number; text: string }
const t = sectionText
const canvas = ref<HTMLCanvasElement>()
const toolbar = ref<HTMLFieldSetElement>()
const base = new Image()
const ready = ref(false)
const busy = ref(false)
const error = ref('')
const tool = ref<Tool>('pen')
const sampling = ref(false)
const color = ref('#ff3434')
const width = ref(4)
const label = ref('')
const count = ref(0)
const marks: Mark[] = []
const total = ref(0)
let active: Mark | undefined
let pointer: number | undefined
let dialog: HTMLDialogElement | null

function shortcut(event: KeyboardEvent) {
  if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.isComposing || event.key.toLowerCase() !== 'z') return
  const target = event.target
  if (target instanceof HTMLElement && (target.isContentEditable || target.matches('textarea, input:not([type]), input[type="text"]'))) return
  event.preventDefault()
  event.stopPropagation()
  undo(-1)
}

onMounted(async () => {
  dialog = canvas.value?.closest('dialog') ?? null
  dialog?.addEventListener('keydown', shortcut)
  toolbar.value?.querySelector('button')?.focus()
  base.src = props.src
  try {
    await base.decode()
    if (!canvas.value) return
    canvas.value.width = base.naturalWidth
    canvas.value.height = base.naturalHeight
    ready.value = true
    paint()
  } catch { error.value = t.value.annotate.readFailed }
})
onBeforeUnmount(() => dialog?.removeEventListener('keydown', shortcut))

function paint() {
  const surface = canvas.value
  const ctx = surface?.getContext('2d')
  if (!surface || !ctx || !ready.value) return
  ctx.clearRect(0, 0, surface.width, surface.height)
  ctx.drawImage(base, 0, 0)
  for (const mark of active ? [...marks.slice(0, count.value), active] : marks.slice(0, count.value)) {
    const start = mark.points[0]
    const end = mark.points[mark.points.length - 1]
    ctx.strokeStyle = ctx.fillStyle = mark.color
    ctx.lineWidth = mark.width
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.beginPath()
    if (mark.tool === 'text') {
      ctx.font = 'bold ' + (mark.width * 5) + 'px sans-serif'
      ctx.textBaseline = 'top'
      ctx.fillText(mark.text, start.x, start.y)
    } else if (mark.tool === 'ellipse') {
      ctx.ellipse((start.x + end.x) / 2, (start.y + end.y) / 2, Math.abs(end.x - start.x) / 2, Math.abs(end.y - start.y) / 2, 0, 0, 2 * Math.PI)
      ctx.stroke()
    } else if (mark.points.length === 1) {
      ctx.arc(start.x, start.y, mark.width / 2, 0, 2 * Math.PI)
      ctx.fill()
    } else {
      ctx.moveTo(start.x, start.y)
      for (const point of mark.points.slice(1)) ctx.lineTo(point.x, point.y)
      ctx.stroke()
    }
  }
}

function point(event: PointerEvent) {
  const surface = canvas.value!
  const rect = surface.getBoundingClientRect()
  return { x: (event.clientX - rect.left) * surface.width / rect.width, y: (event.clientY - rect.top) * surface.height / rect.height }
}
function beginSampling() {
  error.value = ''
  sampling.value = true
  canvas.value?.focus({ preventScroll: true })
}
function sampleColor(surface: HTMLCanvasElement, location: Point) {
  const x = Math.max(0, Math.min(surface.width - 1, Math.floor(location.x)))
  const y = Math.max(0, Math.min(surface.height - 1, Math.floor(location.y)))
  try {
    const pixel = surface.getContext('2d')!.getImageData(x, y, 1, 1).data
    if (!pixel[3]) {
      error.value = t.value.annotate.transparent
      return
    }
    color.value = '#' + Array.from(pixel.subarray(0, 3), value => value.toString(16).padStart(2, '0')).join('')
    sampling.value = false
  } catch {
    error.value = t.value.annotate.pixelsFailed
    sampling.value = false
  }
}
function cancelSampling(event: KeyboardEvent) {
  if (!sampling.value) return
  event.preventDefault()
  event.stopPropagation()
  sampling.value = false
  error.value = ''
}
function start(event: PointerEvent) {
  if (!ready.value || busy.value || pointer !== undefined || event.button !== 0) return
  error.value = ''
  const surface = canvas.value!
  surface.focus({ preventScroll: true })
  if (sampling.value) {
    sampleColor(surface, point(event))
    return
  }
  if (tool.value === 'text' && !label.value.trim()) { error.value = t.value.annotate.needText; return }
  pointer = event.pointerId
  surface.setPointerCapture(pointer)
  active = { tool: tool.value, points: [point(event)], color: color.value, width: width.value * surface.width / surface.getBoundingClientRect().width, text: label.value.trim() }
  paint()
}
function move(event: PointerEvent) {
  if (!active || event.pointerId !== pointer || active.tool === 'text') return
  const end = point(event)
  if (active.tool === 'ellipse') active.points[1] = end
  else if (active.points.at(-1)?.x !== end.x || active.points.at(-1)?.y !== end.y) active.points.push(end)
  paint()
}
function finish(event: PointerEvent) {
  if (!active || event.pointerId !== pointer) return
  move(event)
  marks.splice(count.value, marks.length - count.value, active)
  count.value = total.value = marks.length
  release(event)
}
function release(event: PointerEvent) {
  if (event.pointerId !== pointer) return
  pointer = undefined
  active = undefined
  paint()
}
function undo(delta: number) {
  if (active || busy.value) return
  count.value = Math.min(total.value, Math.max(0, count.value + delta))
  paint()
}
const maskable = computed(() => marks.slice(0, count.value).some(mark => mark.tool !== 'text'))

/**
 * 把畫筆與畫圈轉成重繪遮罩：輸出原圖，標記範圍挖成透明（和「繪製遮罩」相同的格式）。
 * 畫圈填滿整個橢圓；畫筆頭尾接近時視為圈選並填滿，否則沿筆跡加粗；文字不算範圍。
 */
function maskFile() {
  const surface = document.createElement('canvas')
  surface.width = base.naturalWidth
  surface.height = base.naturalHeight
  const ctx = surface.getContext('2d')!
  ctx.drawImage(base, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'
  const reach = Math.max(16, Math.hypot(surface.width, surface.height) * 0.012)
  for (const mark of marks.slice(0, count.value)) {
    if (mark.tool === 'text') continue
    const start = mark.points[0]
    const end = mark.points[mark.points.length - 1]
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(mark.width * 3, reach)
    ctx.beginPath()
    if (mark.tool === 'ellipse') {
      ctx.ellipse((start.x + end.x) / 2, (start.y + end.y) / 2, Math.abs(end.x - start.x) / 2, Math.abs(end.y - start.y) / 2, 0, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      continue
    }
    if (mark.points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth, 0, 2 * Math.PI)
      ctx.fill()
      continue
    }
    ctx.moveTo(start.x, start.y)
    for (const point of mark.points.slice(1)) ctx.lineTo(point.x, point.y)
    if (Math.hypot(end.x - start.x, end.y - start.y) <= reach * 4 && mark.points.length > 3) {
      ctx.closePath()
      ctx.fill()
    }
    ctx.stroke()
  }
  return new Promise<File>((resolve, reject) => surface.toBlob(result => result
    ? resolve(new File([result], props.file.replace(/\.[^.]+$/, '').replace(/-標記$/, '') + '-重繪遮罩.png', { type: 'image/png' }))
    : reject(Error(t.value.annotate.maskFailed)), 'image/png'))
}

async function toMask() {
  if (!props.convert || !maskable.value || busy.value || active) return
  busy.value = true
  emit('busy', true)
  try {
    await props.convert.mask(await maskFile(), base.naturalWidth / base.naturalHeight)
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { busy.value = false; emit('busy', false) }
}

async function toHandoff() {
  if (!props.convert || !count.value || !canvas.value || busy.value || active) return
  try {
    const blob = await new Promise<Blob>((resolve, reject) => canvas.value!.toBlob(result => result ? resolve(result) : reject(Error(t.value.annotate.markedFailed)), 'image/png'))
    props.convert.handoff(new File([blob], props.file.replace(/\.[^.]+$/, '').replace(/-標記$/, '') + '-標記.png', { type: 'image/png' }))
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
}

async function save() {
  if (!count.value || !canvas.value || busy.value || active) return
  busy.value = true
  emit('busy', true)
  try {
    const blob = await new Promise<Blob>((resolve, reject) => canvas.value!.toBlob(result => result ? resolve(result) : reject(Error(t.value.annotate.markedFailed)), 'image/png'))
    const name = props.file.replace(/\.[^.]+$/, '').replace(/-標記$/, '') + '-標記.png'
    await props.save(new File([blob], name, { type: 'image/png' }))
    emit('saved')
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { busy.value = false; emit('busy', false) }
}
</script>

<template>
  <div class="editor-stage">
    <canvas ref="canvas" v-show="ready" :class="{ sampling }" tabindex="-1" :aria-label="t.annotate.canvas" @keydown.esc="cancelSampling" @pointerdown.prevent="start" @pointermove="move" @pointerup="finish" @lostpointercapture="release" @pointercancel="release" />
  </div>
  <p v-if="error" role="alert">{{ error }}</p>
  <fieldset ref="toolbar" class="tools" :aria-label="t.annotate.tools" :disabled="busy" @keydown.esc="cancelSampling">
    <button v-for="choice in (['pen', 'ellipse', 'text'] as const)" :key="choice" type="button" :aria-pressed="!sampling && choice === tool" @click="sampling = false; tool = choice">{{ t.annotate.toolNames[choice] }}</button>
    <input v-if="tool === 'text'" v-model="label" :aria-label="t.annotate.label" :placeholder="t.annotate.labelPlaceholder" @keydown.enter.stop.prevent />
    <AnnotationColorPicker v-model="color" :sampling="sampling" @sample="beginSampling" @cancel-sample="sampling = false" />
    <label>{{ t.annotate.width }} <input type="range" min="1" max="12" v-model.number="width" :aria-label="t.annotate.widthLabel" /></label>
    <button type="button" :disabled="count === 0" @click="undo(-1)">{{ t.annotate.undo }}</button>
    <button type="button" :disabled="count === total" @click="undo(1)">{{ t.annotate.redo }}</button>
    <template v-if="convert">
      <button type="button" :disabled="!ready || !maskable" :title="t.annotate.toMaskHint" @click="toMask">{{ t.annotate.toMask }}</button>
      <button type="button" :disabled="!ready || !count" :title="t.annotate.handoffHint" @click="toHandoff">{{ t.annotate.handoff }}</button>
    </template>
    <button type="button" @click="emit('cancel')">{{ t.annotate.cancel }}</button>
    <button class="save" type="button" :disabled="!ready || !count" @click="save">{{ busy ? t.annotate.saving : saveLabel }}</button>
  </fieldset>
</template>

<style scoped>
.editor-stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden }
canvas { display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; touch-action: none; cursor: crosshair }
canvas.sampling { cursor: url('./eyedropper.svg') 4 27, crosshair }
.tools { position: relative }
.tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; align-self: center; gap: 6px; border: 1px solid #53565c; background: #22252a; color: white; border-radius: 8px; padding: 6px; margin: 8px 0 0 }
button, label { padding: 5px 8px; font: inherit }
label { display: flex; align-items: center; gap: 5px }
input[type=range] { width: 66px }
input:not([type]) { color: #17191c; background: white; padding: 4px }
button[aria-pressed=true], .save { background: var(--accent); color: white; border-radius: 4px }
button:disabled { opacity: .45 }
p { align-self: center; background: #29272b; color: white; padding: 4px 10px }
</style>
