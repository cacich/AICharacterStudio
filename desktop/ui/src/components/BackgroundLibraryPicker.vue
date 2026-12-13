<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useGridWindow } from '../shared/useGridWindow'
import { useRefsStore } from '../data/refsStore'
import { externalUrl, imageUrl, rows } from '../data/production'
import { addImages, backgroundError } from '../composables/lobbyBackground'
import { closeDialog } from '../composables/motion'
import { text as t } from '../i18n/sections/lobbyBackground'
import { text as gen } from '../i18n/sections/generate'

const props = defineProps<{ mode: 'single' | 'slides' }>()
const emit = defineEmits<{ close: [] }>()
interface Choice { url: string; thumb: string; name: string; group: string }
const library = useRefsStore()
const dialog = ref<HTMLDialogElement>()
const source = ref<'outputs' | 'references'>('outputs')
const search = ref('')
const selection = ref<Choice[]>([])
const busy = ref(false)
const error = ref('')
const request = new AbortController()
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => request.abort())

const items = computed<Choice[]>(() => {
  if (source.value === 'references') {
    return [...library.state.arts].sort((a, b) => b.addedAt - a.addedAt).map(art => ({
      url: externalUrl(art.id), thumb: externalUrl(art.id, 'thumb'), name: art.file, group: art.folder.join('/'),
    }))
  }
  const characters = new Map(rows.value.filter(row => row.kind === 'character').map(row => [row.id, row.data.name]))
  return rows.value.filter(row => row.kind === 'image' && row.data.job && row.data.cull !== 'trash')
    .sort((a, b) => b.created - a.created).map(row => {
      const url = imageUrl(row.id)
      return { url, thumb: row.data.thumb ? url + '?field=thumb' : url, name: row.data.name || row.id, group: characters.get(row.character) || '' }
    })
})
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return items.value.filter(item => (item.name + ' ' + item.group).toLowerCase().includes(q))
})
const { scroller, grid, visible, space, reset } = useGridWindow(filtered)
watch([search, source], reset)
const order = computed(() => new Map(selection.value.map((item, i) => [item.url, i + 1])))
function toggle(item: Choice) {
  if (order.value.has(item.url)) selection.value = selection.value.filter(other => other.url !== item.url)
  else if (props.mode === 'single') selection.value = [item]
  else selection.value.push(item)
  error.value = ''
}
const leave = () => closeDialog(dialog.value, () => emit('close'))
async function apply() {
  if (busy.value || !selection.value.length) return
  busy.value = true
  error.value = ''
  try {
    const files: File[] = []
    for (const item of selection.value) {
      const response = await fetch(item.url, { signal: request.signal })
      if (!response.ok) throw new Error(item.name)
      const blob = await response.blob()
      files.push(new File([blob], item.name, { type: blob.type }))
    }
    if (request.signal.aborted) return
    if (await addImages(files, props.mode)) leave()
    else error.value = t.value[backgroundError.value ?? 'write']
  } catch { if (!request.signal.aborted) error.value = t.value.read }
  finally { busy.value = false }
}
</script>

<template>
  <dialog ref="dialog" class="bg-library" closedby="any" :aria-label="t.library" @cancel.prevent="!busy && leave()">
    <header><h2>{{ t.library }}</h2></header>
    <div class="seg" role="group" :aria-label="t.library">
      <button v-for="key in (['outputs', 'references'] as const)" :key="key" type="button" class="seg__btn"
        :class="{ 'is-on': source === key }" :aria-pressed="source === key" @click="source = key"><span>{{ t[key] }}</span></button>
    </div>
    <input v-model="search" type="search" :placeholder="t.search" :aria-label="t.search" />
    <div ref="scroller" class="bg-library__scroll">
    <div ref="grid" class="bg-library__grid" :style="space">
      <p v-if="!filtered.length">{{ gen.picker.empty }}</p>
      <button v-for="item in visible" :key="item.url" type="button" :aria-label="item.name" :title="[item.group, item.name].filter(Boolean).join(' / ')"
        :aria-pressed="order.has(item.url)" :disabled="busy" @click="toggle(item)">
        <img :src="item.thumb" loading="lazy" decoding="async" alt="" />
        <b v-if="order.has(item.url)">{{ order.get(item.url) }}</b><span>{{ item.name }}</span>
      </button>
    </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer>
      <button type="button" class="btn" :disabled="busy" @click="leave"><span>{{ gen.common.cancel }}</span></button>
      <button type="button" class="btn btn--solid" :disabled="busy || !selection.length" @click="apply">
        <span>{{ busy ? t.fetching : t.apply }} · {{ selection.length }}</span>
      </button>
    </footer>
  </dialog>
</template>

<style scoped>
.bg-library {
  width: min(1760px, 94vw);
  height: min(1140px, 90dvh);
  max-width: 94vw;
  max-height: 90dvh;
  margin: auto;
  padding: clamp(14px, 2vw, 36px);
  font-size: clamp(16px, .8vw, 20px);
  flex-direction: column;
  gap: clamp(10px, 1.1dvh, 18px);
  color: var(--text);
  background: var(--bg-raise);
  border: 1px solid var(--line-strong);
}
.bg-library[open] { display: flex; }
h2 { margin: 0; font-size: clamp(24px, 1.5vw, 36px); transform: skewX(var(--studio-slant)); }
.bg-library .seg__btn, .bg-library .btn { font-size: inherit; height: clamp(42px, 4dvh, 54px); }
input { font: inherit; background: var(--card); border: 1px solid var(--line-strong); color: var(--text); padding: 8px 12px; }
.bg-library__scroll { flex: 1; min-height: 0; overflow: auto; overflow-anchor: none; padding: 4px; }
.bg-library__grid {
  display: grid; align-content: start;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(180px, 14vw, 310px)), 1fr));
  gap: clamp(10px, 1vw, 18px);
}
.bg-library__grid p { grid-column: 1/-1; color: var(--text-3); }
.bg-library__grid button { position: relative; border: 1px solid var(--line); min-width: 0; text-align: start; background: var(--card); }
.bg-library__grid button[aria-pressed='true'] { outline: 2px solid var(--accent); }
.bg-library__grid img { display: block; width: 100%; aspect-ratio: 4/3; object-fit: cover; }
.bg-library__grid b { position: absolute; inset: 4px auto auto 4px; padding: 0 5px; background: var(--accent); color: var(--on-accent); }
.bg-library__grid span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 6px 10px; font-size: clamp(16px, .75vw, 18px); }
footer { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; padding-inline: 4px; }
[role='alert'] { color: var(--bad); }
</style>
