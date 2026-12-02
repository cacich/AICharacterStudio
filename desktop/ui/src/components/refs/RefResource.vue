<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { ResourceAvailability } from '../../data/refsStore'
import { desk } from '../../data/production'
import { refreshCatalog } from '../../data/catalog'
import { live } from '../../data/workstation'
import { useLorasStore } from '../../data/lorasStore'
import { checkpointFiles } from '../../data/catalog'
import { builtinFamily, compatible, familyLabel, familyOfBase, isKnown } from '../../shared/modelFamilies'
import { text as kt } from '../../i18n/sections/checkpointModels'
import { messages as m } from '../../i18n'
import { text as ct } from '../../i18n/sections/refCivitai'
import { text as dt } from '../../i18n/sections/downloads'
import { findDownload, isActive } from '../../data/downloadTasks'
import DownloadProgress from '../../shared/components/DownloadProgress.vue'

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
const isModel = computed(() => props.kind === 'model')
/**
 * installed：有完全相符的檔案；alternate：只裝了雜湊和參考圖記錄不同的發布檔（模型才有）；missing：都沒有。
 * 發布檔算「裝了東西」，不再當成未安裝提供下載；但它不是原圖用的檔案，所以不顯示綠色的「已安裝」。
 */
const status = computed(() => !props.availability || props.availability.paths.length ? 'installed'
  : props.availability.alternates?.length ? 'alternate' : 'missing')
const missing = computed(() => status.value === 'missing')
/** 這一項最近一次的下載：進度與結果都從同步的紀錄算出來，離開再回來或重新整理都看得到 */
const task = computed(() => props.art ? findDownload(isModel.value ? 'model' : 'lora', props.art, props.name) : undefined)
const running = computed(() => isActive(task.value))
const busy = computed(() => installing.value !== null || running.value)
/** 上一次沒有下載成功的原因；已經裝好、或正在重新下載時不顯示 */
const problem = computed(() => {
  const last = task.value
  if (!last || running.value || installing.value !== null || status.value === 'installed') return ''
  if (last.status === 'failed') return dt.value.failedNote(last.error || dt.value.status.failed)
  if (last.status === 'interrupted') return dt.value.interruptedNote
  if (last.status === 'cancelled') return dt.value.cancelledNote
  return ''
})
/** 送出後的錯誤；和下載紀錄上的失敗原因相同時只顯示一次（服務回傳的錯誤字串結尾帶換行） */
const shownError = computed(() => {
  const message = error.value.trim()
  return message && !(problem.value && task.value?.status === 'failed' && task.value.error?.trim() === message) ? message : ''
})
/** 工作站目前能生成的模型家族：三個內建模型，加上每個已下載的 checkpoint */
const modelFamilies = computed(() => [...['anima', 'krea2-turbo', 'moss-heal'].map(builtinFamily), ...checkpointFiles.map((file) => file.family)])
/**
 * 檔案已下載，但沒有任何已安裝的生成模型（內建或已下載的 checkpoint）和它同一個家族：「已安裝」不代表生成時用得上，
 * 標出它需要的家族。家族看 LoRA 檔頭判斷的結果，判斷不出來時才看目錄記的基底；都不知道時不標。
 */
const unusableFamily = computed(() => {
  if (isModel.value || !props.availability?.paths.length) return ''
  const paths = props.availability.paths.map((path) => path.replace(/\\/g, '/').toLowerCase())
  const lora = useLorasStore().state.loras.find((item) => item.versions.some((version) => {
    const file = version.file.replace(/\\/g, '/').toLowerCase()
    return paths.some((path) => path === file || path.endsWith('/' + file))
  }))
  if (!lora) return ''
  const family = isKnown(lora.family) ? lora.family : familyOfBase(lora.base).family
  if (!isKnown(family) || modelFamilies.value.some((model) => compatible(model, family))) return ''
  return familyLabel(family)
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
    // 查詢時認出較早下載、還沒記上關聯的發布檔：後端已補上關聯，重新整理一次讓收合的狀態跟著變
    if (live && missing.value && candidates.value.some(item => item.installedPath)) void refreshCatalog()
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
    state.value = 'idle'
  }
}

