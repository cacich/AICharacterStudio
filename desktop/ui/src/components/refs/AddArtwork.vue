<script setup lang="ts">
import '../../shared/controls.css'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { desk, fileBytes } from '../../data/production'
import { messages as m } from '../../i18n'
import { closeDialog } from '../../composables/motion'

const props = defineProps<{ folder: string[] }>()
const emit = defineEmits<{ close: []; saved: [id: string] }>()
const dialog = ref<HTMLDialogElement>()
const name = ref(''), preview = ref(''), bytes = ref(''), error = ref('')
const reading = ref(false), saving = ref(false)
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
function paste(e: ClipboardEvent) {
  const file = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'))
    ?? Array.from(e.clipboardData?.items ?? []).find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile()
  if (file) { e.preventDefault(); void pick(file) }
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
onMounted(() => dialog.value?.showModal())
function leave() {
  if (!saving.value) closeDialog(dialog.value, () => emit('close'))
}
onBeforeUnmount(() => { ticket++; URL.revokeObjectURL(preview.value) })
</script>
<template>
  <dialog ref="dialog" class="refimport" :aria-label="m.refs.addArtwork" @paste="paste" @cancel.prevent="leave">
    <header><h2>{{ m.refs.addArtwork }}</h2><button class="btn" type="button" :disabled="saving" @click="leave"><span>{{ m.refs.close }}</span></button></header>
    <p>{{ m.refs.pasteHint }}</p>
    <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="saving" @change="pick(($event.target as HTMLInputElement).files?.[0])" />
    <div v-if="preview" class="refimport__body">
      <img :src="preview" :alt="name" />
      <section aria-live="polite">
        <label>{{ m.refs.fileLabel }} <input v-model="name" class="gen-input" :disabled="saving" /></label>
        <small v-if="meta">{{ meta.format }} · {{ meta.width }} × {{ meta.height }}</small>
        <p v-if="reading">{{ m.refs.readMeta }}</p>
        <p v-else-if="meta && !fields.length">{{ m.refs.noEmbedded }}</p>
        <dl v-if="fields.length"><template v-for="([title,values],i) in fields" :key="i"><dt>{{ title }}</dt><dd>{{ values.join('\n') }}</dd></template></dl>
      </section>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer><small>external_artworks/{{ folder.join('/') }}</small><button type="button" class="btn btn--solid" :disabled="!meta || saving || reading || !name.trim()" @click="save"><span>{{ m.refs.saveImage }}</span></button></footer>
  </dialog>
</template>
<style>
.refimport { margin:auto; width:min(780px,94vw); max-height:88vh; overflow:auto; padding:22px; background:var(--card); color:var(--text); border:1px solid var(--line-strong); border-top:3px solid var(--accent) }
.refimport::backdrop { background:#10141ac9 }
.refimport header,.refimport footer { display:flex; gap:12px; justify-content:space-between; align-items:center }
.refimport h2 { font-size:21px }.refimport p,.refimport>input { margin:12px 0 }
.refimport__body { display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1.4fr); gap:18px; margin:16px 0 }
.refimport__body img { width:100%; max-height:340px; object-fit:contain; background:var(--bg) }
.refimport__body section { min-width:0 }.refimport small { color:var(--text-2); overflow-wrap:anywhere }
.refimport dl { max-height:34vh; overflow:auto }.refimport dt { margin-top:9px; font-weight:700 }.refimport dd { white-space:pre-wrap; overflow-wrap:anywhere; font-size:13px }
.refimport footer { margin-top:18px; border-top:1px solid var(--line); padding-top:12px }
.refimport [role="alert"] { color:var(--bad) }
@media(max-width:650px){.refimport__body{grid-template-columns:1fr}.refimport__body img{max-height:180px}}
</style>
