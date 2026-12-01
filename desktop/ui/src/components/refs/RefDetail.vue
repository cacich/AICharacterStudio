<script setup lang="ts">
import { splitTags } from '../../data/tags'

import { endReference } from '../../data/referenceRemix'
import {live} from '../../data/workstation'
import { downloads, installSelected } from '../../data/referenceDownloads'
import {loadDetail,externalUrl} from '../../data/production'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { graphOf, rawOf, type LibraryWorkflow, type RefArt, type RefWorkflow } from '../../data/refsStore'
import { popoverLeft } from '../../composables/popover'
import { messages } from '../../i18n'
import NodeGraph from '../jobs/NodeGraph.vue'
import MiniGraph from './MiniGraph.vue'
import RefResource from './RefResource.vue'
import WflLoraChoice from '../workflows/WflLoraChoice.vue'
import { defaultDrops } from '../../data/workflowLoras'
import { artwork, ratioLabel } from './art'

const props = defineProps<{
  art: RefArt
  workflow?: RefWorkflow
  /** 工作流的顯示名稱（使用者取的名字，或由技法組出來的） */
  workflowLabel: string
  /** 在目前清單中的位置（從 1 開始）；不在清單裡就是 0 */
  index: number
  total: number
  full: boolean
  sameWorkflow: number
  sameSetting: number
  /** 工作流管理裡已經保存的工作流，另存時用來判斷是否重複 */
  library: LibraryWorkflow[]
}>()

const emit = defineEmits<{
  close: []
  prev: []
  next: []
  'toggle-full': []
  zoom: []
  fav: []
  filter: [key: 'model' | 'lora' | 'sampler', value: string]
  scope: [path: string[]]
  search: [text: string]
  notify: [text: string]
  rename: [id: string, name: string]
  /** dropLoras：另存時從工作流移除的 LoRA */
  save: [name: string, version: string, dropLoras: string[]]
  send: []
  'same-workflow': []
  'same-setting': []
}>()

const m = messages
const meta = computed(() => props.art.meta)

const checkedLoras = ref<string[]>([])
const installableLoras = computed(() => Object.entries(meta.value?.availability?.lora ?? {})
  .filter(([, value]) => value.installable && !value.paths.length).map(([name]) => name))
const selection = computed(() => checkedLoras.value.filter(name => installableLoras.value.includes(name)))
const thisBatch = computed(() => downloads.art === props.art.id)
watch(() => props.art.id, () => { checkedLoras.value = [] })
watch(installableLoras, names => { checkedLoras.value = checkedLoras.value.filter(name => names.includes(name)) })

/* ---------- 分頁 ---------- */
const TABS = ['recipe', 'prompt', 'flow', 'raw'] as const
// 換圖時停在同一個分頁，方便連續比較
const tab = ref<(typeof TABS)[number]>('recipe')
const promptView = ref<'tags' | 'text'>('tags')

watch(() => externalUrl(props.art.id,'metadata'), async (_, __, cleanup) => {
  if (!live) return
  let current = true
  cleanup(() => { current = false })
  try { await loadDetail(props.art.id) }
  catch (error) { if (current) { emit('notify',String(error)); emit('close') } }
}, {immediate:true})
const graph = computed(() => graphOf(props.art))
const raw = computed(() => rawOf(props.art))
const positiveTags = computed(() => splitTags(meta.value?.positive ?? ''))

/* ---------- 複製 ---------- */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch (error) {
    emit('notify', String(error))
    return
  }
  emit('notify', m.value.refs.copied)
}

function copyForAi() {
  const x = meta.value
  if (!x) return
  const t = m.value.refs
  const lines = [
    t.aiPreface,
    `[Studio Reference: ${props.art.id}]`,
    '',
    `${props.art.file} (${props.art.width}×${props.art.height})`,
    `${t.filters.workflow}: ${props.workflowLabel}${props.workflow ? ` [${props.workflow.techniques.map((k) => t.techniques[k]).join(', ')}]` : ''}`,
    `${t.facts.model}: ${x.model}`,
    x.loras.length ? `LoRA: ${x.loras.map((l) => `${l.name} (${l.weight ?? '—'} / ${l.clip ?? '—'})`).join(', ')}` : '',
    `${t.facts.sampler}: ${x.sampler} / ${x.scheduler} · ${x.steps} steps · CFG ${x.cfg} · seed ${x.seed} · denoise ${x.denoise}`,
    '',
    `${t.positive}:`,
    x.positive,
    '',
    `${t.negative}:`,
    x.negative,
    endReference,
  ]
  copy(lines.filter((line, i) => line || lines[i - 1]).join('\n'))
}

