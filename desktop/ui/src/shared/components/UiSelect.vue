<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, useAttrs, useId } from 'vue'

/**
 * 符合工作站風格的下拉選單，取代原生 <select> 與 <datalist>。
 * editable：可以自己輸入，清單只是建議，打字時依輸入內容篩選；否則是單選。
 * 清單用 Popover（瀏覽器的最上層）顯示，放在彈窗裡也不會被遮住或裁掉。
 * 傳進來的 class、data-*、aria-* 套在實際的輸入框或按鈕上，沿用外層原本的欄位樣式。
 */
defineOptions({ inheritAttrs: false })

interface Option {
  value: string
  label?: string
  hint?: string
}

const props = withDefaults(defineProps<{
  modelValue: string
  options: (Option | string)[]
  /** 給輔助工具的名稱 */
  label: string
  editable?: boolean
  placeholder?: string
  disabled?: boolean
  maxlength?: number
}>(), { editable: false, placeholder: '', disabled: false, maxlength: undefined })
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const attrs = useAttrs()
const id = useId()

const items = computed(() => props.options.map((o) => (typeof o === 'string' ? { value: o, label: o } : { ...o, label: o.label ?? o.value })))
const current = computed(() => items.value.find((o) => o.value === props.modelValue))

const root = ref<HTMLElement>()
const control = ref<HTMLElement>()
const pop = ref<HTMLElement>()
const open = ref(false)
const active = ref(-1)
/** 打字時用來篩選；從箭頭打開時顯示全部 */
const filter = ref('')
const shown = computed(() => {
  const q = filter.value.trim().toLowerCase()
  return q ? items.value.filter((o) => `${o.label} ${o.value}`.toLowerCase().includes(q)) : items.value
})

const place = reactive({ left: 0, top: 0, width: 0, maxHeight: 280, up: false })
function measure() {
  const a = root.value!.getBoundingClientRect()
  const below = window.innerHeight - a.bottom - 12
  const above = a.top - 12
  place.up = below < 180 && above > below
  place.maxHeight = Math.max(120, Math.min(300, place.up ? above : below))
  place.width = Math.max(a.width, 160)
  place.left = Math.round(Math.min(Math.max(8, window.innerWidth - place.width - 8), a.left))
  place.top = Math.round(place.up ? a.top - 6 : a.bottom + 6)
}

async function show(all = true) {
  if (props.disabled) return
  if (all) filter.value = ''
  if (!shown.value.length) return
  measure()
  open.value = true
  active.value = shown.value.findIndex((o) => o.value === props.modelValue)
  await nextTick()
  if (!open.value || !pop.value) return
  if (!pop.value.matches(':popover-open')) pop.value.showPopover()
  listen(true)
  scrollActive()
}
function hide() {
  if (!open.value) return
  open.value = false
  if (pop.value?.matches(':popover-open')) pop.value.hidePopover()
  listen(false)
}
function toggle() {
  if (open.value) hide()
  else void show()
}

function choose(value: string) {
  emit('update:modelValue', value)
  hide()
  control.value?.focus()
}

function onInput(e: Event) {
  const value = (e.target as HTMLInputElement).value
  emit('update:modelValue', value)
  filter.value = value
  if (!shown.value.length) hide()
  else if (!open.value) void show(false)
  else active.value = -1
}

function scrollActive() {
  void nextTick(() => pop.value?.querySelectorAll<HTMLElement>('[role="option"]')[active.value]?.scrollIntoView({ block: 'nearest' }))
}

function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) return void show()
    const n = shown.value.length
    if (!n) return
    active.value = (active.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
    scrollActive()
  } else if (e.key === 'Enter' && open.value && active.value >= 0) {
    e.preventDefault()
    choose(shown.value[active.value].value)
  } else if (e.key === 'Escape' && open.value) {
    // 只收起清單，不要連外層的彈窗一起關掉
    e.preventDefault()
    e.stopPropagation()
    hide()
  } else if (e.key === 'Tab') {
    hide()
  } else if (!props.editable && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault()
    toggle()
  }
}