async function install(item?: Candidate) {
  if (!props.art || busy.value) return
  installing.value = item?.versionId ?? 0
  error.value = ''
  try {
    const result = live
      ? await desk(isModel.value ? 'installReferenceModel' : 'installReferenceLora', {
        art: props.art, name: props.name, civitaiVersion: item?.versionId, alternateSha256: item?.alternateSha256,
      }) as { path: string; catalogOnly?: boolean; coverStatus?: string } | { authRequired: true } | { cancelled: true }
      : { path: (isModel.value ? 'checkpoints/' : 'K2/') + props.name }
    if ('authRequired' in result) {
      pendingAuth.value = item ?? 'find'
      return
    }
    // 使用者取消：結果由下載紀錄顯示，不當成錯誤
    if ('cancelled' in result) return
    downloaded.value = !item?.alternateSha256
    catalogOnly.value = !!result.catalogOnly
    coverUnavailable.value = result.coverStatus === 'unavailable'
    if (item?.alternateSha256) {
      item.installedPath = result.path
      if (props.availability) props.availability.alternates = [...new Set([...(props.availability.alternates ?? []), result.path])]
    } else if (props.availability) props.availability.paths = [result.path]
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
      <button type="button" class="ref-resource__status ref-resource__toggle" :class="{ 'is-missing': missing, 'is-alternate': status === 'alternate' }"
        :aria-expanded="expanded" :aria-label="name + ' · ' + ct.details" :title="status === 'alternate' ? ct.alternateHint : ct.details" @click="toggleDetails">
        {{ missing ? m.refs.resource.missing : status === 'alternate' ? ct.alternateStatus : m.refs.resource.installed }}
        <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
      </button>
      <span v-if="unusableFamily" class="ref-resource__base" :title="kt.noModelHint(unusableFamily)">{{ kt.noModel(unusableFamily) }}</span>
      <!-- 下載進度與上一次的結果都從下載紀錄來，不必展開也看得到 -->
      <DownloadProgress v-if="running && task" class="ref-resource__progress" :task="task" compact />
      <small v-else-if="problem" class="ref-resource__problem" role="status">{{ problem }}<template v-if="!expanded"> · {{ dt.retryHint }}</template></small>
    </template>
    <template v-else-if="availability && missing">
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
      <span v-if="availability && status === 'alternate'" class="ref-resource__status is-alternate" :title="ct.alternateHint">{{ ct.alternateStatus }}</span>
      <span v-else-if="availability" class="ref-resource__status" :title="availability.paths.join('\n')">
        ✓ {{ m.refs.resource.installed }}
      </span>
    </template>
    <span v-if="art && availability && expanded" class="ref-resource__details">
      <span v-for="path in availability.paths" :key="path" class="ref-resource__note">{{ path }}</span>
      <span v-for="path in availability.alternates ?? []" :key="'alt:' + path" class="ref-resource__note" :title="ct.alternateHint">{{ ct.alternatePath(path) }}</span>
      <a v-if="(missing || isModel) && (availability.action !== 'search' || state === 'none' || error)"
        :href="availability.url" target="_blank" rel="noopener noreferrer">{{ isModel && availability.action === 'download' ? ct.sourcePage : m.refs.resource[availability.action] }} ↗</a>
      <span v-if="state === 'finding'" class="ref-resource__note" role="status">{{ ct.finding }}</span>
      <button v-if="catalogModel && !availability.paths.length && !running" type="button" class="ref-resource__find" :disabled="busy" @click="install()">{{ installing === null ? ct.download : dt.preparing }}</button>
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
          <button v-else-if="(item.alternateSha256 || (item.installable && !availability.paths.length)) && !pendingAuth && !(running && installing === item.versionId)" type="button" class="ref-resource__find" :disabled="busy" @click="install(item)">
            {{ installing === item.versionId ? dt.preparing : item.alternateSha256 ? ct.downloadAlternate : ct.download }}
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
      <small v-if="shownError" class="ref-resource__error" role="alert">{{ shownError }}</small>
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
/* 只裝了雜湊不同的發布檔：同樣用提醒色，不是綠色的「已安裝」也不是未安裝的連結樣式 */
.ref-resource__status.is-alternate { color:var(--warn) }
.ref-resource__progress { flex-basis:100%; padding-block:2px 4px }
.ref-resource__problem { flex-basis:100%; font-size:11.5px; color:var(--bad) }
.ref-resource__details { flex-basis:100%; display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; padding-block:3px; overflow-wrap:anywhere }
.ref-resource__details > a { color:var(--accent); font-size:12px }
/* 長路徑與說明在面板寬度內換行，不被裁掉（模型欄的 dd 設了 nowrap） */
.ref-resource__details, .ref-resource__problem { white-space:normal }
.ref-resource__details > * { min-width:0; max-width:100% }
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
