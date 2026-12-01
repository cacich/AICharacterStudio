<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { closeDialog } from '../composables/motion'
import { desk, fileBytes, imageUrl, reload } from '../data/production'
import { live } from '../data/workstation'
import { text as sectionText } from '../i18n/sections/training'

/**
 * 交給本機的 Gemini（Windows 版）修圖：複製圖片與預先寫好的提示詞，貼到 Gemini；
 * 修好的圖再貼回這裡，存成同角色的「修正」訓練素材，並自動填 caption。
 */
const props = defineProps<{ image: { id: string; file: string; url: string }; marked?: File | null }>()
const emit = defineEmits<{ close: [] }>()

type TemplateKey = 'fix' | 'marked' | 'sheet' | 'breakdown'
interface Reference { id: string; name: string }
interface Context { character: { name: string; game: string } | null; references: Reference[] }

const dialog = ref<HTMLDialogElement>()
const context = ref<Context>({ character: null, references: [] })
const template = ref<TemplateKey>(props.marked ? 'marked' : 'fix')
const extra = ref('')
const prompt = ref('')
const status = ref('')
const error = ref('')
const result = ref<File | null>(null)
const resultUrl = ref('')
const saving = ref(false)
const saved = ref(false)
const markedUrl = props.marked ? URL.createObjectURL(props.marked) : ''

const t = sectionText
const TEMPLATES: TemplateKey[] = ['fix', 'marked', 'sheet', 'breakdown']

const images = computed(() => [
  { key: 'main', label: props.marked ? t.value.gemini.imageMarked : t.value.gemini.imageMain, src: markedUrl || props.image.url },
  ...context.value.references.map((ref, index) => ({ key: ref.id, label: t.value.gemini.imageRef(index + 2, ref.name), src: imageUrl(ref.id) })),
])

function compose() {
  const who = context.value.character ? `（${context.value.character.name}${context.value.character.game ? '，' + context.value.character.game : ''}）` : ''
  const hasRefs = context.value.references.length > 0
  const lines: Record<TemplateKey, string> = {
    fix: [
      `圖 1 是要修正的插圖${hasRefs ? `，圖 2 之後是同一個角色${who}的原作參考` : `，角色是${who || '圖中人物'}`}。請直接在圖 1 上修改，不要重新繪製整張圖：`,
      '- 保留圖 1 的構圖、姿勢、鏡頭、背景與光影。',
      '- 保留圖 1 的畫風：線條粗細、上色方式、筆觸與質感都不要改變。',
      '- 只把角色外觀修正成和原作一致：髮型與髮色漸層、瞳色、臉型、服裝剪裁與顏色、配件的形狀與左右位置。',
      '- 不要加入原作沒有的元素，不要加文字、簽名或浮水印，維持原本的畫面比例。',
    ].join('\n'),
    marked: [
      '圖 1 上畫了修改標記（圈選、線條或文字）。請依照標記和下面的說明修改圖 1，修改完成後把標記本身全部去掉。',
      '標記以外的區域、構圖、光影與畫風保持不變，不要加文字或浮水印，維持原本的畫面比例。',
      hasRefs ? `圖 2 之後是角色${who}的原作，修改時以原作的外觀為準。` : '',
    ].filter(Boolean).join('\n'),
    sheet: [
      `依參考圖中的角色${who}，畫一張角色三視圖設定稿：同一個角色的正面、側面、背面全身站姿，由左到右等距並排，純白背景，均勻平光，不要透視變形。`,
      '三個視角的髮型、服裝、配件與身材比例必須完全一致。畫風沿用參考圖。背面看不到的部分依正面合理延伸，不要新增設計。',
      '不要加文字。畫面比例 16:9。',
    ].join('\n'),
    breakdown: [
      `以參考圖中的角色${who}製作一張角色設定集頁面：中央是角色全身立繪，四周排列服裝分層拆解（外衣、內搭、下身、鞋子）、髮飾與配件特寫、重要材質細節特寫、隨身物品。`,
      '各區塊用細線連到角色身上對應的位置，區塊之間留白。畫風沿用參考圖，淺色素背景，不要加文字。畫面比例 16:9。',
    ].join('\n'),
  }
  const note = extra.value.trim()
  prompt.value = lines[template.value] + (note ? `\n補充說明：${note}` : '')
}
watch([template, extra, context], compose, { immediate: true })

