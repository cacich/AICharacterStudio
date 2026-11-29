<script lang="ts">
export interface PickItem {
  key: string
  name: string
  game: string
  trigger?: string
  count: number
}
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { text as tt } from '../../i18n/sections/training'

/**
 * 角色清單：上方搜尋，最近使用的排在最前，其餘依作品分組。
 * 角色切換的下拉面板、移動素材與匯入的彈窗共用。
 */
const props = withDefaults(defineProps<{
  items: PickItem[]
  modelValue: string
  recent?: string[]
  autofocus?: boolean
}>(), { recent: () => [], autofocus: false })
const emit = defineEmits<{ 'update:modelValue': [key: string]; pick: [key: string] }>()

const q = ref('')
const input = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
const active = ref(-1)

const matches = computed(() => {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return props.items
  return props.items.filter((c) => {
    const hay = `${c.name}\n${c.game}\n${c.trigger ?? ''}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
})

/** 搜尋時不另外列「最近使用」，免得同一個角色出現兩次 */
const groups = computed(() => {
  const out: { label: string; items: PickItem[]; recent?: boolean }[] = []
  const recent = q.value ? [] : props.recent.map((k) => props.items.find((c) => c.key === k)).filter((c): c is PickItem => !!c).slice(0, 5)
  if (recent.length) out.push({ label: tt.value.picker.recent, items: recent, recent: true })
  const byGame = new Map<string, PickItem[]>()
  for (const c of matches.value) {
    const game = c.game || '—'
    if (!byGame.has(game)) byGame.set(game, [])
    byGame.get(game)!.push(c)
  }
  for (const [game, items] of [...byGame].sort((a, b) => a[0].localeCompare(b[0]))) out.push({ label: game, items })
  // 每一列有自己的序號，最近使用與作品分組裡的同一個角色才不會一起亮
  let i = 0
  return out.map((g) => ({ ...g, rows: g.items.map((c) => ({ c, i: i++ })) }))
})
const flat = computed(() => groups.value.flatMap((g) => g.items))

function choose(key: string) {
  emit('update:modelValue', key)
  emit('pick', key)
}

function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  const n = flat.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!n) return
    active.value = (active.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
    void nextTick(() => list.value?.querySelectorAll<HTMLElement>('[role="option"]')[active.value]?.scrollIntoView({ block: 'nearest' }))
  } else if (e.key === 'Enter') {
    const pick = flat.value[active.value] ?? (matches.value.length === 1 ? matches.value[0] : undefined)
    if (pick) {
      e.preventDefault()
      choose(pick.key)
    }
  }
}

onMounted(() => {
  if (props.autofocus) input.value?.focus({ preventScroll: true })
})
defineExpose({ focus: () => input.value?.focus({ preventScroll: true }) })
</script>

<template>
  <div class="chpick">
    <label class="chpick__search">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
      <input ref="input" v-model="q" type="search" :placeholder="tt.picker.search" :aria-label="tt.picker.search" spellcheck="false" autocomplete="off" @input="active = -1" @keydown="onKey" />
    </label>
    <div ref="list" class="chpick__list" role="listbox" :aria-label="tt.picker.search">
      <template v-for="(group, gi) in groups" :key="group.label + gi">
        <p class="chpick__group" :class="{ 'is-recent': group.recent }">{{ group.label }}</p>
        <button
          v-for="{ c, i } in group.rows"
          :key="group.label + c.key"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="c.key === modelValue"
          :class="{ 'is-active': i === active }"
          @mouseenter="active = i"
          @click="choose(c.key)"
        >
          <span>{{ c.name }}</span>
          <em v-if="group.recent && c.game">{{ c.game }}</em>
          <b>{{ c.count }}</b>
        </button>
      </template>
      <p v-if="!matches.length" class="chpick__none">{{ tt.picker.none }}</p>
    </div>
  </div>
</template>

<style>
.chpick { display: flex; flex-direction: column; min-height: 0 }
.chpick__search { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px; border: 1px solid var(--line-strong); background: var(--card-hover); color: var(--text-3) }
.chpick__search:focus-within { border-color: var(--accent); color: var(--accent) }
.chpick__search input { flex: 1; min-width: 0; border: 0; outline: none; background: none; color: var(--text); font: inherit; font-size: 13.5px }
.chpick__list { flex: 1; min-height: 0; overflow-y: auto; margin-top: 6px; padding-right: 2px }
.chpick__group { position: sticky; top: 0; z-index: 1; margin: 0; padding: 7px 8px 4px; font-size: 11.5px; font-weight: 700; letter-spacing: .04em; color: var(--text-3); background: var(--card-hover, var(--card)) }
.chpick__group.is-recent { color: var(--accent) }
.chpick__list button { display: flex; align-items: baseline; gap: 10px; width: 100%; padding: 7px 10px 7px 14px; border: 0; border-left: 2px solid transparent; background: none; font: inherit; font-size: 13.5px; text-align: left; color: var(--text-2); cursor: pointer; transition: background-color .15s, color .15s }
.chpick__list button span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.chpick__list button em { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: normal; font-size: 11.5px; color: var(--text-3) }
.chpick__list button b { flex: none; min-width: 2ch; font-family: var(--font-display); font-size: 12px; font-weight: 700; text-align: right; color: var(--text-3); font-variant-numeric: tabular-nums }
.chpick__list button.is-active { background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--text) }
.chpick__list button[aria-selected='true'] { border-left-color: var(--accent); color: var(--text); font-weight: 700 }
.chpick__list button[aria-selected='true'] b { color: var(--accent) }
.chpick__none { padding: 18px 10px; font-size: 13px; text-align: center; color: var(--text-3) }
</style>
