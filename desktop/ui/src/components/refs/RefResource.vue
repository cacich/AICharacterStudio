<script setup lang="ts">
import { ref } from 'vue'
import type { ResourceAvailability } from '../../data/refsStore'
import { desk } from '../../data/production'
import { refreshCatalog } from '../../data/catalog'
import { live } from '../../data/workstation'
import { messages as m } from '../../i18n'
import { text as ct } from '../../i18n/sections/refCivitai'

const props = defineProps<{
  name: string
  availability?: ResourceAvailability
  /** 用來查詢該作品的 LoRA 來源。 */
  art?: string
}>()
defineEmits<{ filter: [] }>()

interface Candidate {
  versionId: number; modelName: string; versionName: string; page: string
  baseModel: string; matchedBy: 'hash' | 'name'; installable: boolean
}
const state = ref<'idle' | 'finding' | 'found' | 'none'>('idle')
const candidates = ref<Candidate[]>([])
const installing = ref<number | null>(null)
const error = ref('')

async function find() {
  if (!props.art) return
  state.value = 'finding'
  error.value = ''
  try {
    candidates.value = live
      ? await desk('findCivitaiLora', { art: props.art, name: props.name }) as Candidate[]
      : [{ versionId: 1, modelName: 'Demo LoRA collection', versionName: 'v1.0', page: 'https://civitai.com/', baseModel: 'Krea 2', matchedBy: 'name', installable: true }]
    state.value = candidates.value.length ? 'found' : 'none'
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
    state.value = 'idle'
  }
}

async function install(item: Candidate) {
  if (!props.art || installing.value) return
  installing.value = item.versionId
  error.value = ''
  try {
    const result = live
      ? await desk('installReferenceLora', { art: props.art, name: props.name, civitaiVersion: item.versionId }) as { path: string }
      : { path: 'K2/' + props.name }
    if (props.availability) props.availability.paths = [result.path]
    if (live) await refreshCatalog()
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
  } finally {
    installing.value = null
  }
}
</script>

<template>
  <span class="ref-resource">
    <template v-if="availability && !availability.paths.length">
      <span v-if="art && availability.hash && availability.action === 'search'" class="ref-resource__download">
        <span class="ref-resource__name">{{ name }}</span>
        <span class="ref-resource__status is-missing">{{ m.refs.resource.missing }}</span>
      </span>
      <a v-else class="ref-resource__download" :href="availability.url" target="_blank" rel="noopener noreferrer"
        :title="name + ' · ' + m.refs.resource[availability.action]">
        <span class="ref-resource__name">{{ name }}</span>
        <span class="ref-resource__status is-missing">{{ m.refs.resource.missing }} · {{ m.refs.resource[availability.action] }} ↗</span>
      </a>
      <button type="button" class="ref-resource__filter" :title="m.refs.searchTag(name)" :aria-label="m.refs.searchTag(name)" @click="$emit('filter')">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 3h12L9.5 8.5V13l-3-1.5v-3z" /></svg>
      </button>
    </template>
    <template v-else>
      <button type="button" class="ref-resource__name" :title="name" @click="$emit('filter')">{{ name }}</button>
      <span v-if="availability" class="ref-resource__status" :title="availability.paths.join('\n')">
        ✓ {{ m.refs.resource.installed }}
      </span>
    </template>
    <template v-if="art && availability && (availability.hash || (!availability.paths.length && availability.action === 'search'))">
      <button v-if="state !== 'found'" type="button" class="ref-resource__find" :disabled="state === 'finding'" @click="find">
        {{ state === 'finding' ? ct.finding : ct.find }}
      </button>
      <span v-if="state === 'none'" class="ref-resource__note">{{ ct.none }}</span>
      <span v-if="state === 'found'" class="ref-resource__picks">
        <small v-if="candidates.length > 1">{{ ct.pick }}</small>
        <span v-for="item in candidates" :key="item.versionId" class="ref-resource__pick">
          <a :href="item.page" target="_blank" rel="noopener noreferrer" :title="ct.open">{{ item.modelName }} · {{ item.versionName }} ↗</a>
          <small>{{ item.baseModel }} · {{ item.matchedBy === 'hash' ? ct.hashMatch : ct.nameMatch }}</small>
          <button v-if="item.installable && !availability.paths.length" type="button" class="ref-resource__find" :disabled="installing !== null" @click="install(item)">
            {{ installing === item.versionId ? ct.downloading : ct.download }}
          </button>
        </span>
      </span>
      <small v-if="error" class="ref-resource__error" role="alert">{{ error }}</small>
    </template>
  </span>
</template>

<style scoped>
.ref-resource { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; min-width:0 }
.ref-resource__download { display:inline-flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; max-width:100%; min-width:0; color:inherit; text-decoration:none }
.ref-resource__download:hover .ref-resource__name { color:var(--accent) }
.ref-resource__filter { display:inline-flex; padding:3px; color:var(--text-2) }
.ref-resource__name { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:left; border-bottom:1px dashed var(--line-strong) }
.ref-resource__name:hover { color:var(--accent) }
.ref-resource__status { display:inline-block; padding:1px 5px; border:1px solid currentColor; color:var(--ok); font:600 11px/1.5 var(--font-ui, sans-serif); white-space:nowrap }
.is-missing { color:var(--accent); text-decoration:none }
.is-missing:hover { text-decoration:underline }
.ref-resource__find { padding:1px 7px; border:1px solid var(--line-strong); color:var(--text); background:var(--card); font:600 11px/1.5 var(--font-ui, sans-serif); white-space:nowrap }
.ref-resource__find:hover:not(:disabled) { border-color:var(--accent); color:var(--accent) }
.ref-resource__find:disabled { opacity:.6 }
.ref-resource__note { font-size:11.5px; color:var(--text-3) }
.ref-resource__picks { display:flex; flex-direction:column; gap:4px; flex-basis:100%; padding-left:2px }
.ref-resource__picks small { font-size:11.5px; color:var(--text-2) }
.ref-resource__pick { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; font-size:12px }
.ref-resource__pick a { color:var(--accent); text-decoration:none }
.ref-resource__pick a:hover { text-decoration:underline }
.ref-resource__error { flex-basis:100%; font-size:11.5px; color:var(--bad) }
.ref-resource :is(a,button):focus-visible { outline:2px solid var(--accent); outline-offset:-1px }
</style>