async function copyCanvas() {
  if(live)return copy((await loadDetail(props.art.id)).exports.workflow)
  if (!graph.value) return
  copy(JSON.stringify({ nodes: graph.value.nodes.map(({ id, title, widgets }) => ({ id, type: title, widgets })), links: graph.value.links }, null, 2))
}

/* ---------- 更多 ---------- */
const moreOpen = ref(false)
const moreRoot = ref<HTMLElement>()
const moreMenu = ref<HTMLElement>()
const moreShift = ref(0)

// 選單開在按鈕下方；哪一邊放不下就往另一邊移，不會被面板邊緣裁掉
async function toggleMore() {
  moreOpen.value = !moreOpen.value
  if (!moreOpen.value) return
  moreShift.value = 0
  await nextTick()
  if (moreRoot.value && moreMenu.value) moreShift.value = popoverLeft(moreRoot.value, moreMenu.value.offsetWidth)
}

function onOutside(e: PointerEvent) {
  if (moreOpen.value && !moreRoot.value?.contains(e.target as Node)) moreOpen.value = false
}

async function pickMore(action: () => void | Promise<void>) {
  moreOpen.value = false
  try { await action() } catch (error) { emit('notify',String(error)) }
}
async function copyApi() {
  const json = live ? (await loadDetail(props.art.id)).exports?.prompt : raw.value
  if (json) await copy(json)
}

/* ---------- 另存工作流 ---------- */
const saving = ref(false)
const saveName = ref('')
const saveVersion = ref('v1')
const saveField = ref<HTMLInputElement>()

/** 遇到完全相同的工作流時，使用者仍堅持要另存 */
const forceSave = ref(false)
/** 另存時要從工作流移除的 LoRA；預設拿掉角色 LoRA，只留畫風 */
const dropLoras = ref<string[]>([])

const entryName = (entry: Pick<LibraryWorkflow, 'name' | 'version'>) => `${entry.name} ${entry.version}`
const versionNo = (version: string) => Number(/\d+/.exec(version)?.[0] ?? 0)

/** 工作流管理裡結構相同（節點與接線一樣）的工作流，新的版本排前面 */
const matches = computed(() =>
  props.library.filter((entry) => entry.fingerprint === meta.value?.workflow).sort((a, b) => versionNo(b.version) - versionNo(a.version)),
)
/** 其中連生成設定都一樣的那一個 */
const exact = computed(() => matches.value.find((entry) => entry.setting === meta.value?.setting))

/** 名稱＋版本已經被用掉 */
const clash = computed(() => {
  const name = saveName.value.trim().toLowerCase()
  const version = saveVersion.value.trim().toLowerCase()
  return props.library.some((entry) => entry.name.toLowerCase() === name && entry.version.toLowerCase() === version)
})

async function openSave() {
  const base = matches.value[0]
  forceSave.value = false
  dropLoras.value = defaultDrops(meta.value?.loras ?? [])
  if (base) {
    // 已有相同結構：預設存成那個工作流的下一個版本
    const used = props.library.filter((entry) => entry.name === base.name).map((entry) => versionNo(entry.version))
    saveName.value = base.name
    saveVersion.value = `v${Math.max(0, ...used) + 1}`
  } else {
    saveName.value = props.workflow?.name ?? props.art.file.replace(/\.[a-z]+$/i, '')
    saveVersion.value = 'v1'
  }
  saving.value = true
  await nextTick()
  saveField.value?.select()
}

async function saveAnyway() {
  forceSave.value = true
  await nextTick()
  saveField.value?.select()
}

function submitSave() {
  const name = saveName.value.trim()
  const version = saveVersion.value.trim()
  if (!name || !version || clash.value) return
  emit('save', name, version, [...dropLoras.value])
  saving.value = false
  emit('notify', m.value.refs.saveForm.done(`${name} ${version}`))
}

/* ---------- 工作流命名 ---------- */
const renaming = ref(false)
const draft = ref('')
const renameField = ref<HTMLInputElement>()

