<script lang="ts">
/** 訓練素材接受的圖片格式 */
export function isTrainingImage(file: File) {
  return /^image\/(png|jpeg|webp|bmp|x-ms-bmp)$/i.test(file.type) || /\.(png|jpe?g|webp|bmp)$/i.test(file.name)
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { closeDialog } from '../../composables/motion'
import { usePersisted } from '../../composables/usePersisted'
import { ASSET_SOURCES, useAssetsStore, type AssetMedium, type AssetSource } from '../../data/assetsStore'
import { fail, fileBytes, reload, sourceCode } from '../../data/production'
import { act, live } from '../../data/workstation'
import { messages } from '../../i18n'
import { text as tt } from '../../i18n/sections/training'
import CharacterPicker, { type PickItem } from './CharacterPicker.vue'

/**
 * 匯入訓練素材：拖進來或貼上的圖片先列在這裡，確認角色與來源後才寫入。
 * 檔案會存到 characters/<角色>/<來源>/，跟從匯入按鈕選檔是同一條路。
 */
const props = defineProps<{ files: File[]; items: PickItem[]; current: string; recent: string[] }>()
const emit = defineEmits<{ close: []; done: [count: number, character: string]; notify: [text: string] }>()

const m = messages
const MEDIA: AssetMedium[] = ['drawn', 'ai']
const dialog = ref<HTMLDialogElement>()
const target = ref(props.current)
const draft = usePersisted('assets-import', { source: 'official' as AssetSource, medium: 'drawn' as AssetMedium })
const origin = ref('')
const license = ref('')
const over = ref(false)
const progress = ref<{ done: number; total: number } | null>(null)

interface Staged { id: number; file: File; url: string }
let serial = 0
const staged = ref<Staged[]>([])
const targetName = computed(() => props.items.find((c) => c.key === target.value)?.name ?? '')

function add(list: Iterable<File> | ArrayLike<File> | null | undefined) {
  const all = Array.from(list ?? [])
  const images = all.filter(isTrainingImage)
  if (all.length > images.length) emit('notify', tt.value.importer.skipped(all.length - images.length))
  staged.value = [...staged.value, ...images.map((file) => ({ id: ++serial, file, url: URL.createObjectURL(file) }))]
}
function remove(item: Staged) {
  URL.revokeObjectURL(item.url)
  staged.value = staged.value.filter((s) => s !== item)
}
add(props.files)
onBeforeUnmount(() => staged.value.forEach((s) => URL.revokeObjectURL(s.url)))

function onDrop(e: DragEvent) {
  over.value = false
  add(e.dataTransfer?.files)
}
function onLeave(e: DragEvent) {
  if (!dialog.value?.contains(e.relatedTarget as Node | null)) over.value = false
}
function onPaste(e: ClipboardEvent) {
  const data = e.clipboardData
  if (!data) return
  const files = data.files.length ? Array.from(data.files) : Array.from(data.items).map((item) => item.getAsFile()).filter((f): f is File => !!f)
  if (!files.some(isTrainingImage)) return
  e.preventDefault()
  add(files)
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  add(input.files)
  input.value = ''
}

onMounted(() => dialog.value?.showModal())
const leave = () => { if (!progress.value) closeDialog(dialog.value, () => emit('close')) }

async function submit() {
  const batch = staged.value.map((s) => s.file)
  if (!batch.length || progress.value || !target.value) return
  const settings = { source: draft.source, medium: draft.source === 'others' ? draft.medium : null, origin: origin.value, license: license.value }
  progress.value = { done: 0, total: batch.length }
  let done = 0
  try {
    if (live) {
      for (const file of batch) {
        await act('import', {
          character: target.value,
          name: file.name,
          bytes: await fileBytes(file),
          source: sourceCode[settings.source],
          origin: settings.origin,
          license: settings.license,
          ...(settings.medium ? { medium: settings.medium } : {}),
        })
        progress.value.done = ++done
      }
    } else {
      useAssetsStore().importAssets({ ...settings, character: target.value }, batch.length)
      done = batch.length
    }
  } catch (error) {
    fail(error)
  } finally {
    if (live) reload()
  }
  if (!done) {
    progress.value = null
    return
  }
  const character = target.value
  closeDialog(dialog.value, () => emit('done', done, character))
}
</script>

<template>
  <dialog ref="dialog" class="taimp" :aria-label="tt.importer.title" @cancel.prevent="leave" @paste.stop="onPaste"
    @dragenter.prevent.stop="over = true" @dragover.prevent.stop="over = true" @dragleave="onLeave" @drop.prevent.stop="onDrop">
    <header class="taimp__head">
      <h2>{{ tt.importer.title }}</h2>
      <p>{{ tt.importer.hint }}</p>
    </header>

    <div class="taimp__body">
      <section class="taimp__files" :class="{ 'is-over': over }">
        <h3>{{ tt.importer.files(staged.length) }}</h3>
        <div class="taimp__grid">
          <figure v-for="item in staged" :key="item.id" :title="item.file.name">
            <img :src="item.url" :alt="item.file.name" />
            <figcaption>{{ item.file.name }}</figcaption>
            <button type="button" class="taimp__remove" :aria-label="`${tt.importer.remove} ${item.file.name}`" :title="tt.importer.remove" :disabled="!!progress" @click="remove(item)">×</button>
          </figure>
          <label class="taimp__add">
            <b>+</b>
            <span>{{ tt.importer.add }}</span>
            <input type="file" multiple accept="image/png,image/jpeg,image/webp,image/bmp" :disabled="!!progress" @change="onPick" />
          </label>
        </div>
        <p v-if="!staged.length" class="taimp__empty">{{ tt.importer.empty }}</p>
      </section>

      <section class="taimp__form">
        <div class="taimp__chars">
          <h3>{{ tt.importer.character }}</h3>
          <CharacterPicker v-model="target" :items="items" :recent="recent" />
        </div>
        <div class="ta__field">
          <span>{{ m.assets.importer.source }}</span>
          <div class="ta__chips" role="radiogroup" :aria-label="m.assets.importer.source">
            <button v-for="s in ASSET_SOURCES" :key="s" class="tchip" type="button" role="radio" :class="{ 'is-on': draft.source === s }" :aria-checked="draft.source === s" @click="draft.source = s">
              <span>{{ m.assets.sources[s] }}</span>
            </button>
          </div>
        </div>
        <div v-if="draft.source === 'others'" class="ta__field">
          <span>{{ m.assets.importer.medium }}</span>
          <div class="ta__chips" role="radiogroup" :aria-label="m.assets.importer.medium">
            <button v-for="k in MEDIA" :key="k" class="tchip" type="button" role="radio" :class="{ 'is-on': draft.medium === k }" :aria-checked="draft.medium === k" @click="draft.medium = k">
              <span>{{ m.assets.media[k] }}</span>
            </button>
          </div>
        </div>
        <div class="taimp__row">
          <label class="ta__field">
            <span>{{ m.assets.importer.origin }}<small>{{ m.assets.importer.originHint }}</small></span>
            <input v-model="origin" type="text" maxlength="120" />
          </label>
          <label class="ta__field">
            <span>{{ m.assets.importer.license }}</span>
            <input v-model="license" type="text" maxlength="80" />
          </label>
        </div>
        <p class="tamove__to">
          <span>{{ tt.importer.target }}</span>
          <b>{{ targetName }}</b>
          <i>›</i>
          <b>{{ m.assets.sources[draft.source] }}</b>
        </p>
      </section>
    </div>

    <footer class="taimp__foot">
      <span v-if="progress" class="taimp__progress" role="status">
        {{ tt.importer.working(progress.done, progress.total) }}
        <i :style="{ '--p': progress.done / progress.total }" />
      </span>
      <button class="btn" type="button" :disabled="!!progress" @click="leave"><span>{{ tt.importer.cancel }}</span></button>
      <button class="btn btn--solid" type="button" :disabled="!staged.length || !target || !!progress" @click="submit"><span>{{ tt.importer.confirm(staged.length) }}</span></button>
    </footer>
  </dialog>
</template>

<style>
.taimp { margin: auto; padding: 18px 20px 0; width: min(1040px, 95vw); height: min(720px, 92vh); display: flex; flex-direction: column; gap: 14px; color: var(--text); background: var(--card); border: 1px solid var(--line-strong); border-top: 3px solid var(--accent) }
.taimp:not([open]) { display: none }
.taimp::backdrop { background: #0a0d14cc }
.taimp h2 { font-size: 20px; font-weight: 900; transform: skewX(-8deg); transform-origin: left bottom }
.taimp__head p { margin-top: 4px; font-size: 13px; color: var(--text-2) }
.taimp h3 { margin: 0 0 8px; font-size: 12.5px; font-weight: 400; color: var(--text-2) }
.taimp__body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px }
.taimp__files { position: relative; display: flex; flex-direction: column; min-height: 0; padding: 10px; border: 1px dashed var(--line-strong); background: var(--bg); transition: border-color .2s, background-color .2s }
.taimp__files.is-over { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, var(--bg)) }
.taimp__grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; align-content: start }
.taimp__grid figure { position: relative; margin: 0; aspect-ratio: 3 / 4; overflow: hidden; background: var(--card) }
.taimp__grid img { width: 100%; height: 100%; object-fit: cover; pointer-events: none }
.taimp__grid figcaption { position: absolute; left: 0; right: 0; bottom: 0; padding: 2px 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: #fff; background: #000a }
.taimp__remove { position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; color: #fff; background: #000a; font-size: 16px; line-height: 1 }
.taimp__remove:hover { background: var(--bad) }
.taimp__add { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; aspect-ratio: 3 / 4; padding: 8px; border: 1px solid var(--line-strong); color: var(--text-2); background: var(--card); font-size: 13px; text-align: center; cursor: pointer }
.taimp__add b { font-size: 22px; color: var(--accent) }
.taimp__add:hover { border-color: var(--accent); color: var(--text) }
.taimp__add input { position: absolute; width: 1px; height: 1px; opacity: 0 }
.taimp__empty { position: absolute; left: 50%; top: 55%; width: 70%; translate: -50% -50%; font-size: 13px; line-height: 1.6; text-align: center; color: var(--text-3); pointer-events: none }
.taimp__form { display: flex; flex-direction: column; gap: 12px; min-height: 0 }
.taimp__chars { flex: 1; min-height: 180px; display: flex; flex-direction: column }
.taimp__chars .chpick { flex: 1 }
.taimp__row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.taimp__form .tamove__to { margin: 0 }
.taimp__foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin: 0 -20px; padding: 12px 20px 16px; border-top: 1px solid var(--line) }
.taimp__progress { display: flex; align-items: center; gap: 10px; margin-right: auto; font-size: 13px; color: var(--text-2) }
.taimp__progress i { position: relative; width: 160px; height: 4px; background: var(--line) }
.taimp__progress i::after { content: ''; position: absolute; inset: 0; background: var(--accent); transform-origin: left; scale: var(--p) 1; transition: scale .3s var(--ease-out) }
/* 欄位樣式沿用訓練素材的輸入框 */
.taimp input[type='text'] { width: 100%; min-height: 34px; padding: 6px 10px; border: 1px solid var(--line-strong); outline: none; background: var(--card-hover); color: var(--text); font: inherit; font-size: 13px }
.taimp input[type='text']:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent) }
@media (max-width: 760px) { .taimp__body { grid-template-columns: 1fr; overflow-y: auto } .taimp__files { min-height: 260px } }
</style>
