<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { ResourceAvailability } from '../../data/refsStore'
import { desk } from '../../data/production'
import { refreshCatalog } from '../../data/catalog'
import { live } from '../../data/workstation'
import { GENERATION_LORA_BASES, useLorasStore } from '../../data/lorasStore'
import { messages as m } from '../../i18n'
import { text as ct } from '../../i18n/sections/refCivitai'

const props = defineProps<{
  name: string
  availability?: ResourceAvailability
  kind?: 'model' | 'lora'
  art?: string
}>()
defineEmits<{ filter: [] }>()

interface Candidate {
  versionId: number; modelName: string; versionName: string; page: string
  baseModel: string; matchedBy: 'hash' | 'name' | 'version'; installable: boolean; hashMismatch?: boolean
  alternateSha256?: string; installedPath?: string; sizeKB?: number
}
const state = ref<'idle' | 'finding' | 'found' | 'none'>('idle')
const candidates = ref<Candidate[]>([])
const installing = ref<number | null>(null)
const error = ref('')
const expanded = ref(false)
const openSettings = inject<() => void>('openCivitaiSettings')
const pendingAuth = ref<Candidate | 'find' | null>(null)
const downloaded = ref(false)
const catalogOnly = ref(false)
const coverUnavailable = ref(false)
const missing = computed(() => props.availability?.paths.length === 0)
const isModel = computed(() => props.kind === 'model')
/** 檔案已下載，但它的基礎模型不是工作站能生成的模型（例如 SD 1.5）：「已安裝」不代表生成時用得上，把基礎模型標出來 */
const foreignBase = computed(() => {
  if (isModel.value || !props.availability?.paths.length) return ''
  const paths = props.availability.paths.map((path) => path.replace(/\\/g, '/').toLowerCase())
  const lora = useLorasStore().state.loras.find((item) => item.versions.some((version) => {
    const file = version.file.replace(/\\/g, '/').toLowerCase()
    return paths.some((path) => path === file || path.endsWith('/' + file))
  }))
  return lora?.base && !GENERATION_LORA_BASES.includes(lora.base) ? lora.base : ''
})
const catalogModel = computed(() => isModel.value && !!props.availability?.installable)
const canFind = computed(() => !catalogModel.value && (!!props.availability?.hash || (missing.value && (props.availability?.action === 'search' || props.availability?.url.startsWith('https://civitai.com/')))))

function toggleDetails() {
  expanded.value = !expanded.value
  if (expanded.value && canFind.value && state.value === 'idle') void find()
}

async function find() {
  if (!props.art) return
  state.value = 'finding'
  error.value = ''
  try {
    const result = live
      ? await desk(isModel.value ? 'findCivitaiModel' : 'findCivitaiLora', { art: props.art, name: props.name }) as Candidate[] | { authRequired: true }
      : [{ versionId: 1, modelName: isModel.value ? props.name : 'Demo LoRA collection', versionName: 'v1.0', page: 'https://civitai.com/', baseModel: 'Krea 2', matchedBy: 'name', installable: true }]
    if (!Array.isArray(result)) {
      pendingAuth.value = 'find'
      state.value = 'idle'
      return
    }
    candidates.value = result as Candidate[]
    state.value = candidates.value.length ? 'found' : 'none'
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
    state.value = 'idle'
  }
}

async function install(item?: Candidate) {
  if (!props.art || installing.value !== null) return
  installing.value = item?.versionId ?? 0
  error.value = ''
  try {
    const result = live
      ? await desk(isModel.value ? 'installReferenceModel' : 'installReferenceLora', {
        art: props.art, name: props.name, civitaiVersion: item?.versionId, alternateSha256: item?.alternateSha256,
      }) as { path: string; catalogOnly?: boolean; coverStatus?: string } | { authRequired: true }
      : { path: (isModel.value ? 'checkpoints/' : 'K2/') + props.name }
    if ('authRequired' in result) {
      pendingAuth.value = item ?? 'find'
      return
    }
    downloaded.value = !item?.alternateSha256
    catalogOnly.value = !!result.catalogOnly
    coverUnavailable.value = result.coverStatus === 'unavailable'
    if (item?.alternateSha256) item.installedPath = result.path
    else if (props.availability) props.availability.paths = [result.path]
    if (live) await refreshCatalog()
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
  } finally {
    installing.value = null
  }
}

function retry() {
  const pending = pendingAuth.value
  if (!pending) return
  pendingAuth.value = null
  if (pending === 'find') void find()
  else void install(pending)
}
</script>