async function startRename() {
  draft.value = props.workflow?.name ?? ''
  renaming.value = true
  await nextTick()
  renameField.value?.focus()
}

function commitRename() {
  if (renaming.value && props.workflow) emit('rename', props.workflow.id, draft.value)
  renaming.value = false
}

// 換圖時收起暫時性的介面
watch(
  () => props.art.id,
  () => {
    saving.value = false
    renaming.value = false
    moreOpen.value = false
  },
)

/** 收起表單或選單；有東西被收起就回傳 true（外層按 Esc 時先呼叫，不直接關掉面板） */
function dismiss() {
  if (!saving.value && !renaming.value && !moreOpen.value) return false
  saving.value = false
  renaming.value = false
  moreOpen.value = false
  return true
}

defineExpose({ dismiss })

onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
  <section class="rd" data-popover-bounds :aria-label="art.file">
    <header class="rd__head">
      <div class="rd__title">
        <h2 :title="art.file">{{ art.file }}</h2>
        <p class="rd__path">
          <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3">
            <path d="M1.5 3.5h4l1.2 1.5h5.8v6.5h-11z" />
          </svg>
          <button type="button" @click="emit('scope', [])">{{ m.refs.root }}</button>
          <template v-for="(name, i) in art.folder" :key="i">
            <i>›</i>
            <button type="button" @click="emit('scope', art.folder.slice(0, i + 1))">{{ name }}</button>
          </template>
        </p>
      </div>

      <div class="rd__nav">
        <span v-if="index">{{ m.refs.position(index, total) }}</span>
        <button type="button" :aria-label="m.refs.prev" :title="m.refs.prev" :disabled="total < 2" @click="emit('prev')">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg>
        </button>
        <button type="button" :aria-label="m.refs.next" :title="m.refs.next" :disabled="total < 2" @click="emit('next')">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
        </button>
        <i />
        <button
          type="button"
          :aria-pressed="full"
          :aria-label="full ? m.refs.collapse : m.refs.expand"
          :title="full ? m.refs.collapse : m.refs.expand"
          @click="emit('toggle-full')"
        >
          <svg v-if="!full" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M1.5 4.5v-3h3M7.5 1.5h3v3M10.5 7.5v3h-3M4.5 10.5h-3v-3" />
          </svg>
          <svg v-else viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M4.5 1.5v3h-3M10.5 4.5h-3v-3M7.5 10.5v-3h3M1.5 7.5h3v3" />
          </svg>
        </button>
        <button type="button" :aria-label="m.refs.close" :title="m.refs.close" @click="emit('close')">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </div>
    </header>

    <div class="rd__body">
      <!-- 圖片 -->
      <div class="rd__media">
        <button
          class="rd__image"
          type="button"
          :style="{ '--ar': art.width / art.height }"
          :aria-label="m.refs.actions.zoom"
          :title="m.refs.actions.zoom"
          @click="emit('zoom')"
        >
          <img v-if="live" :key="art.id" :src="externalUrl(art.id)" :alt="art.file" />
          <i v-else :style="{ background: artwork(art.hue, art.seed) }" />
        </button>
        <p class="rd__caption">
          <b>{{ art.format }}</b>
          <span>{{ art.width }} × {{ art.height }}</span>
          <span>{{ ratioLabel(art) }}</span>
          <span v-if="!meta" class="rd__nometa">{{ m.refs.noMeta }}</span>
        </p>
      </div>

      <div class="rd__info">
        <!-- 動作 -->
        <div class="rd__actions">
          <button class="btn rd__fav" type="button" :class="{ 'is-on': art.favorite }" :aria-pressed="art.favorite" @click="emit('fav')">
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" :fill="art.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
              {{ art.favorite ? m.refs.removeFav : m.refs.addFav }}
            </span>
          </button>
          <button class="btn btn--solid" type="button" :disabled="!meta" @click="copyForAi">
            <span>{{ m.refs.actions.ai }}</span>
          </button>
          <button class="btn" type="button" :disabled="!meta" :aria-expanded="saving" @click="saving ? (saving = false) : openSave()">
            <span>{{ m.refs.actions.save }}</span>
          </button>
          <button class="btn" type="button" :disabled="!meta" @click="emit('send')">
            <span>
              {{ m.refs.actions.send }}
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
            </span>
          </button>

          <div ref="moreRoot" class="rd__more">
            <button class="btn" type="button" aria-haspopup="menu" :aria-expanded="moreOpen" :aria-label="m.refs.actions.more" :title="m.refs.actions.more" @click="toggleMore">
              <span>
                <svg viewBox="0 0 14 14" width="14" height="14" fill="currentColor"><circle cx="2.5" cy="7" r="1.3" /><circle cx="7" cy="7" r="1.3" /><circle cx="11.5" cy="7" r="1.3" /></svg>
              </span>
            </button>
            <div v-if="moreOpen" ref="moreMenu" class="rd__menu" role="menu" :style="{ left: `${moreShift}px` }">
              <button type="button" role="menuitem" :disabled="!meta?.hasCanvas" :title="meta?.hasCanvas ? undefined : m.refs.missing" @click="pickMore(copyCanvas)">
                {{ m.refs.actions.canvas }}
              </button>
              <button type="button" role="menuitem" :disabled="!meta?.hasApi" :title="meta?.hasApi ? undefined : m.refs.missing" @click="pickMore(copyApi)">
                {{ m.refs.actions.api }}
              </button>
              <button type="button" role="menuitem" @click="pickMore(() => emit('notify', m.refs.openFolder))">{{ m.refs.openFolder }}</button>
            </div>
          </div>
        </div>

        <!-- 另存工作流 -->
        <div v-if="saving" class="rd__save" :class="{ 'is-exact': exact && !forceSave }">
          <!-- 工作流管理裡已經有相同的工作流 -->
          <div v-if="matches.length" class="rd__dupe" role="alert">
            <h3>{{ exact ? m.refs.saveForm.exactTitle : m.refs.saveForm.similarTitle }}</h3>
            <p>{{ exact ? m.refs.saveForm.exactNote(entryName(exact)) : m.refs.saveForm.similarNote(entryName(matches[0])) }}</p>
            <ul>
              <li v-for="entry in matches" :key="entry.id" :class="{ 'is-exact': entry === exact }">
                <b>{{ entry.name }}</b>
                <em>{{ entry.version }}</em>
                <span>{{ entry === exact ? m.refs.saveForm.exact : m.refs.saveForm.sameStructure }}</span>
              </li>
            </ul>
          </div>

          <div v-if="exact && !forceSave" class="rd__saveform">
            <button class="btn btn--solid" type="button" @click="saving = false"><span>{{ m.refs.saveForm.skip }}</span></button>
            <button class="btn" type="button" @click="saveAnyway"><span>{{ m.refs.saveForm.anyway }}</span></button>
          </div>

          <form v-else class="rd__saveform" @submit.prevent="submitSave">
            <label>
              <span>{{ m.refs.saveForm.name }}</span>
              <input ref="saveField" v-model="saveName" type="text" maxlength="60" required />
            </label>
            <label class="rd__save-ver">
              <span>{{ m.refs.saveForm.version }}</span>
              <input v-model="saveVersion" type="text" maxlength="12" required :aria-invalid="clash" />
            </label>
            <!-- 這張圖可能是為某個角色做的：可以只留畫風，把角色 LoRA 拿掉 -->
            <WflLoraChoice v-if="meta?.loras.length" v-model="dropLoras" :loras="meta.loras" class="rd__save-loras" />
            <button class="btn btn--solid" type="submit" :disabled="clash">
              <span>{{ matches.length ? m.refs.saveForm.saveVersion : m.refs.saveForm.save }}</span>
            </button>
            <button class="btn" type="button" @click="saving = false"><span>{{ m.refs.saveForm.cancel }}</span></button>
            <p v-if="clash" class="rd__clash">{{ m.refs.saveForm.clash(`${saveName.trim()} ${saveVersion.trim()}`) }}</p>
          </form>
        </div>

        <template v-if="meta">
          <div class="rtabs" role="tablist">
            <button v-for="key in TABS" :key="key" type="button" role="tab" :aria-selected="tab === key" :class="{ 'is-on': tab === key }" @click="tab = key">
              <span>{{ m.refs.tabs[key] }}</span>
            </button>
          </div>

          <!-- 配方 -->
          <div v-if="tab === 'recipe'" class="rd__pane">
            <section v-if="workflow" class="rd__wf">
              <div class="rd__wfgraph"><MiniGraph :nodes="workflow.graph.nodes" :links="workflow.graph.links" /></div>
              <div class="rd__wftext">
                <form v-if="renaming" @submit.prevent="commitRename">
                  <input ref="renameField" v-model="draft" type="text" maxlength="40" :placeholder="m.refs.renamePlaceholder" :aria-label="m.refs.rename" @blur="commitRename" />
                </form>
                <p v-else class="rd__wfname">
                  <b :class="{ 'is-auto': !workflow.name }">{{ workflowLabel }}</b>
                  <button type="button" :aria-label="m.refs.rename" :title="m.refs.rename" @click="startRename">
                    <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.3">
                      <path d="M2 10l.6-2.4L8.4 1.8l1.8 1.8-5.8 5.8zM7.3 2.9l1.8 1.8" />
                    </svg>
                  </button>
                </p>
                <p class="rd__wftags">
                  <span v-for="t in workflow.techniques" :key="t">{{ m.refs.techniques[t] }}</span>
                </p>
                <p class="rd__wfmeta">
                  #{{ workflow.id }} · {{ m.refs.nodes(workflow.nodeCount) }}
                  <i v-if="workflow.saved">{{ m.refs.inLibrary }}</i>
                </p>
              </div>
              <button class="rd__link" type="button" @click="emit('same-workflow')">{{ m.refs.sameWorkflow(sameWorkflow) }}</button>
            </section>

            <dl class="rd__facts">
              <div class="is-wide">
                <dt>{{ m.refs.facts.model }}</dt>
                <dd class="rd__models">
                  <RefResource v-for="name in meta.models ?? [meta.model]" :key="name" :name="name"
                    :availability="meta.availability?.model[name]" @filter="emit('filter', 'model', name)" />
                </dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.sampler }}</dt>
                <dd><button type="button" @click="emit('filter', 'sampler', meta.sampler)">{{ meta.sampler }}</button></dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.scheduler }}</dt>
                <dd>{{ meta.scheduler }}</dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.steps }}</dt>
                <dd>{{ meta.steps }}</dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.cfg }}</dt>
                <dd>{{ meta.cfg }}</dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.denoise }}</dt>
                <dd>{{ meta.denoise.toFixed(2) }}</dd>
              </div>
              <div>
                <dt>{{ m.refs.facts.size }}</dt>
                <dd>{{ art.width }} × {{ art.height }}</dd>
              </div>
              <div class="is-wide">
                <dt>{{ m.refs.facts.seed }}</dt>
                <dd>
                  <button type="button" :title="m.refs.copy" @click="copy(String(meta.seed))">{{ meta.seed }}</button>
                </dd>
              </div>
            </dl>

            <section v-if="meta.loras.length" class="rd__loras">
              <header>
                <h3>LoRA</h3>
                <span>{{ m.refs.strength.model }} / {{ m.refs.strength.clip }}</span>
              </header>
              <div v-if="installableLoras.length" class="rd__download-tools">
                <label><input type="checkbox" :checked="selection.length === installableLoras.length"
                  :indeterminate="selection.length > 0 && selection.length < installableLoras.length" :disabled="downloads.busy"
                  @change="checkedLoras = ($event.target as HTMLInputElement).checked ? [...installableLoras] : []" />
                  {{ m.refs.resource.selectMissing }}
                </label>
                <button type="button" class="btn btn--solid" :disabled="downloads.busy || !selection.length"
                  @click="installSelected(art, selection)"><span>{{ m.refs.resource.install }} ({{ selection.length }})</span></button>
              </div>
              <p v-if="thisBatch" class="rd__download-state" role="status">
                {{ m.refs.resource.installed }} {{ downloads.done }} / {{ downloads.total }}
                <template v-if="downloads.current"> · {{ m.refs.resource.downloading }} {{ downloads.current }}</template>
              </p>
              <div v-for="lora in meta.loras" :key="lora.name" class="rd__lora">
                <div class="rd__lora-file">
                  <input v-if="installableLoras.includes(lora.name)" v-model="checkedLoras" type="checkbox"
                    :value="lora.name" :aria-label="m.refs.resource.install + ' · ' + lora.name" :disabled="downloads.busy" />
                  <RefResource :key="[art.id, art.addedAt, meta.availability?.lora[lora.name]?.hash].join('/')" :name="lora.name" :art="art.id" :availability="meta.availability?.lora[lora.name]" @filter="emit('filter', 'lora', lora.name)" />
                  <small v-if="thisBatch && downloads.errors[lora.name]" role="alert">{{ downloads.errors[lora.name] }}</small>
                </div>
                <span class="rd__bars">
                  <i :style="{ '--v': (lora.weight ?? 0) / 1.2 }" />
                  <i :style="{ '--v': (lora.clip ?? 0) / 1.2 }" />
                </span>
                <em>{{ lora.weight?.toFixed(2) ?? '—' }} / {{ lora.clip?.toFixed(2) ?? '—' }}</em>
              </div>
            </section>

            <button class="rd__link rd__link--block" type="button" @click="emit('same-setting')">{{ m.refs.sameSetting(sameSetting) }}</button>
          </div>

          <!-- 提示詞 -->
          <div v-else-if="tab === 'prompt'" class="rd__pane">
            <section class="rd__prompt">
              <header>
                <h3>{{ m.refs.positive }}</h3>
                <div class="rd__switch">
                  <button type="button" :class="{ 'is-on': promptView === 'tags' }" :aria-pressed="promptView === 'tags'" @click="promptView = 'tags'">{{ m.refs.asTags }}</button>
                  <button type="button" :class="{ 'is-on': promptView === 'text' }" :aria-pressed="promptView === 'text'" @click="promptView = 'text'">{{ m.refs.asText }}</button>
                </div>
                <button class="rd__copy" type="button" @click="copy(meta.positive)">{{ m.refs.copy }}</button>
              </header>
              <p v-if="promptView === 'text'" class="rd__text">{{ meta.positive }}</p>
              <p v-else class="rd__tags">
                <button v-for="tag in positiveTags" :key="tag" class="chip" type="button" :title="m.refs.searchTag(tag)" @click="emit('search', tag)">{{ tag }}</button>
              </p>
            </section>

            <section class="rd__prompt">
              <header>
                <h3>{{ m.refs.negative }}</h3>
                <button class="rd__copy" type="button" @click="copy(meta.negative)">{{ m.refs.copy }}</button>
              </header>
              <p class="rd__text">{{ meta.negative }}</p>
            </section>

            <section v-if="meta.triggers.length" class="rd__prompt">
              <header>
                <h3>{{ m.refs.triggers }}</h3>
                <button class="rd__copy" type="button" @click="copy(meta.triggers.join(', '))">{{ m.refs.copy }}</button>
              </header>
              <p class="rd__tags">
                <button v-for="tag in meta.triggers" :key="tag" class="chip chip--on" type="button" :title="m.refs.searchTag(tag)" @click="emit('search', tag)">{{ tag }}</button>
              </p>
            </section>
          </div>

          <!-- 流程 -->
          <div v-else-if="tab === 'flow'" class="rd__pane rd__pane--flow">
            <div class="rd__flow">
              <NodeGraph v-if="graph" static :nodes="graph.nodes" :links="graph.links" :hue="art.hue" />
            </div>
          </div>

          <!-- 原始紀錄 -->
          <div v-else class="rd__pane">
            <section class="rd__prompt">
              <header>
                <h3>API Prompt JSON</h3>
                <button class="rd__copy" type="button" @click="copy(raw)">{{ m.refs.copy }}</button>
              </header>
              <pre class="rd__raw">{{ raw }}</pre>
            </section>
          </div>
        </template>

        <!-- 沒有生成資料 -->
        <div v-else class="rd__bare">
          <h3>{{ m.refs.noMeta }}</h3>
          <p>{{ m.refs.noMetaHint }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style>
.rd {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* 依面板寬度切換單欄／雙欄 */
  container: rd / inline-size;
}

/* ---------- 標題列 ---------- */
.rd__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 10px 12px 22px;
  border-bottom: 1px solid var(--line);
}

