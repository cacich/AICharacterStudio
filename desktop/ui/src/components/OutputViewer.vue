<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { desk, fileBytes, imageUrl, row, owner, reload, smallUrl } from '../data/production'
import { usePreviewSource } from '../composables/usePreviewSource'
import { live } from '../data/workstation'
import { handoff } from '../data/handoff'
import { closeDialog } from '../composables/motion'
import { messages } from '../i18n'
import ImageAnnotationEditor from './ImageAnnotationEditor.vue'
import GeminiHandoff from './GeminiHandoff.vue'
import ImageZoomStage from '../shared/components/ImageZoomStage.vue'

export interface ViewerImage { id: string; file: string; width: number; height: number; originalUrl?: string; caption?: string }
const props = defineProps<{ images: ViewerImage[]; id: string; dimBackground?: boolean; saveAnnotation?: (file: File, image: ViewerImage) => Promise<void>; saveLabel?: string
  /** 圖不是角色的圖片紀錄（例如對話附件）時關掉放大、交給 Gemini 與轉遮罩 */
  noTools?: boolean }>()
const editing = ref(false)
const saving = ref(false)
async function save(file: File) {
  if (props.saveAnnotation) return props.saveAnnotation(file, current.value)
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
/* ---------- 放大、交給 Gemini、轉遮罩 ---------- */
const tools = computed(() => !props.noTools)
const notice = ref('')
const handoffOpen = ref(false)
const handoffMarked = ref<File | null>(null)
async function upscale(scale: 2 | 4) {
  notice.value = ''
  try {
    if (live) await desk('upscale', { id: current.value.id, scale })
    notice.value = `已排入放大 ×${scale}，完成後在「我的產出」`
    reload()
  } catch (e) { notice.value = e instanceof Error ? e.message : String(e) }
}
function openHandoff(marked: File | null = null) {
  handoffMarked.value = marked
  handoffOpen.value = true
}
const convert = computed(() => tools.value ? {
  /** 遮罩圖上傳後，開到圖片生成的手動配方，以 Anima 局部重繪 */
  mask: async (file: File, ratio: number) => {
    const image = current.value
    const id = live ? await desk('upload', { bytes: await fileBytes(file), name: file.name }) as string : image.id
    const params = row(image.id)?.data?.parameters ?? {}
    handoff.generateInpaint = { id, label: file.name, ratio, characterId: owner(image.id) || undefined,
      positive: typeof params.prompt === 'string' ? params.prompt : undefined,
      negative: typeof params.negative === 'string' ? params.negative : undefined }
    await close(() => { location.hash = '#/generate' })
  },
  handoff: (file: File) => {
    editing.value = false
    openHandoff(file)
  },
} : undefined)
const markButton = ref<HTMLButtonElement>()
function cancelEdit() {
  editing.value = false
  void nextTick(() => markButton.value?.focus())
}
function dismiss() {
  if (saving.value || handoffOpen.value) return
  if (editing.value) cancelEdit()
  else leave()
}
/** 左右方向鍵或 A、D 換上一張、下一張；標記中或在輸入框裡不換 */
const PREV = new Set(['ArrowLeft', 'a', 'A'])
const NEXT = new Set(['ArrowRight', 'd', 'D'])
function keydown(event: KeyboardEvent) {
  const typing = (event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing
  if (event.key === 'Escape') dismiss()
  else if (!editing.value && !typing && plain && (PREV.has(event.key) || NEXT.has(event.key))) step(PREV.has(event.key) ? -1 : 1)
  else return
  event.preventDefault()
  event.stopPropagation()
}
const emit = defineEmits<{ select: [id: string]; close: [] }>()
const dialog = ref<HTMLDialogElement>()
function close(afterClose?: () => void) {
  return closeDialog(dialog.value, () => {
    emit('close')
    afterClose?.()
  })
}
const leave = () => close()
defineExpose({ close })
const closeButton = ref<HTMLButtonElement>()
const stage = ref<InstanceType<typeof ImageZoomStage>>()
const zoomLabel = computed(() => {
  if (stage.value?.zoomed) return '符合視窗'
  return (stage.value?.nativeScale ?? 1) > 1 ? '原始大小' : '放大'
})
const natural = ref({ width: 0, height: 0 })
const index = computed(() => props.images.findIndex(image => image.id === props.id))
const current = computed(() => props.images[index.value])
const original = computed(() => current.value && (current.value.originalUrl || imageUrl(current.value.id)))
const thumbnail = computed(() => {
  const url = smallUrl(original.value)
  return url && url !== original.value ? url : undefined
})
const source = usePreviewSource(() => original.value, () => thumbnail.value)
function step(delta: number) {
  const count = props.images.length
  if (count > 1) emit('select', props.images[(index.value + delta + count) % count].id)
}
watch([() => current.value?.id, () => current.value?.originalUrl], ([id]) => {
  // A keyboard image change replaces the focused picture. Keep Esc inside this dialog.
  if (dialog.value?.querySelector('.output-viewer__stage :focus')) closeButton.value?.focus({ preventScroll: true })
  if (!id) leave()
  if (!saving.value) editing.value = false
  natural.value = { width: 0, height: 0 }
  notice.value = ''
})
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="output-viewer" :class="{ 'is-dimmed': dimBackground }" :aria-label="current?.file" @cancel.prevent="dismiss" @keydown="keydown">
    <template v-if="current">
      <header>
        <strong>{{ current.file }}</strong>
        <span v-if="current.caption">{{ current.caption }}</span>
        <span v-if="natural.width || current.width">{{ natural.width || current.width }} × {{ natural.height || current.height }}</span>
        <button v-if="!editing" type="button" :disabled="!natural.width" @click="stage?.toggleNative()">{{ zoomLabel }}</button>
        <button v-if="!editing" ref="closeButton" type="button" autofocus @click="dismiss">{{ messages.refs.close }}</button>
      </header>
      <ImageAnnotationEditor v-if="editing" :src="current.originalUrl || imageUrl(current.id)" :file="current.file" :save="save" :save-label="saveLabel || '下載標記副本'" :convert="convert"
        @cancel="cancelEdit" @busy="saving = $event" @saved="leave" />
      <div v-else class="output-viewer__body">
        <ImageZoomStage ref="stage" :key="JSON.stringify([current.id, current.originalUrl])" class="output-viewer__stage"
          :src="source" :alt="current.file" :thumbnail="thumbnail" :ratio="current.width / current.height"
          @loaded="natural = $event" @backdrop="dismiss" />
        <template v-if="images.length > 1">
          <button type="button" class="output-viewer__nav is-prev" aria-label="上一張" title="上一張（← 或 A）" @click="step(-1)">
            <svg aria-hidden="true" viewBox="0 0 24 64" width="30" height="80" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4 4 32l16 28" /></svg>
          </button>
          <button type="button" class="output-viewer__nav is-next" aria-label="下一張" title="下一張（→ 或 D）" @click="step(1)">
            <svg aria-hidden="true" viewBox="0 0 24 64" width="30" height="80" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l16 28L4 60" /></svg>
          </button>
        </template>
      </div>
      <footer v-if="!editing">
        <span v-if="images.length > 1">{{ index + 1 }} / {{ images.length }}</span>
        <slot name="actions" :image="current" />
        <button ref="markButton" type="button" :disabled="!natural.width" @click="editing = true">標記</button>
        <template v-if="tools">
          <button type="button" title="用 4x-AnimeSharp 放大兩倍，只放大不重畫" @click="upscale(2)">放大 ×2</button>
          <button type="button" title="用 4x-AnimeSharp 放大四倍，只放大不重畫" @click="upscale(4)">放大 ×4</button>
          <button type="button" title="複製圖片與提示詞範本到 Gemini，修好後貼回存成修正素材" @click="openHandoff()">交給 Gemini</button>
        </template>
        <span v-if="notice" class="output-viewer__notice" role="status">{{ notice }}</span>
      </footer>
      <GeminiHandoff v-if="handoffOpen" :image="{ id: current.id, file: current.file, url: current.originalUrl || imageUrl(current.id) }" :marked="handoffMarked"
        @close="handoffOpen = false; handoffMarked = null" />
    </template>
  </dialog>
</template>

<style scoped>
.output-viewer[open] { position:fixed; inset:0; margin:auto; display:flex; flex-direction:column; width:100%; height:100%; max-width:100%; max-height:100%; padding:12px; border:0; color:#fff; background:#111318 }
.output-viewer::backdrop { background:#111318 }
.output-viewer.is-dimmed[open] { background: transparent; }
.output-viewer.is-dimmed::backdrop { background: rgb(0 0 0 / .8); }
header, footer { display:flex; align-items:center; gap:12px; padding:4px; font-variant-numeric:tabular-nums }
header strong { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
button { flex:none; border:1px solid #777; padding:4px 12px }
button:hover, button:focus-visible { background:var(--accent); color:white }
footer { justify-content:center }
.output-viewer__body { position:relative; flex:1; min-height:0; display:flex }
.output-viewer__stage { flex:1 }
/* 圖片左右兩側淡淡的箭頭，沒有外框；滑過時才清楚 */
.output-viewer__nav { position:absolute; top:50%; z-index:2; display:grid; place-items:center; width:64px; height:160px; margin-top:-80px; padding:0; border:0; background:none; color:#fff; opacity:.38; filter:drop-shadow(0 1px 3px #000a); transition:opacity .2s, translate .25s var(--ease-out, ease) }
.output-viewer__notice { font-size:.9rem; opacity:.85 }
.output-viewer__nav.is-prev { left:0 }
.output-viewer__nav.is-next { right:0 }
.output-viewer__nav:hover, .output-viewer__nav:focus-visible { opacity:.95; background:none; color:#fff; outline:0 }
.output-viewer__nav.is-prev:hover { translate:-3px 0 }
.output-viewer__nav.is-next:hover { translate:3px 0 }
</style>
