<script setup lang="ts">
import {live} from '../../data/workstation'
import {fail} from '../../data/production'
import { uploadChatImage, maxChatAttachments as MAX_ATTACH } from '../../data/chatAttachment'
import GenMessageAttachments from './GenMessageAttachments.vue'
import { ref } from 'vue'
import type { SlotImage } from '../../data/generateStore'
import { text as sectionText } from '../../i18n/sections/generate'

import { openPicker } from './genUi'
import { artworkImage, copiedArtwork } from '../../data/referenceRemix'

const props = defineProps<{
  placeholder: string
  /** 送出鈕的文字；不給就沒有送出鈕（設定視窗的說明欄：Enter 只是換行） */
  submitLabel?: string
  /** 暫時不能送出（助手還在回覆） */
  busy?: boolean
  /** 新對話畫面用的大尺寸 */
  large?: boolean
  /** 不顯示操作提示 */
  noHint?: boolean
  /** 輸入框的無障礙名稱；提示文字會輪流換例句時給一個固定的名稱，不給就用提示文字 */
  label?: string
}>()

const emit = defineEmits<{ submit: []; delegate: []; replaceAttachment: [original: SlotImage, updated: SlotImage] }>()

const draft = defineModel<string>({ required: true })
const attach = defineModel<SlotImage[]>('attach', { required: true })

const deepReview = defineModel<boolean>('deepReview', { default: false })
const t = sectionText
const input = ref<HTMLTextAreaElement>()

const canSubmit = () => !props.busy && (draft.value.trim().length > 0 || attach.value.length > 0)

