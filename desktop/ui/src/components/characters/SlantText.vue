<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * 沿著斜邊排字的多行文字框，取代角色檔案裡的 <textarea>。
 * 外框是內縮在欄位裡、往右傾斜 10 度的平行四邊形；左右各放一個用 shape-outside 切斜的浮動區塊，
 * 每一行文字跟著斜邊縮排，字本身保持正立。高度隨內容長高。
 */
const props = defineProps<{
  modelValue: string
  maxlength?: number
  placeholder?: string
  ariaLabel?: string
  /** 至少幾行高 */
  rows?: number
  mono?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const editor = ref<HTMLElement>()
const height = ref(0)
const empty = computed(() => !props.modelValue)

/** 編輯區目前的文字；plaintext-only 下換行就是 \n，結尾多出的單一換行是瀏覽器補的佔位 */
function read() {
  const text = editor.value?.innerText ?? ''
  return text.endsWith('\n') && !text.endsWith('\n\n') ? text.slice(0, -1) : text
}

function write(value: string) {
  if (editor.value && read() !== value) editor.value.textContent = value
}

/**
 * 字數上限和 <textarea maxlength> 一樣：只擋住會超出上限的輸入，已經存在的文字（例如助手寫入的長描述）不會被截斷。
 * 輸入法選字無法中途取消，交給瀏覽器處理。
 */
function onBeforeInput(e: InputEvent) {
  if (!props.maxlength || !e.inputType.startsWith('insert') || e.inputType === 'insertCompositionText') return
  const added = e.data ?? e.dataTransfer?.getData('text/plain') ?? (/Paragraph|LineBreak/.test(e.inputType) ? 'x' : '')
  const replaced = getSelection()?.toString().length ?? 0
  if (read().length - replaced + added.length > props.maxlength) e.preventDefault()
}

let composing = false
function onInput() {
  if (!composing) emit('update:modelValue', read())
}
function onCompositionEnd() {
  composing = false
  onInput()
}

watch(() => props.modelValue, value => write(value))

// 斜邊的縮排取決於整個框的高度；內容長高或變矮時重新量
let observer: ResizeObserver | undefined
function measure() {
  const h = editor.value?.offsetHeight ?? 0
  if (Math.abs(h - height.value) > 0.5) height.value = h
}
onMounted(() => {
  write(props.modelValue)
  observer = new ResizeObserver(() => measure())
  if (editor.value) observer.observe(editor.value)
  nextTick(measure)
})
onBeforeUnmount(() => observer?.disconnect())

defineExpose({ focus: () => editor.value?.focus() })
</script>

<template>
  <span class="slant-text" :class="{ 'is-mono': mono, 'is-empty': empty }" :style="{ '--h': `${height}px`, '--rows': String(rows ?? 2) }">
    <i class="slant-text__box" aria-hidden="true" />
    <i class="slant-text__left" aria-hidden="true" />
    <i class="slant-text__right" aria-hidden="true" />
    <span
      ref="editor"
      class="slant-text__edit"
      contenteditable="plaintext-only"
      role="textbox"
      aria-multiline="true"
      :aria-label="ariaLabel"
      :data-placeholder="placeholder"
      spellcheck="false"
      @beforeinput="onBeforeInput"
      @input="onInput"
      @compositionstart="composing = true"
      @compositionend="onCompositionEnd"
    />
  </span>
</template>

<style>
/* --h 是整個框的高度，--lean 是「高度 × tan(10°)」：斜邊在上下兩端錯開的距離 */
.slant-text {
  --lean: calc(var(--h) * 0.1763);
  --pad: 12px;
  position: relative;
  display: flow-root;
  isolation: isolate;
  min-width: 0;
  color: var(--text);
  font-size: 13.5px;
  line-height: 1.7;
  cursor: text;
}

.slant-text.is-mono {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
}

/* 外框：左右先各內縮半個斜距再以中心斜切，平行四邊形剛好落在欄位裡，不會凸出去 */
.slant-text__box {
  position: absolute;
  inset: 0 calc(var(--lean) / 2);
  z-index: -1;
  border: 1px solid var(--line-strong);
  background: var(--card);
  transform: skewX(-10deg);
  pointer-events: none;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.slant-text:focus-within .slant-text__box {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

/* 左側：頂端讓出整個斜距、底端只留邊距；右側相反。文字每一行都沿著兩條斜邊縮排 */
.slant-text__left,
.slant-text__right {
  width: calc(var(--lean) + var(--pad));
  height: var(--h);
  pointer-events: none;
}

.slant-text__left {
  float: left;
  shape-outside: polygon(0 0, 100% 0, var(--pad) 100%, 0 100%);
}

.slant-text__right {
  float: right;
  shape-outside: polygon(calc(100% - var(--pad)) 0, 100% 0, 100% 100%, 0 100%);
}

.slant-text__edit {
  display: block;
  min-height: calc(1.7em * var(--rows));
  padding: 7px 0;
  outline: none;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* 空白的欄位沒有文字可以縮排，瀏覽器會把游標畫在框外：空白時第一行直接讓出斜邊在頂端的寬度。
   開始打字後拿掉，改由左右兩塊斜切的浮動區塊縮排，位置幾乎一樣 */
.slant-text.is-empty .slant-text__edit {
  padding-left: calc(var(--lean) + var(--pad));
}

.slant-text.is-empty .slant-text__edit::before {
  content: attr(data-placeholder) '\200B';
  color: var(--text-3);
  pointer-events: none;
}
</style>