.rd__title {
  flex: 1;
  min-width: 0;
}

.rd__title h2 {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rd__path {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  color: var(--text-3);
}

.rd__path svg {
  flex: none;
}

.rd__path i {
  font-style: normal;
}

.rd__path button {
  color: var(--text-2);
  transition: color 0.15s;
}

.rd__path button:hover {
  color: var(--accent);
}

.rd__nav {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
}

.rd__nav span {
  margin-right: 6px;
  font-family: var(--font-display);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.rd__nav > i {
  width: 1px;
  height: 16px;
  margin: 0 5px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.rd__nav button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.rd__nav button:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}

.rd__nav button:disabled {
  opacity: 0.35;
  cursor: default;
}

/* ---------- 內容：窄的時候單欄一起捲動 ---------- */
.rd__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.rd__media {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 22px 12px;
  background: var(--bg);
  --mh: 38vh;
}

.rd__image {
  position: relative;
  display: block;
  /* 高度不超過 --mh，寬度不超過欄寬，並維持原圖比例 */
  width: min(100%, calc(var(--mh) * var(--ar)));
  aspect-ratio: var(--ar);
  overflow: hidden;
  cursor: zoom-in;
  box-shadow: var(--lift);
}

.rd__image i {
  position: absolute;
  inset: 0;
}

.rd__image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: scale-down;
}

.rd__caption {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px 12px;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.05em;
  color: var(--text-2);
}

.rd__caption b {
  padding: 0 6px;
  font-weight: 600;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.rd__nometa {
  font-family: var(--font-sans);
  letter-spacing: 0;
  color: var(--warn);
}

.rd__info {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* ---------- 動作 ---------- */
.rd__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  padding: 14px 22px 4px 26px;
}

.rd__fav.is-on {
  border-color: #d9a400;
  color: #d9a400;
}

.rd__more {
  position: relative;
}

.rd__more .btn {
  padding: 0 11px;
}

.rd__menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 5;
  min-width: 210px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  animation: fmenu-in 0.22s var(--ease-out);
}

.rd__menu button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.rd__menu button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.rd__menu button:disabled {
  opacity: 0.4;
  cursor: default;
}

/* ---------- 另存工作流 ---------- */
.rd__save {
  --tone: var(--accent);
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 10px 22px 0;
  padding: 12px 14px;
  border: 1px solid var(--tone);
  background: color-mix(in srgb, var(--tone) 7%, transparent);
  animation: fmenu-in 0.22s var(--ease-out);
}

/* 完全相同：用警示色，預設動作是不要存 */
.rd__save.is-exact {
  --tone: var(--warn);
}

.rd__dupe h3 {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--tone);
}

