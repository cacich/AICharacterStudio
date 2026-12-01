<script setup lang="ts">
import '../../shared/controls.css'
import '../../shared/dropZone.css'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { desk, fileBytes } from '../../data/production'
import { messages as m } from '../../i18n'
import { closeDialog } from '../../composables/motion'

const props = defineProps<{ folder: string[] }>()
const emit = defineEmits<{ close: []; saved: [id: string] }>()
const dialog = ref<HTMLDialogElement>()
const fileInput = ref<HTMLInputElement>()
const name = ref(''), preview = ref(''), bytes = ref(''), error = ref('')
const reading = ref(false), saving = ref(false), dragging = ref(false)
interface Meta {
  width: number; height: number; format: string; positive: string[]; negative: string[]; otherText: string[]; models: string[]
  loras: {name: string; model?: unknown; clip?: unknown}[]; settings: Record<string,unknown>; workflows: string[]
}
const meta = ref<Meta>()
const fields = computed(() => {
  const a = meta.value
  if (!a) return []
  const entries: [string,string[]][] = [
    ['Positive Prompt',a.positive], ['Negative Prompt',a.negative], ['Text',a.otherText], ['Model',a.models],
    ['LoRA',a.loras.map(l => [l.name, l.model != null ? 'Model × '+l.model : '', l.clip != null ? 'CLIP × '+l.clip : ''].filter(Boolean).join(' · '))],
    ['ComfyUI',a.workflows], ...Object.entries(a.settings).map(([k,v]):[string,string[]] => [k,[String(v)]])
  ]
  return entries.filter(([,values])=>values.length)
})
/** 讀取中、讀到生成資訊、沒讀到 */
const verdict = computed(() => (reading.value ? 'reading' : fields.value.length ? 'found' : 'none'))
let ticket = 0
async function pick(file?: File) {
  if (!file || saving.value) return
  const current = ++ticket
  reading.value = true; error.value = ''; meta.value = undefined; bytes.value = ''
  URL.revokeObjectURL(preview.value); preview.value = URL.createObjectURL(file)
  name.value = file.name || 'clipboard.png'
  try {
    if (file.size > 59 * 1024 * 1024) throw Error(m.value.refs.tooLarge)
    const data = await fileBytes(file)
    if (ticket !== current) return
    const info = await desk('previewArtwork',{bytes:data})
    if (ticket === current) { bytes.value = data; meta.value = info }
  } catch (e) { if (ticket === current) error.value = String(e) }
  finally { if (ticket === current) reading.value = false }
}
const image = (files?: Iterable<File> | null) => Array.from(files ?? []).find(f => f.type.startsWith('image/'))
function paste(e: ClipboardEvent) {
  const file = image(e.clipboardData?.files)
    ?? Array.from(e.clipboardData?.items ?? []).find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile()
  if (file) { e.preventDefault(); void pick(file) }
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  void pick(input.files?.[0])
  // 清掉才能再選同一個檔案
  input.value = ''
}
/* 整個視窗都收拖放：已經選了圖也能直接拖另一張進來換掉 */
function onDragLeave(e: DragEvent) {
  if (!dialog.value?.contains(e.relatedTarget as Node | null)) dragging.value = false
}
function onDrop(e: DragEvent) {
  dragging.value = false
  void pick(image(e.dataTransfer?.files))
}
/** 換一張：回到選檔的畫面 */
async function reset() {
  if (saving.value) return
  ticket++
  URL.revokeObjectURL(preview.value)
  preview.value = ''; name.value = ''; bytes.value = ''; error.value = ''; meta.value = undefined; reading.value = false
  await nextTick()
  fileInput.value?.focus()
}
async function save() {
  if (!meta.value || saving.value || reading.value) return
  saving.value = true
  try {
    const key = await desk('saveArtwork', { bytes: bytes.value, name: name.value, folder: props.folder })
    await closeDialog(dialog.value, () => emit('saved', key))
  }
  catch(e) { error.value = String(e) }
  finally { saving.value = false }
}
onMounted(() => { dialog.value?.showModal(); fileInput.value?.focus() })
function leave() {
  if (!saving.value) closeDialog(dialog.value, () => emit('close'))
}
onBeforeUnmount(() => { ticket++; URL.revokeObjectURL(preview.value) })
</script>