function onKeydown(e: KeyboardEvent) {
  // 輸入法選字時的 Enter 不算送出
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return
  // 沒有送出鈕的欄位：Enter 照常換行，Ctrl+Enter 才送出
  if (!props.submitLabel && !e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  if (canSubmit() || !props.submitLabel) emit('submit')
}

function addAttach(origin: HTMLElement) {
  openPicker('attach', origin, (image) => attach.value.push(image))
}

/* ---------- 貼上或拖放圖片 ---------- */

const dropping = ref(false)

async function replaceAttachment(file: File, original: SlotImage) {
  const image = await uploadChatImage(file, file.name)
  const index = attach.value.indexOf(original)
  if (index < 0) throw Error(t.value.attachments.gone)
  const updated = { ...image, annotated: true, sourceArtworkId: original.artworkId || original.sourceArtworkId }
  attach.value.splice(index, 1, updated)
  emit('replaceAttachment', original, updated)
}

function addFiles(files: File[]) {
  const images = files.filter((file) => file.type.startsWith('image/'))
  for (const file of images) {
    if (attach.value.length >= MAX_ATTACH) break
    // 從剪貼簿貼上的圖通常都叫 image.png，補上序號才分得出來
    const index = attach.value.filter((item) => item.from === 'upload').length + 1
    const label = !file.name || /^image\.\w+$/i.test(file.name) ? `pasted-${index}.${file.type.split('/')[1] || 'png'}` : file.name
    void uploadChatImage(file, label).then(image => {
      if (attach.value.length < MAX_ATTACH) attach.value.push(image)
    }).catch(fail)
  }
  return images.length
}

/** 在輸入框按 Ctrl+V：剪貼簿裡有圖就加成附件；純文字照常貼上 */
function onPaste(e: ClipboardEvent) {
  const art = copiedArtwork(e.clipboardData?.getData('text/plain') || '')
  if (art) {
    if (!attach.value.some(item => item.artworkId === art.id)) {
      if (attach.value.length >= MAX_ATTACH) { e.preventDefault(); fail(t.value.attachments.full); return }
      attach.value.push(artworkImage(art))
    }
    return
  }
  const files = [...(e.clipboardData?.files ?? [])]
  if (addFiles(files)) e.preventDefault()
}

function onDrop(e: DragEvent) {
  dropping.value = false
  addFiles([...(e.dataTransfer?.files ?? [])])
  input.value?.focus()
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<!-- 訊息輸入框：多行、可附加參考圖、可貼上與拖放圖片。對話、新對話畫面、設定視窗的說明欄共用。 -->
<template>
  <form class="gchat__composer" :class="{ 'is-drop': dropping, 'is-large': large }" @submit.prevent="canSubmit() && emit('submit')" @dragover.prevent="dropping = true" @dragleave="dropping = false" @drop.prevent="onDrop">
    <GenMessageAttachments v-if="attach.length" :attachments="attach" :annotate="replaceAttachment" :save-label="t.attachments.apply" v-slot="{ images, open }">
    <p class="gchat__attached">
      <span v-for="(image, i) in attach" :key="i">
        <button class="attachment-preview" type="button" :disabled="!images[i]?.originalUrl" :aria-label="image.label" @click="open(String(i))">
          <img v-if="images[i]?.originalUrl" :src="images[i].originalUrl" alt="" />{{ image.label }}
        </button>
        <button type="button" :aria-label="`${t.common.remove} ${image.label}`" :title="t.common.remove" @click="attach.splice(i, 1)">
          <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </span>
    </p>
    </GenMessageAttachments>
    <textarea ref="input" v-model="draft" :rows="large ? 3 : 2" :placeholder="placeholder" :aria-label="label || placeholder" @keydown="onKeydown" @paste="onPaste" />
    <div class="gchat__bar">
      <button class="gen-ibtn" type="button" :aria-label="t.chat.attach" :title="t.chat.attach" @click="addAttach($event.currentTarget as HTMLElement)">
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1.5 2.5h11v9h-11zM1.5 9l3-3 3 3 2-2 3 3" /><circle cx="9.5" cy="5.5" r="1" /></svg>
      </button>
      <slot name="tools" />
      <label v-if="live && submitLabel" class="gchat__review" :title="t.deepReview.hint">
        <input type="checkbox" v-model="deepReview" :disabled="busy" /> {{ t.deepReview.label }}
      </label>
      <small v-if="!noHint" class="gchat__hint">{{ t.chat.hint }}</small>
      <button v-if="live && submitLabel" class="btn" type="button" :disabled="busy" :title="t.delegate.request" @click="emit('delegate')">
        <span>{{ t.delegate.label }}</span>
      </button>
      <button v-if="submitLabel" class="btn btn--solid" type="submit" :disabled="!canSubmit()">
        <span>
          {{ submitLabel }}
          <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
        </span>
      </button>
    </div>
    <!-- 工具列下方的一整列：放快速提示詞這類可以橫向排開的按鈕 -->
    <div v-if="$slots.below" class="gchat__below"><slot name="below" /></div>
  </form>
</template>

<style>
.gchat__below {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

.gchat__below:empty {
  display: none;
}

.gchat__composer {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px 10px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

/* 把圖拖到輸入框上方時 */
.gchat__composer.is-drop {
  border-color: var(--accent);
  border-style: dashed;
  background: color-mix(in srgb, var(--accent) 8%, var(--card-hover));
}

.gchat__composer:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}

.gchat__composer textarea {
  width: 100%;
  min-height: 46px;
  max-height: 180px;
  padding: 2px 4px;
  border: 0;
  outline: none;
  resize: none;
  background: none;
  color: var(--text);
  font: inherit;
  font-size: 14.5px;
  line-height: 1.65;
  /* 跟著內容長高 */
  field-sizing: content;
}

.gchat__composer.is-large {
  padding: 14px 16px 12px;
  box-shadow: var(--lift);
}

.gchat__composer.is-large:focus-within {
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent),
    var(--lift);
}

.gchat__composer.is-large textarea {
  min-height: 76px;
  font-size: 16px;
}

.gchat__composer textarea::placeholder {
  color: var(--text-3);
}

.gchat__attached {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gchat__attached span {
  display: flex;
  align-items: center;
  gap: 7px;
  padding-right: 4px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 12px;
  color: var(--text-2);
}

.gchat__attached .attachment-preview { display: flex; align-items: center; gap: 6px; width: auto; height: auto; min-width: 0; cursor: zoom-in; text-align: start; overflow-wrap: anywhere }
.gchat__attached > span { max-width: 100%; min-width: 0 }
.gchat__attached img {
  object-fit: contain;
  flex: none;
  width: 60px;
  height: 60px;
}

.gchat__attached button {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  color: var(--text-3);
}

.gchat__attached button:hover {
  color: var(--bad);
}

.gchat__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 3px;
}

.gchat__review { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; white-space: nowrap; cursor: pointer }
.gchat__hint {
  margin-left: auto;
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.gchat__bar > .btn {
  flex: none;
  margin-right: 4px;
}

/* 沒有提示文字時，送出鈕自己靠右 */
.gchat__bar:not(:has(.gchat__hint)) > .btn:first-of-type,
.gchat__bar:not(:has(.gchat__hint)) > :not(.btn) + .btn {
  margin-left: auto;
}
</style>