.rd__dupe p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-2);
}

.rd__dupe ul {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.rd__dupe li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 5px 10px;
  border-left: 2px solid var(--line-strong);
  font-size: 13px;
  background: var(--card);
}

.rd__dupe li.is-exact {
  border-left-color: var(--tone);
}

.rd__dupe li b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rd__dupe li em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-weight: 600;
  color: var(--text-2);
}

.rd__dupe li span {
  margin-left: auto;
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.rd__dupe li.is-exact span {
  font-weight: 700;
  color: var(--tone);
}

.rd__saveform {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
}

.rd__save-loras {
  flex: 1 1 100%;
  margin: 6px 0 4px;
}

.rd__clash {
  flex: 1 1 100%;
  font-size: 12.5px;
  color: var(--bad);
}

.rd__save input[aria-invalid='true'] {
  border-color: var(--bad);
}

.rd__save label {
  flex: 1 1 160px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  color: var(--text-2);
}

.rd__save label.rd__save-ver {
  flex: 0 0 76px;
}

.rd__save input,
.rd__wftext input {
  width: 100%;
  height: 32px;
  padding: 0 9px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  transition: border-color 0.15s;
}

.rd__save input:focus,
.rd__wftext input:focus {
  border-color: var(--accent);
}

.rd__save .btn {
  height: 32px;
  margin: 0 2px;
}

.rd__pane {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 22px 28px;
}

/* ---------- 配方 ---------- */
.rd__wf {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  align-items: center;
  gap: 4px 14px;
  padding: 12px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.rd__wfgraph {
  height: 60px;
  padding: 6px;
  background: var(--bg);
}

.rd__wftext {
  min-width: 0;
}

.rd__wfname {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 15px;
  line-height: 1.35;
}

.rd__wfname b {
  min-width: 0;
  overflow: hidden;
  font-weight: 900;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rd__wfname b.is-auto {
  font-weight: 700;
  color: var(--text-2);
}

.rd__wfname button {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  color: var(--text-3);
  transition: color 0.15s;
}

.rd__wfname button:hover {
  color: var(--accent);
}

.rd__wftags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.rd__wftags span {
  padding: 0 8px;
  font-size: 12px;
  line-height: 20px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.rd__wfmeta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  margin-top: 5px;
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.rd__wfmeta i {
  font-family: var(--font-sans);
  font-style: normal;
  letter-spacing: 0;
  color: var(--ok);
}

.rd__link {
  grid-column: 1 / -1;
  justify-self: start;
  margin-top: 6px;
  font-size: 12.5px;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  transition: border-color 0.15s;
}

.rd__link:hover {
  border-color: var(--accent);
}

.rd__link--block {
  align-self: flex-start;
  margin-top: 0;
}

.rd__facts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 1px;
  margin: 0;
  border: 1px solid var(--line);
  background: var(--line);
}

.rd__facts > div {
  padding: 8px 12px 9px;
  background: var(--card);
}

.rd__facts > div.is-wide {
  grid-column: 1 / -1;
}

.rd__facts dt {
  font-size: 11.5px;
  color: var(--text-3);
}

.rd__facts dd {
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rd__download-tools,.rd__download-tools label,.rd__lora-file { display:flex; align-items:center; gap:8px; min-width:0 }
.rd__download-tools { justify-content:space-between; flex-wrap:wrap; margin-block:9px }
.rd__download-state { font-size:12px; overflow-wrap:anywhere; margin-block:7px }
.rd__lora-file { flex-wrap:wrap }
.rd__lora-file .ref-resource { flex:1; min-width:0 }
.rd__lora-file small { flex-basis:100%; color:var(--bad); overflow-wrap:anywhere }
.rd__models { display: grid; gap: 5px }

.rd__facts dd button {
  max-width: 100%;
  overflow: hidden;
  font-weight: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-bottom: 1px dashed var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.rd__facts dd button:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.rd__loras header,
.rd__prompt header {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 7px;
}

.rd__loras h3,
.rd__prompt h3 {
  font-size: 13px;
  font-weight: 700;
}

.rd__loras header span {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-3);
}

.rd__lora {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px auto;
  align-items: center;
  gap: 12px;
  padding: 7px 0;
  border-top: 1px solid var(--line);
  font-size: 13px;
}


/* 兩條強度：上面是模型，下面是 CLIP */
.rd__bars {
  display: flex;
  flex-direction: column;
  gap: 3px;
  transform: skewX(-10deg);
}

.rd__bars i {
  height: 4px;
  background: linear-gradient(to right, var(--accent) calc(var(--v) * 100%), var(--line) 0);
}

.rd__bars i + i {
  opacity: 0.55;
}

.rd__lora em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

/* ---------- 提示詞 ---------- */
.rd__switch {
  display: flex;
  margin-left: auto;
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
}

.rd__switch button {
  padding: 0 9px;
  font-size: 11.5px;
  line-height: 20px;
  color: var(--text-2);
}

.rd__switch button.is-on {
  color: var(--on-accent);
  background: var(--accent);
}

.rd__copy {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.rd__switch + .rd__copy {
  margin-left: 4px;
}

.rd__copy:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.rd__text {
  padding: 10px 12px;
  border-left: 2px solid var(--line-strong);
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-2);
  background: var(--card-hover);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;
}

.rd__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.rd__tags .chip {
  display: block;
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: start;
}

/* ---------- 流程 ---------- */
.rd__pane--flow {
  flex: 1;
  padding: 0;
}

.rd__flow {
  position: relative;
  flex: 1;
  min-height: 460px;
}

/* ---------- 原始紀錄 ---------- */
.rd__raw {
  max-height: 520px;
  margin: 0;
  padding: 12px 14px;
  overflow: auto;
  border: 1px solid var(--line);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
  background: var(--card-hover);
  user-select: text;
}

/* ---------- 沒有生成資料 ---------- */
.rd__bare {
  margin: 18px 22px;
  padding: 16px 18px;
  border: 1px dashed var(--line-strong);
}

.rd__bare h3 {
  font-size: 15px;
  font-weight: 700;
  color: var(--warn);
}

.rd__bare p {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-2);
}

/* ---------- 面板夠寬：左邊放圖、右邊放資料，各自捲動 ---------- */
@container rd (min-width: 880px) {
  .rd__body {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(440px, 1.3fr);
    overflow: hidden;
  }

  .rd__media {
    justify-content: center;
    min-height: 0;
    padding: 24px;
    border-right: 1px solid var(--line);
    --mh: calc(100vh - var(--bar-h) - 190px);
  }

  .rd__info {
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .rd__flow {
    min-height: 320px;
  }
}
</style>
