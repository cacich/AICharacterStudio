<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { closeDialog } from '../../composables/motion'
import { desk, fileBytes, imageUrl } from '../../data/production'
import type { SlotImage } from '../../data/generateStore'

const props = defineProps<{ image: SlotImage }>()
const emit = defineEmits<{ close: []; save: [image: SlotImage] }>()
const dialog = ref<HTMLDialogElement>()
const surface = ref<HTMLCanvasElement>()
const brush = ref(4)
const ready = ref(false)
const busy = ref(false)
const error = ref('')
const original = new Image()

onMounted(async () => {
  dialog.value?.showModal()
  original.src = props.image.url!
  try {
    await original.decode()
    reset()
    ready.value = true
  } catch (reason) {
    error.value = String(reason)
  }
})

function cancel() {
  if (!busy.value) closeDialog(dialog.value, () => emit('close'))
}

function reset() {
  const canvas = surface.value
  if (!canvas) return
  canvas.width = original.naturalWidth
  canvas.height = original.naturalHeight
  canvas.getContext('2d')!.drawImage(original, 0, 0)
}

function paint(event: PointerEvent) {
  const canvas = surface.value
  if (!canvas || !ready.value || busy.value) return
  if (event.type === 'pointerdown') canvas.setPointerCapture(event.pointerId)
  else if (!canvas.hasPointerCapture(event.pointerId)) return
  const bounds = canvas.getBoundingClientRect()
  const x = (event.clientX - bounds.left) * canvas.width / bounds.width
  const y = (event.clientY - bounds.top) * canvas.height / bounds.height
  const ctx = canvas.getContext('2d')!
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(x, y, Math.min(canvas.width, canvas.height) * brush.value / 100, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

async function save() {
  if (!ready.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const blob = await new Promise<Blob>((resolve, reject) => surface.value!.toBlob(
      value => value ? resolve(value) : reject(Error('無法編碼遮罩')), 'image/png'))
    const name = 'inpaint-mask.png'
    const id = await desk('upload', { bytes: await fileBytes(blob), name })
    const image: SlotImage = { ...props.image, from: 'upload', url: imageUrl(id), label: name }
    await closeDialog(dialog.value, () => emit('save', image))
  } catch (reason) {
    error.value = String(reason)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" aria-label="繪製重繪遮罩" class="mask-tool" @cancel.prevent="cancel">
    <h2>繪製重繪遮罩</h2>
    <p>在圖上塗出要重新生成的範圍。格紋處會寫入 PNG 透明通道。</p>
    <canvas ref="surface" @pointerdown.prevent="paint" @pointermove.prevent="paint" />
    <p v-if="error" role="alert">{{ error }}</p>
    <footer>
      <label>筆刷 <input v-model.number="brush" type="range" min="1" max="15" :disabled="busy"></label>
      <button class="btn" :disabled="!ready || busy" @click="reset">重設</button>
      <button class="btn" :disabled="busy" @click="cancel">取消</button>
      <button class="btn btn--solid" :disabled="!ready || busy" @click="save">套用遮罩</button>
    </footer>
  </dialog>
</template>

<style scoped>
.mask-tool { margin: auto; max-width: 96vw; max-height: 96dvh; overflow: auto; background: var(--card); border: 1px solid var(--line); padding: 18px; color: var(--text) }
.mask-tool[open] { display: grid; gap: 10px }
.mask-tool::backdrop { background: #1017229e }
h2, p { margin: 0 }
canvas { max-width: 75vw; max-height: 65vh; touch-action: none; cursor: crosshair; background: repeating-conic-gradient(#bcc4ce 0% 25%, #edf2f6 0% 50%) 0/16px 16px }
footer, label { display: flex; flex-wrap: wrap; align-items: center; gap: 10px }
label { margin-right: auto }
</style>