function onOutside(e: Event) {
  const target = e.target as Node
  if (root.value?.contains(target) || pop.value?.contains(target)) return
  hide()
}
function listen(on: boolean) {
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', onOutside, true)
  document[method]('scroll', onOutside, true)
  window[method]('resize', hide)
}
onBeforeUnmount(() => listen(false))

const popStyle = computed(() => ({
  left: `${place.left}px`,
  top: `${place.top}px`,
  width: `${place.width}px`,
  maxHeight: `${place.maxHeight}px`,
}))
</script>

<template>
  <div ref="root" class="usel" :class="{ 'is-open': open, 'is-editable': editable, 'is-disabled': disabled }">
    <input
      v-if="editable"
      ref="control"
      v-bind="attrs"
      class="usel__input"
      type="text"
      role="combobox"
      autocomplete="off"
      :value="modelValue"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="id"
      aria-autocomplete="list"
      @input="onInput"
      @keydown="onKey"
    />
    <button
      v-else
      ref="control"
      v-bind="attrs"
      class="usel__button"
      type="button"
      aria-haspopup="listbox"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="id"
      :disabled="disabled"
      @click="toggle"
      @keydown="onKey"
    >
      <span>{{ current?.label ?? (modelValue || placeholder) }}</span>
    </button>
    <button class="usel__arrow" type="button" tabindex="-1" :aria-label="label" :disabled="disabled || !items.length" @click="toggle">
      <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </button>

    <div :id="id" ref="pop" popover="manual" class="usel__pop" :class="{ 'is-up': place.up }" role="listbox" :aria-label="label" :style="popStyle">
      <button
        v-for="(option, i) in shown"
        :key="option.value"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="option.value === modelValue"
        :class="{ 'is-active': i === active }"
        @mousedown.prevent
        @mouseenter="active = i"
        @click="choose(option.value)"
      >
        <span>{{ option.label }}</span>
        <em v-if="option.hint">{{ option.hint }}</em>
      </button>
    </div>
  </div>
</template>

<style>
.usel { position: relative; display: block; min-width: 0 }
.usel__input, .usel__button { width: 100%; padding-right: 30px !important; text-align: left; cursor: pointer }
.usel__input { cursor: text }
.usel__button > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.usel__arrow { position: absolute; top: 0; right: 4px; bottom: 0; display: grid; place-items: center; width: 24px; padding: 0; border: 0; background: none; color: var(--text-2, #666); cursor: pointer }
.usel__arrow svg { transition: rotate .25s cubic-bezier(.16,1,.3,1) }
.usel.is-open .usel__arrow svg { rotate: 180deg }
.usel.is-disabled { opacity: .55 }

/* 清單：和生成頁的下拉選單同一套樣式，主色左緣標出目前項目 */
.usel__pop {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 5px;
  overflow-y: auto;
  border: 1px solid var(--line-strong, #999);
  border-top: 2px solid var(--accent, #087b90);
  background: var(--card-hover, var(--card, #fff));
  color: var(--text, #222);
  box-shadow: var(--lift, 0 10px 30px #0003);
  animation: usel-in .2s cubic-bezier(.16,1,.3,1);
}
.usel__pop.is-up { translate: 0 -100%; animation-name: usel-in-up }
.usel__pop:not(:popover-open) { display: none }
@keyframes usel-in { from { opacity: 0; translate: 0 -6px } }
@keyframes usel-in-up { from { opacity: 0; translate: 0 calc(-100% + 6px) } }
.usel__pop button {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-left: 2px solid transparent;
  background: none;
  font: inherit;
  font-size: 13px;
  text-align: left;
  color: var(--text-2, #555);
  cursor: pointer;
  transition: background-color .15s, color .15s;
}
.usel__pop button span { flex: 1; min-width: 0; overflow-wrap: anywhere }
.usel__pop button em { flex: none; font-style: normal; font-size: 11.5px; color: var(--text-3, #888) }
.usel__pop button.is-active { background: color-mix(in srgb, var(--accent, #087b90) 10%, transparent); color: var(--text, #222) }
.usel__pop button[aria-selected="true"] { border-left-color: var(--accent, #087b90); color: var(--text, #222); font-weight: 600 }
</style>
