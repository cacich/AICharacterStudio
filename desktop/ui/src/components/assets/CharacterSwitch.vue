<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { text as tt } from '../../i18n/sections/training'
import CharacterPicker, { type PickItem } from './CharacterPicker.vue'

/**
 * 訓練素材上方的角色切換。角色少時全部排成斜向分頁；
 * 角色多時只留最近用過的幾個分頁，其餘從「全部角色」的搜尋面板挑。
 */
const props = defineProps<{ items: PickItem[]; modelValue: string; recent: string[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [key: string] }>()

const TABS = 4
const compact = computed(() => props.items.length > TABS + 1)
const tabs = computed(() => {
  if (!compact.value) return props.items
  const keys = [...new Set([...props.recent, props.modelValue])].filter((k) => props.items.some((c) => c.key === k))
  // 目前角色一定看得到；分頁的順序跟最近使用一致
  const shown = keys.slice(0, TABS)
  if (!shown.includes(props.modelValue)) shown[TABS - 1] = props.modelValue
  for (const c of props.items) if (shown.length < TABS && !shown.includes(c.key)) shown.push(c.key)
  return shown.map((k) => props.items.find((c) => c.key === k)!).filter(Boolean)
})

const root = ref<HTMLElement>()
const pop = ref<HTMLElement>()
const picker = ref<InstanceType<typeof CharacterPicker>>()
const open = ref(false)
const place = reactive({ left: 0, top: 0, maxHeight: 420 })

async function show() {
  const a = (root.value!.querySelector('.chsw__all') ?? root.value!).getBoundingClientRect()
  place.left = Math.round(Math.max(8, Math.min(a.left, window.innerWidth - 360 - 8)))
  place.top = Math.round(a.bottom + 6)
  place.maxHeight = Math.max(240, Math.min(480, window.innerHeight - a.bottom - 20))
  open.value = true
  await nextTick()
  if (!pop.value?.matches(':popover-open')) pop.value?.showPopover()
  listen(true)
  picker.value?.focus()
}
function hide() {
  if (!open.value) return
  open.value = false
  if (pop.value?.matches(':popover-open')) pop.value.hidePopover()
  listen(false)
}
function pick(key: string) {
  emit('update:modelValue', key)
  hide()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    hide()
    root.value?.querySelector<HTMLElement>('.chsw__all')?.focus()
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
  window[method]('resize', hide)
}
onBeforeUnmount(() => listen(false))
</script>

<template>
  <div ref="root" class="chsw">
    <div class="ta__chars" role="radiogroup" :aria-label="label">
      <button v-for="c in tabs" :key="c.key" type="button" role="radio" :class="{ 'is-on': modelValue === c.key }" :aria-checked="modelValue === c.key" :title="c.game" @click="emit('update:modelValue', c.key)">
        <span>{{ c.name }}<em>{{ c.count }}</em></span>
      </button>
    </div>
    <button v-if="compact" class="chsw__all" type="button" :class="{ 'is-open': open }" aria-haspopup="listbox" :aria-expanded="open" @click="open ? hide() : show()">
      <span>
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 3.5h10M2 7h10M2 10.5h6" /></svg>
        {{ tt.picker.all(items.length) }}
        <svg class="chsw__arrow" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
      </span>
    </button>
    <div ref="pop" popover="manual" class="chsw__pop" :style="{ left: place.left + 'px', top: place.top + 'px', maxHeight: place.maxHeight + 'px' }" @keydown="onKey">
      <CharacterPicker v-if="open" ref="picker" :items="items" :model-value="modelValue" :recent="recent" @pick="pick" />
    </div>
  </div>
</template>

<style>
.chsw { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-right: auto; min-width: 0 }
.chsw .ta__chars { margin-right: 0 }
.chsw__all { height: 40px; padding: 0 14px; border: 1px solid var(--line-strong); font-size: 13.5px; color: var(--text-2); transform: skewX(-10deg); transition: border-color .2s, color .2s, background-color .2s }
.chsw__all > span { display: flex; align-items: center; gap: 7px; white-space: nowrap; transform: skewX(10deg) }
.chsw__all:hover, .chsw__all.is-open { border-color: var(--accent); color: var(--text) }
.chsw__arrow { transition: rotate .25s var(--ease-out) }
.chsw__all.is-open .chsw__arrow { rotate: 180deg }
.chsw__pop { position: fixed; inset: auto; margin: 0; width: 360px; height: auto; padding: 10px; border: 1px solid var(--line-strong); border-top: 2px solid var(--accent); background: var(--card-hover, var(--card)); color: var(--text); box-shadow: var(--lift); animation: usel-in .22s var(--ease-out) }
.chsw__pop:not(:popover-open) { display: none }
.chsw__pop:popover-open { display: flex; flex-direction: column }
.chsw__pop .chpick { flex: 1 }
</style>