<template>
  <span class="ref-resource">
    <template v-if="art && availability">
      <button type="button" class="ref-resource__name" :title="m.refs.searchTag(name)" @click="$emit('filter')">{{ name }}</button>
      <button type="button" class="ref-resource__status ref-resource__toggle" :class="{ 'is-missing': missing }"
        :aria-expanded="expanded" :aria-label="name + ' · ' + ct.details" :title="ct.details" @click="toggleDetails">
        {{ missing ? m.refs.resource.missing : m.refs.resource.installed }}
        <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
      </button>
      <span v-if="foreignBase" class="ref-resource__base" :title="m.refs.resource.foreignBaseHint(foreignBase)">{{ m.refs.resource.foreignBase(foreignBase) }}</span>
    </template>
    <template v-else-if="availability && !availability.paths.length">
      <a class="ref-resource__download" :href="availability.url" target="_blank" rel="noopener noreferrer"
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
    <span v-if="art && availability && expanded" class="ref-resource__details">
      <span v-for="path in availability.paths" :key="path" class="ref-resource__note">{{ path }}</span>
      <a v-if="(missing || isModel) && (availability.action !== 'search' || state === 'none' || error)"
        :href="availability.url" target="_blank" rel="noopener noreferrer">{{ isModel && availability.action === 'download' ? ct.sourcePage : m.refs.resource[availability.action] }} ↗</a>
      <span v-if="state === 'finding'" class="ref-resource__note" role="status">{{ ct.finding }}</span>
      <button v-if="catalogModel && missing" type="button" class="ref-resource__find" :disabled="installing !== null" @click="install()">{{ installing === null ? ct.download : ct.downloading }}</button>
      <button v-if="!pendingAuth && canFind && (state === 'none' || state === 'idle')" type="button" class="ref-resource__find" @click="find">{{ ct.find }}</button>
      <span v-if="state === 'none'" class="ref-resource__note">{{ ct.none }}</span>
      <span v-if="state === 'found'" class="ref-resource__picks">
        <small v-if="candidates.length > 1">{{ ct.pick }}</small>
        <span v-for="item in candidates" :key="item.versionId" class="ref-resource__pick">
          <a :href="item.page" target="_blank" rel="noopener noreferrer" :title="ct.open">{{ item.modelName }} · {{ item.versionName }} ↗</a>
          <small>{{ item.baseModel }} · {{ item.hashMismatch ? ct.hashMismatch : item.matchedBy === 'hash' ? ct.hashMatch : item.matchedBy === 'version' ? ct.versionMatch : ct.nameMatch }}</small>
          <small v-if="item.alternateSha256 && availability.hash" class="ref-resource__comparison" :title="'SHA-256: ' + item.alternateSha256">
            {{ ct.compareHashes(availability.hash.toUpperCase(), item.alternateSha256.slice(0, availability.hash.length).toUpperCase()) }}
          </small>
          <small v-if="item.installedPath" role="status" :title="item.installedPath">{{ ct.alternateInstalled }}</small>
          <button v-else-if="(item.alternateSha256 || (item.installable && !availability.paths.length)) && !pendingAuth" type="button" class="ref-resource__find" :disabled="installing !== null" @click="install(item)">
            {{ installing === item.versionId ? ct.downloading : item.alternateSha256 ? ct.downloadAlternate : ct.download }}
            <template v-if="item.alternateSha256 && item.sizeKB && installing !== item.versionId"> · {{ (item.sizeKB / 1048576).toFixed(2) }} GiB</template>
          </button>
        </span>
      </span>
      <span v-if="pendingAuth" class="ref-resource__auth">
        <span role="status">{{ ct.authHint }}</span>
        <button class="ref-resource__find" type="button" @click="openSettings?.()">{{ ct.settings }}</button>
        <button class="ref-resource__find" type="button" @click="retry">{{ ct.retry }}</button>
      </span>
      <small v-if="downloaded" role="status">{{ isModel ? ct.modelAdded : catalogOnly ? ct.catalogOnly : ct.added }} {{ coverUnavailable ? ct.coverUnavailable : '' }}</small>
      <small v-if="error" class="ref-resource__error" role="alert">{{ error }}</small>
    </span>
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
.ref-resource__toggle { cursor:pointer; background:transparent }
/* 已安裝但生成模型用不上：用提醒色，和綠色的「已安裝」分開 */
.ref-resource__base { padding:1px 5px; border:1px solid currentColor; color:var(--warn); font:600 11px/1.5 var(--font-ui, sans-serif); white-space:nowrap }
.ref-resource__details { flex-basis:100%; display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; padding-block:3px; overflow-wrap:anywhere }
.ref-resource__details > a { color:var(--accent); font-size:12px }
.ref-resource__auth { display:flex; flex-wrap:wrap; align-items:center; gap:5px; font-size:12px }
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
.ref-resource__comparison { flex-basis:100%; }
.ref-resource__error { flex-basis:100%; font-size:11.5px; color:var(--bad) }
.ref-resource :is(a,button):focus-visible { outline:2px solid var(--accent); outline-offset:-1px }
</style>