<!-- 新增參考：拖放、貼上或選檔，儲存前先看讀到哪些生成資訊。版面比照匯入工作流 -->
<template>
  <dialog
    ref="dialog"
    class="refimport"
    :aria-label="m.refs.addArtwork"
    @paste="paste"
    @cancel.prevent="leave"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <header class="refimport__head">
      <h2>{{ m.refs.addArtwork }}</h2>
      <button type="button" :aria-label="m.refs.close" :title="m.refs.close" :disabled="saving" @click="leave">
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </header>

    <!-- 第一步：拖放、貼上或選檔 -->
    <label v-if="!preview" class="dropzone" :class="{ 'is-over': dragging }">
      <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" @change="onPick" />
      <svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M6 8h28v24H6z" />
        <path d="M6 27l8-8 6 6 5-5 9 9" />
        <circle cx="26.5" cy="14.5" r="2.5" />
      </svg>
      <b>{{ m.refs.dropTitle }}</b>
      <span>{{ m.refs.dropAccepts }}</span>
      <span class="btn dropzone__browse"><span>{{ m.refs.browse }}</span></span>
    </label>

    <!-- 第二步：預覽、檔名與讀到的生成資訊 -->
    <div v-else class="refimport__found" :class="{ 'is-over': dragging }">
      <figure class="refimport__shot">
        <img :src="preview" :alt="name" />
        <i v-if="reading" class="dropzone__scan" />
      </figure>
      <div class="refimport__info" aria-live="polite">
        <div class="refimport__top">
          <label class="refimport__field">
            <span>{{ m.refs.fileLabel }}</span>
            <input v-model="name" class="gen-input" type="text" :disabled="saving" />
          </label>
          <button class="refimport__again" type="button" :disabled="saving" @click="reset">{{ m.refs.another }}</button>
        </div>
        <p v-if="meta" class="refimport__meta">
          <b>{{ meta.format }}</b>
          <span>{{ meta.width }} × {{ meta.height }}</span>
        </p>
        <div v-if="reading || meta" class="refimport__judge" :class="`is-${verdict}`">
          <h3>{{ reading ? m.refs.readMeta : fields.length ? m.refs.embedded : m.refs.noEmbeddedTitle }}</h3>
          <p v-if="verdict === 'none'">{{ m.refs.noEmbedded }}</p>
          <dl v-if="fields.length">
            <template v-for="([title, values], i) in fields" :key="i">
              <dt>{{ title }}</dt>
              <dd>{{ values.join('\n') }}</dd>
            </template>
          </dl>
        </div>
      </div>
    </div>

    <p v-if="error" class="refimport__error" role="alert">{{ error }}</p>

    <footer class="refimport__foot">
      <p class="refimport__dest">
        <em>{{ m.refs.saveTo }}</em>
        <span>external_artworks/{{ folder.join('/') }}</span>
      </p>
      <button v-if="preview" type="button" class="btn btn--solid" :disabled="!meta || saving || reading || !name.trim()" @click="save">
        <span>{{ m.refs.saveImage }}</span>
      </button>
    </footer>
  </dialog>
</template>

<style>
.refimport {
  margin: auto;
  width: min(720px, 94vw);
  max-height: 88vh;
  padding: 18px 22px 20px;
  overflow-y: auto;
  border: 1px solid var(--accent);
  border-top: 3px solid var(--accent);
  background: var(--card-hover);
  color: var(--text);
  box-shadow: var(--lift);
}

.refimport:modal {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.refimport::backdrop {
  background: rgba(8, 8, 12, 0.5);
  backdrop-filter: blur(2px);
}

.refimport__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.refimport__head h2 {
  flex: 1;
  font-size: 19px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.refimport__head button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.refimport__head button:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}

.refimport .dropzone {
  padding-block: 34px 30px;
}

/* ---------- 選好的圖 ---------- */
.refimport__found {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.3fr);
  gap: 14px;
  padding: 12px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  animation: fmenu-in 0.25s var(--ease-out);
  transition: border-color 0.2s;
}

.refimport__found.is-over {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--card));
}

.refimport__shot {
  position: relative;
  align-self: start;
  margin: 0;
  overflow: hidden;
  background: var(--bg);
}

.refimport__shot img {
  display: block;
  width: 100%;
  max-height: 360px;
  object-fit: contain;
}

.refimport__info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.refimport__top {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}

.refimport__field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  font-size: 12px;
  color: var(--text-2);
}

.refimport__again {
  margin-bottom: 7px;
  font-size: 12px;
  white-space: nowrap;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.refimport__again:hover:not(:disabled) {
  color: var(--accent);
  border-color: var(--accent);
}

.refimport__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.refimport__meta b {
  font-weight: 600;
  color: var(--text-2);
}

/* ---------- 讀到什麼 ---------- */
.refimport__judge {
  --tone: var(--accent);
  min-height: 0;
  padding: 10px 14px 12px;
  border: 1px solid var(--tone);
  border-left-width: 3px;
  background: color-mix(in srgb, var(--tone) 7%, transparent);
}

.refimport__judge.is-found {
  --tone: var(--ok);
}

/* 沒讀到不是錯誤，照樣可以存：用提醒色 */
.refimport__judge.is-none {
  --tone: var(--warn);
}

.refimport__judge h3 {
  font-size: 14px;
  font-weight: 700;
  color: var(--tone);
}

.refimport__judge p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-2);
}

.refimport__judge dl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 32vh;
  margin: 9px 0 0;
  overflow-y: auto;
}

.refimport__judge dt {
  margin-top: 4px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.refimport__judge dd {
  margin: 0;
  padding: 5px 10px;
  border-left: 2px solid var(--line-strong);
  font-size: 12.5px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--card);
}

.refimport__error {
  font-size: 12.5px;
  font-weight: 700;
  overflow-wrap: anywhere;
  color: var(--bad);
}

/* ---------- 存到哪裡、儲存 ---------- */
.refimport__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 34px;
}

.refimport__dest {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
  color: var(--text-3);
}

.refimport__dest em {
  font-style: normal;
  white-space: nowrap;
}

.refimport__dest span {
  overflow-wrap: anywhere;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  color: var(--text-2);
}

@media (max-width: 650px) {
  .refimport__found {
    grid-template-columns: minmax(0, 1fr);
  }

  .refimport__shot img {
    max-height: 180px;
  }
}
</style>