onMounted(async () => {
  dialog.value?.showModal()
  if (!live) return
  try {
    context.value = await desk('handoffContext', { id: props.image.id }) as Context
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
})
onBeforeUnmount(() => {
  if (markedUrl) URL.revokeObjectURL(markedUrl)
  if (resultUrl.value) URL.revokeObjectURL(resultUrl.value)
})

function close() {
  if (!saving.value) void closeDialog(dialog.value, () => emit('close'))
}

/** Gemini 只吃得到 PNG 的剪貼簿圖片；其他格式先轉成 PNG */
async function pngOf(src: string) {
  const blob = await (await fetch(src)).blob()
  if (blob.type === 'image/png') return blob
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(Error(t.value.gemini.pngFailed)), 'image/png'))
}

async function copyImage(src: string, label: string) {
  error.value = ''
  const png = pngOf(src)
  try {
    // 剪貼簿寫入要在點擊當下開始，所以把讀圖的 Promise 直接交給 ClipboardItem
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    status.value = t.value.gemini.copiedImage(label)
  } catch {
    // 剪貼簿不給寫入時改成下載，檔案可以直接拖進 Gemini
    try {
      download(await png, `${props.image.file.replace(/\.[^.]+$/, '')}-${label.replace(/[\/:*?"<>|\s]+/g, '_')}.png`)
      status.value = t.value.gemini.downloadedImage(label)
    } catch (e) { error.value = t.value.gemini.copyFailed(e instanceof Error ? e.message : String(e)) }
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const promptBox = ref<HTMLTextAreaElement>()
async function copyPrompt() {
  error.value = ''
  try {
    await navigator.clipboard.writeText(prompt.value)
    status.value = t.value.gemini.copiedPrompt
  } catch {
    // 剪貼簿不給寫入時選取全文，讓使用者自己按 Ctrl+C
    promptBox.value?.focus()
    promptBox.value?.select()
    status.value = t.value.gemini.promptSelected
  }
}

function take(file: File | null | undefined) {
  if (!file || !/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) {
    if (file) error.value = t.value.gemini.badType
    return
  }
  error.value = ''
  saved.value = false
  if (resultUrl.value) URL.revokeObjectURL(resultUrl.value)
  result.value = file
  resultUrl.value = URL.createObjectURL(file)
}
function paste(event: ClipboardEvent) {
  const file = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith('image/'))
  if (!file) return
  event.preventDefault()
  take(file)
}
function drop(event: DragEvent) {
  take(Array.from(event.dataTransfer?.files ?? []).find(item => item.type.startsWith('image/')))
}

async function save() {
  if (!result.value || saving.value || saved.value) return
  saving.value = true
  error.value = ''
  try {
    const name = props.image.file.replace(/\.[^.]+$/, '') + '-gemini.' + (result.value.type.split('/')[1] === 'jpeg' ? 'jpg' : result.value.type.split('/')[1])
    if (live) await desk('importRefined', { id: props.image.id, bytes: await fileBytes(result.value), name, tool: 'Gemini', template: template.value })
    saved.value = true
    status.value = t.value.gemini.saved
    reload()
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { saving.value = false }
}
</script>

<template>
  <dialog ref="dialog" class="handoff" :aria-label="t.gemini.title" @cancel.prevent="close" @paste="paste" @dragover.prevent @drop.prevent="drop">
    <header>
      <h2>{{ t.gemini.title }}</h2>
      <p>{{ t.gemini.intro }}</p>
    </header>
    <section class="handoff__step">
      <h3>{{ t.gemini.steps.images }}</h3>
      <ul class="handoff__images">
        <li v-for="item in images" :key="item.key">
          <img :src="item.src" :alt="item.label">
          <span>{{ item.label }}</span>
          <button type="button" class="btn" @click="copyImage(item.src, item.label)">{{ t.gemini.copy }}</button>
        </li>
      </ul>
      <p v-if="live && !context.references.length" class="handoff__hint">{{ t.gemini.noRefs }}</p>
    </section>
    <section class="handoff__step">
      <h3>{{ t.gemini.steps.prompt }}</h3>
      <div class="handoff__templates" role="radiogroup" :aria-label="t.gemini.templatesLabel">
        <button v-for="key in TEMPLATES" :key="key" type="button" role="radio" :aria-checked="template === key" @click="template = key">{{ t.gemini.templates[key] }}</button>
      </div>
      <label>{{ t.gemini.note }} <input v-model="extra" :placeholder="t.gemini.notePlaceholder"></label>
      <textarea ref="promptBox" v-model="prompt" rows="7" :aria-label="t.gemini.prompt" />
      <button type="button" class="btn" @click="copyPrompt">{{ t.gemini.copyPrompt }}</button>
    </section>
    <section class="handoff__step">
      <h3>{{ t.gemini.steps.result }}</h3>
      <div class="handoff__drop" tabindex="0" :aria-label="t.gemini.dropLabel">
        <img v-if="resultUrl" :src="resultUrl" :alt="t.gemini.resultAlt">
        <span v-else>{{ t.gemini.drop }}</span>
      </div>
      <label class="handoff__file">{{ t.gemini.chooseFile }} <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" @change="take(($event.target as HTMLInputElement).files?.[0])"></label>
    </section>
    <p v-if="status" class="handoff__status" role="status">{{ status }}</p>
    <p v-if="error" class="handoff__error" role="alert">{{ error }}</p>
    <footer>
      <button type="button" class="btn" :disabled="saving" @click="close">{{ saved ? t.gemini.done : t.gemini.close }}</button>
      <button type="button" class="btn btn--solid" :disabled="!result || saving || saved" @click="save">{{ saving ? t.gemini.saving : t.gemini.save }}</button>
    </footer>
  </dialog>
</template>

<style scoped>
.handoff { margin: auto; width: min(760px, 94vw); max-height: 94dvh; overflow: auto; background: var(--card); border: 1px solid var(--line); padding: 18px; color: var(--text) }
.handoff[open] { display: grid; gap: 14px }
.handoff::backdrop { background: #1017229e }
h2, h3, p { margin: 0 }
h3 { font-size: 1rem }
header { display: grid; gap: 6px }
header p, .handoff__hint { color: var(--muted, inherit); font-size: .9rem }
.handoff__step { display: grid; gap: 8px }
.handoff__images { display: flex; flex-wrap: wrap; gap: 10px; margin: 0; padding: 0; list-style: none }
.handoff__images li { display: grid; gap: 4px; justify-items: start; width: 150px }
.handoff__images img { width: 150px; height: 110px; object-fit: contain; background: #0002; border: 1px solid var(--line) }
.handoff__images span { font-size: .85rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100% }
.handoff__templates { display: flex; flex-wrap: wrap; gap: 6px }
.handoff__templates button { border: 1px solid var(--line); padding: 4px 10px; background: none; color: inherit }
.handoff__templates button[aria-checked=true] { background: var(--accent); color: white; border-color: var(--accent) }
label { display: flex; align-items: center; gap: 8px }
label input:not([type=file]) { flex: 1; padding: 4px 6px }
textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 6px; resize: vertical }
.handoff__step > .btn { justify-self: start }
.handoff__drop { display: grid; place-items: center; min-height: 140px; border: 1px dashed var(--line); padding: 8px; color: var(--muted, inherit) }
.handoff__drop img { max-width: 100%; max-height: 260px; object-fit: contain }
.handoff__status { color: var(--accent) }
.handoff__error { color: var(--bad) }
footer { display: flex; justify-content: flex-end; gap: 10px }
</style>
