<script setup lang="ts">
import {live} from '../../data/workstation'
import {desk,fail,imageUrl} from '../../data/production'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { popoverLeft } from '../../composables/popover'
import { viewMorph } from '../../composables/motion'
import type { NodeKind } from '../../data/jobGraph'
import { apiJsonOf, useWorkflowsStore, type WfGroup, type WfShot, type WfVersion } from '../../data/workflowsStore'
import { messages } from '../../i18n'
import { text, type WfParamSection, type WfTab } from '../../i18n/sections/workflows'
import NodeGraph from '../jobs/NodeGraph.vue'
import { tileArt } from '../refs/art'
import WflConfirm from './WflConfirm.vue'
import WflCover from './WflCover.vue'
import WflLoraChoice from './WflLoraChoice.vue'
import { defaultDrops } from '../../data/workflowLoras'
import { refreshCatalog } from '../../data/catalog'

const props = defineProps<{
  group: WfGroup
  /** 進出這一頁時，主視覺與名稱要參與放大轉場 */
  morph: boolean
}>()

const emit = defineEmits<{
  notify: [text: string]
  /** 用這個版本生成；label 是「名稱 版本」 */
  generate: [label: string]
  /** 到參考資源看這個結構的作品 */
  refs: [fingerprint: string]
  /** 整個工作流被刪掉了，這一頁要關掉 */
  gone: []
}>()

const m = messages
const t = text
const { graphOf, outputsOf, refShotsOf, shotsOfGroup, coverOf, diffOf, nameTaken, renameGroup, setDefault, removeVersion, removeGroup } = useWorkflowsStore()

/* ---------- 檢視中的版本：一進來是預設版本 ---------- */
const viewId = ref(props.group.head.entry.id)
const current = computed(() => props.group.versions.find((v) => v.entry.id === viewId.value) ?? props.group.head)
const params = computed(() => current.value.extra.params)
const label = computed(() => `${props.group.name} ${current.value.entry.version}`)

function view(version: WfVersion) {
  viewId.value = version.entry.id
  expanded.value = false
  noteEditing.value = false
  stripping.value = false
}

const cover = computed(() => coverOf(props.group, current.value))
const graph = computed(() => graphOf(current.value))
const groupTotal = computed(() => shotsOfGroup(props.group).length)

/* ---------- 分頁 ---------- */
const TABS: WfTab[] = ['works', 'flow', 'versions', 'params']
const tab = ref<WfTab>('works')
const scroller = ref<HTMLElement>()

/** 流程分頁要把空間讓給畫布：頁首收成一列 */
const compact = computed(() => tab.value === 'flow')
/** 頁首收合／展開的當下，主視覺也做一次縮放轉場 */
const squeeze = ref(false)

function setTab(next: WfTab) {
  if (next === tab.value) return
  const apply = () => {
    // 收合後這一層不再捲動，先回到頂端
    if (next === 'flow' && scroller.value) scroller.value.scrollTop = 0
    tab.value = next
  }
  const flips = (next === 'flow') !== (tab.value === 'flow')
  if (!flips) return apply()
  viewMorph(apply, { begin: () => (squeeze.value = true), end: () => (squeeze.value = false) })
}

const tabCounts = computed<Partial<Record<WfTab, number>>>(() => ({ works: groupTotal.value, versions: props.group.versions.length }))

/* ---------- 作品 ---------- */
/** 只看檢視中的版本，或整個工作流所有版本 */
const scopeAll = ref(false)
const LIMIT = 36
const expanded = ref(false)

const versionsDesc = computed(() => [...props.group.versions].reverse())
const scoped = computed(() => (scopeAll.value ? versionsDesc.value : [current.value]))
const outputs = computed(() => scoped.value.flatMap(outputsOf))
const shownOutputs = computed(() => (expanded.value ? outputs.value : outputs.value.slice(0, LIMIT)))

/** 參考資源的作品只對得上結構，所以依結構指紋分段，各自可以跳去參考資源 */
const refSections = computed(() =>
  [...new Set(scoped.value.map((v) => v.entry.fingerprint))].map((fingerprint) => ({ fingerprint, shots: refShotsOf(fingerprint) })).filter((section) => section.shots.length),
)

const versionLabel = (id: string) => props.group.versions.find((v) => v.entry.id === id)?.entry.version ?? ''
// 太細長的圖限制一下比例，圖片牆才不會被單張撐開
const ratio = (shot: WfShot) => Math.min(2.2, Math.max(0.55, shot.width / shot.height))

/* ---------- 版本與差異 ---------- */
const timeline = computed(() =>
  props.group.versions
    .map((version, i, list) => ({ version, previous: i ? list[i - 1] : null, diff: i ? diffOf(list[i - 1], version) : null }))
    .reverse(),
)

function makeDefault(version: WfVersion) {
  setDefault(props.group, version)
  emit('notify', t.value.feedback.defaultSet(version.entry.version))
}

/* ---------- 參數：由節點圖整理出主要輸入 ---------- */
const SECTION_OF: Record<NodeKind, WfParamSection | null> = {
  loader: 'models',
  sampling: 'sampling',
  latent: 'latent',
  conditioning: 'control',
  image: 'images',
  train: null,
}
const SECTIONS: WfParamSection[] = ['models', 'sampling', 'latent', 'control', 'images']
/** LoRA 與提示詞另外列，不放在一般的節點清單裡 */
const LISTED_ELSEWHERE = new Set(['lora', 'pos', 'neg'])

const paramSections = computed(() => {
  const buckets = new Map(SECTIONS.map((key) => [key, [] as { id: string; title: string; rows: [string, string][] }[]]))
  for (const node of graph.value.nodes) {
    const key = SECTION_OF[node.kind]
    if (!key || LISTED_ELSEWHERE.has(node.id)) continue
    // seed 每次生成都會換，不算工作流的設定
    const rows = node.widgets.filter(([name]) => name !== 'seed')
    if (rows.length) buckets.get(key)!.push({ id: node.id, title: node.title, rows })
  }
  return SECTIONS.map((key) => ({ key, blocks: buckets.get(key)! })).filter((section) => section.blocks.length)
})

const outputScale = computed(() => {
  const techniques = current.value.structure.techniques
  return (techniques.includes('hires') ? 1.5 : 1) * (techniques.includes('upscale') ? 2 : 1)
})

const summary = computed<[string, string][]>(() => {
  const p = params.value
  const out = `${Math.round(p.width * outputScale.value)} × ${Math.round(p.height * outputScale.value)}`
  return [
    [t.value.facts.base, p.model],
    ['Sampler', `${p.sampler} / ${p.scheduler}`],
    ['Steps', String(p.steps)],
    ['CFG', String(p.cfg)],
    ['Denoise', p.denoise.toFixed(2)],
    [t.value.params.latent, `${p.width} × ${p.height}`],
    [t.value.params.output, out],
  ]
})

/* ---------- 移除 LoRA：已存的版本不就地修改，拿掉選取的 LoRA 後另存新版本 ---------- */
const stripping = ref(false)
const stripDrops = ref<string[]>([])
const stripVersion = ref('')
const stripBusy = ref(false)
const stripClash = computed(() => props.group.versions.some((v) => v.entry.version.toLowerCase() === stripVersion.value.trim().toLowerCase()))

function startStrip() {
  const used = props.group.versions.map((v) => Number(/\d+/.exec(v.entry.version)?.[0] ?? 0))
  stripVersion.value = `v${Math.max(0, ...used) + 1}`
  stripDrops.value = defaultDrops(params.value.loras)
  stripping.value = true
}

async function saveStrip() {
  const version = stripVersion.value.trim()
  if (stripBusy.value || !version || stripClash.value) return
  if (!stripDrops.value.length) return emit('notify', t.value.loraChoice.none)
  stripBusy.value = true
  try {
    if (live) {
      const id = await desk('workflowStripLoras', { id: current.value.entry.id, version, dropLoras: stripDrops.value })
      await refreshCatalog()
      if (typeof id === 'string') viewId.value = id
    }
    stripping.value = false
    emit('notify', t.value.loraChoice.done(`${props.group.name} ${version}`))
  } catch (error) {
    fail(error)
  } finally {
    stripBusy.value = false
  }
}

/* ---------- 重新命名 ---------- */
const renaming = ref(false)
const draftName = ref('')
const renameField = ref<HTMLInputElement>()
const nameClash = computed(() => renaming.value && nameTaken(draftName.value, props.group.id))

async function startRename() {
  moreOpen.value = false
  draftName.value = props.group.name
  renaming.value = true
  await nextTick()
  renameField.value?.select()
}

function commitRename() {
  const name = draftName.value.trim()
  // 撞名：留在編輯狀態，訊息顯示在欄位下方
  if (!name || nameClash.value) return
  if (name !== props.group.name) {
    renameGroup(props.group, name)
    emit('notify', t.value.rename.done)
  }
  renaming.value = false
}

/* ---------- 備註 ---------- */
const noteEditing = ref(false)
const draftNote = ref('')
const noteField = ref<HTMLTextAreaElement>()

async function startNote() {
  draftNote.value = current.value.extra.note
  noteEditing.value = true
  await nextTick()
  noteField.value?.focus()
}

async function saveNote() {
  if(live)await desk("workflowEdit",{id:current.value.entry.id,action:"note",note:draftNote.value.trim()})
  current.value.extra.note = draftNote.value.trim()
  noteEditing.value = false
  emit('notify', t.value.note.saved)
}

/* ---------- 匯出、複製 ---------- */
function exportJson(version: WfVersion = current.value) {
  const stem = `${props.group.name}_${version.entry.version}`.replace(/\s+/g, '_')
  if (live) {
    const a = document.createElement('a')
    const json = version.extra.exportJson
    a.href = json ? URL.createObjectURL(new Blob([json], { type: 'application/json' })) : imageUrl(version.entry.id)
    a.download = stem + '.json'
    a.click()
    if (json) URL.revokeObjectURL(a.href)
  }
  emit('notify', t.value.feedback.exported(`${stem}${version.extra.format === 'api' ? '_api' : ''}.json`))
}

async function copyApi() {
  if (live) {
    if (current.value.extra.format !== 'api') throw Error("此版本僅附畫布 JSON，可使用匯出 JSON")
    let json = current.value.extra.exportJson
    if (!json) {
      const res = await fetch(imageUrl(current.value.entry.id))
      if (!res.ok) throw Error(await res.text())
      json = await res.text()
    }
    await navigator.clipboard.writeText(json)
    return
  }
  try {
    await navigator.clipboard.writeText(apiJsonOf(graph.value))
  } catch {
    /* 原型：剪貼簿不可用時仍顯示回饋 */
  }
  emit('notify', t.value.feedback.copied)
}

/* ---------- 更多 ---------- */
const moreOpen = ref(false)
const moreRoot = ref<HTMLElement>()
const moreMenu = ref<HTMLElement>()
const moreShift = ref(0)

// 選單開在按鈕下方；哪一邊放不下就往另一邊移，不會被畫面邊緣裁掉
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

/* ---------- 刪除 ---------- */
const pending = shallowRef<{ kind: 'version' | 'group'; version: WfVersion } | null>(null)

function askDelete(kind: 'version' | 'group', version: WfVersion = current.value) {
  moreOpen.value = false
  pending.value = { kind, version }
}

const confirming = computed(() => {
  const ask = pending.value
  if (!ask) return null
  // 只剩一個版本時，刪掉它等於刪掉整個工作流
  const whole = ask.kind === 'group' || props.group.versions.length === 1
  const targets = whole ? props.group.versions : [ask.version]
  return {
    whole,
    title:
      ask.kind === 'group'
        ? t.value.confirm.group(props.group.name, props.group.versions.length)
        : t.value.confirm.version(`${props.group.name} ${ask.version.entry.version}`),
    versions: targets.map((v) => v.entry.version),
    shots: targets.flatMap(outputsOf),
    last: ask.kind === 'version' && whole,
  }
})

async function confirmDelete() {
  const ask = pending.value
  const info = confirming.value
  if (!ask || !info) return
  pending.value = null
  const group = props.group
  const name = info.whole ? group.name : `${group.name} ${ask.version.entry.version}`
  try {
    if (info.whole) {
      await removeGroup(group, () => {
        emit('notify', t.value.confirm.deleted(name))
        emit('gone')
      })
    } else {
      await removeVersion(ask.version)
      emit('notify', t.value.confirm.deleted(name))
    }
  } catch (error) { fail(error) }
}

// 檢視中的版本被刪掉了：回到預設版本
watch(
  () => props.group.versions.length,
  () => {
    if (!props.group.versions.some((v) => v.entry.id === viewId.value)) viewId.value = props.group.head.entry.id
  },
)

/** 由內而外收起一層；有東西被收起就回傳 true（外層按 Esc 時先呼叫） */
function dismiss() {
  if (moreOpen.value) moreOpen.value = false
  else if (renaming.value) renaming.value = false
  else if (noteEditing.value) noteEditing.value = false
  else if (stripping.value) stripping.value = false
  else return false
  return true
}

defineExpose({ dismiss })

function day(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
  <div class="wfd" :class="{ 'is-flow': compact }" data-popover-bounds>
    <div ref="scroller" class="wfd__scroll">
      <!-- 頁首：成品圖當主視覺，旁邊是這個版本的資料與動作 -->
      <header class="wfd__hero" :class="{ 'is-compact': compact }">
        <div class="wfd__media" :style="morph || squeeze ? 'view-transition-name: wfl-cover' : undefined">
          <div class="wfd__mediaclip"><WflCover :shots="cover" full-resolution /></div>
          <p v-if="groupTotal" class="wfd__mediacount">{{ t.shots(groupTotal) }}</p>
        </div>

        <div class="wfd__info">
          <p class="wfd__badges wfd__rise" style="--s: 0">
            <b>{{ current.extra.format === 'api' ? 'API' : 'CANVAS' }}</b>
            <span>{{ t.origins[current.extra.origin] }}</span>
            <span class="is-line">#{{ current.entry.fingerprint }}</span>
          </p>

          <div class="wfd__name">
            <!-- 就地改名：同名的工作流會被擋下 -->
            <form v-if="renaming" class="wfd__rename" @submit.prevent="commitRename">
              <input ref="renameField" v-model="draftName" type="text" maxlength="60" required :aria-label="t.actions.rename" :aria-invalid="nameClash" />
              <button class="btn btn--solid" type="submit" :disabled="nameClash || !draftName.trim()"><span>{{ t.note.save }}</span></button>
              <button class="btn" type="button" @click="renaming = false"><span>{{ t.note.cancel }}</span></button>
              <p v-if="nameClash" role="alert">{{ t.rename.clash(draftName.trim()) }}</p>
            </form>
            <template v-else>
              <h2 :style="morph ? 'view-transition-name: wfl-name' : undefined">{{ group.name }}</h2>
              <button class="wfd__pencil" type="button" :aria-label="t.actions.rename" :title="t.actions.rename" @click="startRename">
                <svg viewBox="0 0 12 12" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3">
                  <path d="M2 10l.6-2.4L8.4 1.8l1.8 1.8-5.8 5.8zM7.3 2.9l1.8 1.8" />
                </svg>
              </button>
            </template>
          </div>

          <!-- 切換要檢視的版本；帶圓點的是預設版本 -->
          <div class="wfd__vers wfd__rise" style="--s: 1" role="group" :aria-label="t.tabs.versions">
            <button
              v-for="v in group.versions"
              :key="v.entry.id"
              class="tchip"
              type="button"
              :class="{ 'is-on': v === current }"
              :aria-pressed="v === current"
              :title="v === group.head ? t.isDefault : undefined"
              @click="view(v)"
            >
              <span><i v-if="v === group.head" />{{ v.entry.version }}</span>
            </button>
          </div>

          <p class="wfd__tech wfd__rise" style="--s: 2">
            <span v-for="tech in current.structure.techniques" :key="tech">{{ m.refs.techniques[tech] }}</span>
          </p>

          <dl class="wfd__facts wfd__rise" style="--s: 3">
            <div class="is-wide">
              <dt>{{ t.facts.base }}</dt>
              <dd :title="params.model">{{ params.model }}</dd>
            </div>
            <div>
              <dt>{{ t.facts.nodes }}</dt>
              <dd>{{ current.nodeCount }}</dd>
            </div>
            <div>
              <dt>{{ t.facts.format }}</dt>
              <dd>{{ t.formats[current.extra.format] }}</dd>
            </div>
            <div>
              <dt>{{ t.facts.origin }}</dt>
              <dd>{{ t.origins[current.extra.origin] }}</dd>
            </div>
            <div>
              <dt>{{ t.facts.created }}</dt>
              <dd>{{ day(current.extra.createdAt) }}</dd>
            </div>
            <div>
              <dt>{{ t.facts.uses }}</dt>
              <dd>{{ current.extra.uses }}</dd>
            </div>
            <div v-if="current.extra.file" class="is-wide">
              <dt>{{ t.facts.file }}</dt>
              <dd class="is-mono" :title="current.extra.file">{{ current.extra.file }}</dd>
            </div>
          </dl>

          <!-- 備註：點一下就地編輯 -->
          <div class="wfd__note wfd__rise" style="--s: 4">
            <form v-if="noteEditing" @submit.prevent="saveNote">
              <textarea ref="noteField" v-model="draftNote" rows="2" maxlength="300" :placeholder="t.note.placeholder" :aria-label="t.note.label" @keydown.ctrl.enter.prevent="saveNote" />
              <div>
                <button class="btn btn--solid" type="submit"><span>{{ t.note.save }}</span></button>
                <button class="btn" type="button" @click="noteEditing = false"><span>{{ t.note.cancel }}</span></button>
              </div>
            </form>
            <button v-else class="wfd__notetext" type="button" :class="{ 'is-empty': !current.extra.note }" :title="t.note.edit" @click="startNote">
              <span>{{ current.extra.note || t.note.add }}</span>
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
                <path d="M2 10l.6-2.4L8.4 1.8l1.8 1.8-5.8 5.8zM7.3 2.9l1.8 1.8" />
              </svg>
            </button>
          </div>

          <div class="wfd__actions wfd__rise" style="--s: 5">
            <button class="btn btn--solid" type="button" @click="emit('generate', label)">
              <span>
                {{ t.actions.generate }}
                <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
              </span>
            </button>
            <button class="btn" type="button" @click="exportJson()"><span>{{ t.actions.export }}</span></button>
            <button class="btn" type="button" @click="copyApi"><span>{{ t.actions.copyApi }}</span></button>

            <div ref="moreRoot" class="wfd__more">
              <button class="btn" type="button" aria-haspopup="menu" :aria-expanded="moreOpen" :aria-label="t.actions.more" :title="t.actions.more" @click="toggleMore">
                <span>
                  <svg viewBox="0 0 14 14" width="14" height="14" fill="currentColor"><circle cx="2.5" cy="7" r="1.3" /><circle cx="7" cy="7" r="1.3" /><circle cx="11.5" cy="7" r="1.3" /></svg>
                </span>
              </button>
              <div v-if="moreOpen" ref="moreMenu" class="wfd__menu" role="menu" :style="{ left: `${moreShift}px` }">
                <button type="button" role="menuitem" @click="startRename">{{ t.actions.rename }}</button>
                <button class="is-danger" type="button" role="menuitem" @click="askDelete('version')">{{ t.actions.deleteVersion }}</button>
                <button v-if="group.versions.length > 1" class="is-danger" type="button" role="menuitem" @click="askDelete('group')">{{ t.actions.deleteAll }}</button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div class="rtabs wfd__tabs" role="tablist">
        <button v-for="key in TABS" :key="key" type="button" role="tab" :aria-selected="tab === key" :class="{ 'is-on': tab === key }" @click="setTab(key)">
          <span>{{ t.tabs[key] }}<em v-if="tabCounts[key]">{{ tabCounts[key] }}</em></span>
        </button>
      </div>

      <!-- 作品：這個工作流做出來的圖 -->
      <div v-if="tab === 'works'" class="wfd__pane">
        <div v-if="group.versions.length > 1" class="rseg" role="group" :aria-label="t.works.scope">
          <em>{{ t.works.scope }}</em>
          <button type="button" :class="{ 'is-on': !scopeAll }" :aria-pressed="!scopeAll" @click="scopeAll = false">
            <span>{{ t.works.version }} {{ current.entry.version }}</span>
          </button>
          <button type="button" :class="{ 'is-on': scopeAll }" :aria-pressed="scopeAll" @click="scopeAll = true">
            <span>{{ t.works.all }}</span>
          </button>
        </div>

        <section v-if="outputs.length" class="wfd__sec">
          <header>
            <h3>{{ t.works.outputs }}</h3>
            <p>{{ outputs.length }}</p>
          </header>
          <div class="wfd__wall" data-image-gallery>
            <button data-image-zoom type="button" v-for="shot in shownOutputs" :key="shot.id" :style="{ '--ar': ratio(shot) }" :title="shot.file">
              <!-- 示意圖；串接後換成 img -->
              <i :style="{ background: tileArt(shot.hue, shot.seed) }" />
              <span class="shot-version" v-if="scopeAll">{{ versionLabel(shot.owner) }}</span>
            </button>
            <button v-if="outputs.length > shownOutputs.length" class="wfd__rest" type="button" :aria-label="t.works.showAll(outputs.length)" :title="t.works.showAll(outputs.length)" @click="expanded = true">
              <span>+{{ outputs.length - shownOutputs.length }}</span>
            </button>
          </div>
        </section>

        <section v-for="section in refSections" :key="section.fingerprint" class="wfd__sec">
          <header>
            <h3>{{ t.works.refs }}</h3>
            <p>#{{ section.fingerprint }} · {{ section.shots.length }}</p>
            <button class="wfd__textbtn" type="button" @click="emit('refs', section.fingerprint)">
              {{ t.works.viewInRefs(section.shots.length) }}
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
            </button>
          </header>
          <div class="wfd__wall" data-image-gallery>
            <button v-for="shot in section.shots" :key="shot.id" type="button" :style="{ '--ar': ratio(shot) }" :aria-label="shot.file" :title="shot.file" data-image-zoom>
              <i :style="{ background: tileArt(shot.hue, shot.seed) }" />
            </button>
          </div>
        </section>

        <!-- 還沒有成品：空的版位加上直接去生成的按鈕 -->
        <div v-if="!outputs.length && !refSections.length" class="wfd__blank">
          <div><WflCover :shots="[]" /></div>
          <button class="btn btn--solid" type="button" @click="emit('generate', label)">
            <span>
              {{ t.actions.generate }}
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
            </span>
          </button>
        </div>
      </div>

      <!-- 流程：藍圖畫布，頁首收起來讓出空間 -->
      <div v-else-if="tab === 'flow'" class="wfd__flow">
        <NodeGraph static :nodes="graph.nodes" :links="graph.links" :hue="cover[0]?.hue ?? 210" />
      </div>

      <!-- 版本：每一版和前一版差在哪裡 -->
      <div v-else-if="tab === 'versions'" class="wfd__pane">
        <ol class="wfd__versions">
          <li v-for="{ version: v, previous, diff } in timeline" :key="v.entry.id" :class="{ 'is-current': v === current }">
            <div class="wfd__vhead">
              <button class="wfd__vname" type="button" :aria-pressed="v === current" :title="t.history.view" @click="view(v)">{{ v.entry.version }}</button>
              <span v-if="v === group.head" class="is-default">{{ t.isDefault }}</span>
              <span v-if="v === current">{{ t.history.viewing }}</span>
            </div>

            <p class="wfd__vmeta">
              <span>{{ day(v.extra.createdAt) }}</span>
              <span>#{{ v.entry.fingerprint }}</span>
              <span>{{ m.refs.nodes(v.nodeCount) }}</span>
              <span>{{ v.extra.format === 'api' ? 'API' : 'CANVAS' }}</span>
              <span class="is-text">{{ t.origins[v.extra.origin] }}</span>
              <span class="is-text">{{ t.uses(v.extra.uses) }}</span>
            </p>

            <p v-if="v.extra.note" class="wfd__vnote">{{ v.extra.note }}</p>

            <!-- 和前一版的差異 -->
            <div class="wfd__diff">
              <p class="wfd__diffhead">
                <template v-if="diff && previous">
                  <em>{{ t.history.compare(previous.entry.version) }}</em>
                  <b :class="{ 'is-changed': !diff.sameStructure }">{{ diff.sameStructure ? t.history.sameStructure : t.history.structureChanged }}</b>
                  <span v-if="diff.added.length" class="is-add">{{ t.history.added(diff.added.length) }}</span>
                  <span v-if="diff.removed.length" class="is-del">{{ t.history.removed(diff.removed.length) }}</span>
                  <span v-if="diff.changes.length">{{ t.history.changed(diff.changes.length) }}</span>
                  <span v-if="!diff.added.length && !diff.removed.length && !diff.changes.length">{{ t.history.identical }}</span>
                </template>
                <em v-else>{{ t.history.initial }}</em>
              </p>

              <template v-if="diff">
                <ul v-if="diff.added.length || diff.removed.length" class="wfd__nodes">
                  <li v-for="title in diff.added" :key="`+${title}`" class="is-add"><i>+</i>{{ title }}</li>
                  <li v-for="title in diff.removed" :key="`-${title}`" class="is-del"><i>−</i>{{ title }}</li>
                </ul>

                <dl v-if="diff.changes.length" class="wfd__changes">
                  <div v-for="change in diff.changes" :key="change.node + change.key">
                    <dt><span>{{ change.node }}</span>{{ change.key }}</dt>
                    <dd>
                      <s v-if="change.from !== null">{{ change.from }}</s>
                      <svg v-if="change.from !== null && change.to !== null" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
                      <b v-if="change.to !== null">{{ change.to }}</b>
                    </dd>
                  </div>
                </dl>
              </template>
            </div>

            <div class="wfd__vbtns">
              <button v-if="v !== current" class="btn" type="button" @click="view(v)"><span>{{ t.history.view }}</span></button>
              <button v-if="v !== group.head" class="btn" type="button" @click="makeDefault(v)"><span>{{ t.history.setDefault }}</span></button>
              <button class="btn" type="button" @click="exportJson(v)"><span>{{ t.actions.export }}</span></button>
              <button class="btn btn--danger" type="button" @click="askDelete('version', v)"><span>{{ t.history.delete }}</span></button>
            </div>
          </li>
        </ol>
      </div>

      <!-- 參數：這個版本寫死的主要輸入 -->
      <div v-else class="wfd__pane">
        <dl class="wfd__tiles">
          <div v-for="([name, value], i) in summary" :key="name" :class="{ 'is-wide': i === 0 }">
            <dt>{{ name }}</dt>
            <dd :title="value">{{ value }}</dd>
          </div>
        </dl>

        <section v-if="current.structure.lora" class="wfd__sec">
          <header>
            <h3>{{ t.params.loras }}</h3>
            <p>{{ t.params.strength }}</p>
            <button v-if="params.loras.length && !stripping" class="wfd__textbtn" type="button" @click="startStrip">{{ t.loraChoice.strip }}</button>
          </header>
          <!-- 勾選要保留的 LoRA，另存成新版本 -->
          <form v-if="stripping" class="wfd__strip" @submit.prevent="saveStrip">
            <WflLoraChoice v-model="stripDrops" :loras="params.loras" :hint="t.loraChoice.stripHint" />
            <div class="wfd__strip-row">
              <label>
                <span>{{ t.loraChoice.version }}</span>
                <input v-model="stripVersion" type="text" maxlength="12" required :aria-invalid="stripClash" />
              </label>
              <button class="btn btn--solid" type="submit" :disabled="stripBusy || stripClash || !stripDrops.length"><span>{{ t.loraChoice.save }}</span></button>
              <button class="btn" type="button" @click="stripping = false"><span>{{ t.loraChoice.cancel }}</span></button>
              <small v-if="stripClash" role="alert">{{ t.loraChoice.clash }}</small>
            </div>
          </form>
          <div v-else class="wfd__loras">
            <div v-for="lora in params.loras" :key="lora.name" class="wfd__lora">
              <b>{{ lora.name }}</b>
              <span class="wfd__bars">
                <i :style="{ '--v': (lora.weight ?? 0) / 1.2 }" />
                <i :style="{ '--v': (lora.clip ?? 0) / 1.2 }" />
              </span>
              <em>{{ lora.weight?.toFixed(2) ?? '—' }} / {{ lora.clip?.toFixed(2) ?? '—' }}</em>
            </div>
            <div v-if="!params.loras.length" class="wfd__lora is-empty"><b>{{ t.params.emptySlot }}</b></div>
          </div>
        </section>

        <section v-for="section in paramSections" :key="section.key" class="wfd__sec">
          <header>
            <h3>{{ t.params.sections[section.key] }}</h3>
          </header>
          <div class="wfd__blocks">
            <article v-for="block in section.blocks" :key="block.id" class="wfd__block" :class="`kind-${section.key}`">
              <h4>{{ block.title }}</h4>
              <dl>
                <div v-for="[name, value] in block.rows" :key="name">
                  <dt>{{ name }}</dt>
                  <dd :title="value">{{ value }}</dd>
                </div>
              </dl>
            </article>
          </div>
        </section>

        <section class="wfd__sec">
          <header>
            <h3>{{ t.params.prompts }}</h3>
          </header>
          <div class="wfd__prompts">
            <div>
              <h4>{{ t.params.positive }}</h4>
              <p>{{ params.positive }}</p>
            </div>
            <div>
              <h4>{{ t.params.negative }}</h4>
              <p>{{ params.negative }}</p>
            </div>
          </div>
        </section>
      </div>
    </div>

    <WflConfirm
      v-if="confirming"
      :title="confirming.title"
      :versions="confirming.versions"
      :shots="confirming.shots"
      :last="confirming.last"
      @cancel="pending = null"
      @confirm="confirmDelete"
    />
  </div>
</template>

<style>
.wfd {
  position: relative;
  height: 100%;
  min-height: 0;
}

.wfd__scroll {
  height: 100%;
  overflow-y: auto;
}

/* 流程分頁：整頁不捲動，畫布吃掉頁首以下的全部空間 */
.wfd.is-flow .wfd__scroll {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ---------- 頁首 ---------- */
.wfd__hero {
  flex: none;
  display: grid;
  grid-template-columns: minmax(300px, 42%) minmax(0, 1fr);
  gap: 0 30px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
}

/* 主視覺貼齊左上角，右緣斜切 */
.wfd__media {
  position: relative;
  min-height: 330px;
  container-type: size;
}

.wfd__mediaclip {
  position: absolute;
  inset: 0;
  background: var(--bg);
  /* 斜 10 度：下緣往左收「高度 × tan(10°)」 */
  clip-path: polygon(0 0, 100% 0, calc(100% - 17.63cqh) 100%, 0 100%);
}

.wfd__mediacount {
  position: absolute;
  left: 14px;
  bottom: 12px;
  padding: 0 9px;
  font-size: 12px;
  line-height: 22px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
  transform: skewX(-10deg);
  pointer-events: none;
}

.wfd__info {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 24px var(--gutter) 24px 0;
}

/* 其餘資訊錯開浮現，主視覺放大到位時剛好跟上 */
.wfd__rise {
  animation: wfd-rise 0.5s var(--ease-out) both;
  animation-delay: calc(140ms + var(--s) * 55ms);
}

@keyframes wfd-rise {
  from {
    opacity: 0;
    translate: 22px 0;
  }
}

.wfd__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 3px;
}

.wfd__badges > * {
  padding: 0 9px;
  font-size: 12px;
  font-weight: 400;
  line-height: 21px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 10%, transparent);
  transform: skewX(-10deg);
}

.wfd__badges b {
  font-family: var(--font-display);
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--on-accent);
  background: var(--accent);
}

.wfd__badges .is-line {
  font-family: var(--font-display);
  background: none;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}

.wfd__name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: -2px;
}

.wfd__name h2 {
  min-width: 0;
  width: fit-content;
  /* 和卡片標題同一套字，放大轉場時兩邊的比例才一致 */
  font-family: var(--font-display);
  font-size: clamp(26px, 2.6vw, 36px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.wfd__pencil {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--text-3);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.wfd__pencil:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.wfd__rename {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.wfd__rename input {
  flex: 1 1 220px;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--accent);
  outline: none;
  background: var(--card-hover);
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.wfd__rename input[aria-invalid='true'] {
  border-color: var(--bad);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 20%, transparent);
}

.wfd__rename p {
  flex: 1 1 100%;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--bad);
}

.wfd__vers {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.wfd__vers .tchip {
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
}

/* 預設版本的圓點 */
.wfd__vers .tchip:not(.is-on) i {
  background: var(--accent);
}

.wfd__tech {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 3px;
}

.wfd__tech span {
  padding: 0 10px;
  font-size: 12.5px;
  line-height: 23px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 9%, transparent);
  transform: skewX(-10deg);
}

.wfd__facts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 1px;
  max-width: 720px;
  margin: 0;
  padding: 1px;
}

/* 每格自己畫框線，最後一列沒排滿時不會露出一塊底色 */
.wfd__facts > div {
  min-width: 0;
  padding: 7px 12px 8px;
  background: var(--card);
  box-shadow: 0 0 0 1px var(--line);
}

.wfd__facts > div.is-wide {
  grid-column: span 2;
}

.wfd__facts dt,
.wfd__tiles dt {
  font-size: 11.5px;
  color: var(--text-3);
}

.wfd__facts dd {
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfd__facts dd.is-mono {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1.75;
  color: var(--text-2);
}

/* 備註 */
.wfd__note {
  max-width: 720px;
}

.wfd__notetext {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 8px 12px;
  border-left: 2px solid var(--accent);
  font-size: 13px;
  line-height: 1.7;
  text-align: left;
  color: var(--text-2);
  background: var(--card-hover);
  transition: color 0.15s;
}

.wfd__notetext span {
  flex: 1;
  min-width: 0;
}

.wfd__notetext svg {
  flex: none;
  color: var(--text-3);
  opacity: 0;
  transition: opacity 0.15s;
}

.wfd__notetext:hover,
.wfd__notetext:focus-visible {
  color: var(--text);
}

.wfd__notetext:hover svg,
.wfd__notetext:focus-visible svg,
.wfd__notetext.is-empty svg {
  opacity: 1;
}

.wfd__notetext.is-empty {
  border-left-color: var(--line-strong);
  border-left-style: dashed;
  color: var(--text-3);
  background: none;
}

.wfd__note form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wfd__note textarea {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--accent);
  outline: none;
  resize: vertical;
  background: var(--card-hover);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  line-height: 1.7;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.wfd__note form > div {
  display: flex;
  gap: 8px;
  padding-left: 4px;
}

.wfd__actions {
  /* 浮現的動畫會讓這一列自成一層；墊高之後「更多」選單才不會被下面黏住的分頁列蓋住 */
  position: relative;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 4px;
  padding-left: 4px;
}

.wfd__actions > .btn--solid {
  height: 38px;
  padding: 0 20px;
  font-size: 14px;
}

.wfd__actions > .btn:not(.btn--solid),
.wfd__more .btn {
  height: 38px;
}

.wfd__more {
  position: relative;
}

.wfd__more .btn {
  padding: 0 11px;
}

.wfd__menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 5;
  min-width: 190px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  animation: fmenu-in 0.22s var(--ease-out);
}

.wfd__menu button {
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

.wfd__menu button:hover {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.wfd__menu button.is-danger:hover {
  background: color-mix(in srgb, var(--bad) 14%, transparent);
  color: var(--bad);
}

/* ---------- 頁首收成一列（流程分頁） ---------- */
.wfd__hero.is-compact {
  grid-template-columns: 168px minmax(0, 1fr);
  gap: 0 20px;
  align-items: center;
}

.wfd__hero.is-compact .wfd__media {
  min-height: 0;
  height: 72px;
}

.wfd__hero.is-compact .wfd__info {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  padding: 10px var(--gutter) 10px 0;
}

.wfd__hero.is-compact :is(.wfd__badges, .wfd__tech, .wfd__facts, .wfd__note, .wfd__mediacount) {
  display: none;
}

.wfd__hero.is-compact .wfd__name {
  margin-top: 0;
}

.wfd__hero.is-compact .wfd__name h2 {
  font-size: 20px;
}

.wfd__hero.is-compact .wfd__rename input {
  height: 34px;
  font-size: 17px;
}

.wfd__hero.is-compact .wfd__actions {
  margin: 0 0 0 auto;
}

.wfd__hero.is-compact .wfd__actions .btn {
  height: 34px;
}

/* ---------- 分頁 ---------- */
.rtabs.wfd__tabs {
  position: sticky;
  top: 0;
  z-index: 2;
  margin-top: 0;
  padding: 14px var(--gutter) 0;
  background: color-mix(in srgb, var(--bg-raise) 90%, transparent);
  backdrop-filter: blur(10px);
}

.wfd.is-flow .rtabs.wfd__tabs {
  position: static;
  padding-top: 8px;
}

.wfd__tabs em {
  margin-left: 7px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}

.wfd__pane {
  display: flex;
  flex-direction: column;
  gap: 26px;
  padding: 22px var(--gutter) 56px;
  animation: wfd-pane 0.35s var(--ease-out);
}

@keyframes wfd-pane {
  from {
    opacity: 0;
    translate: 0 10px;
  }
}

.wfd__pane > .rseg {
  align-self: flex-start;
  margin-bottom: -8px;
  padding-left: 4px;
}

.wfd__sec > header {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 11px;
}

.wfd__sec > header h3 {
  font-size: 17px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.wfd__sec > header p {
  min-width: 0;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.wfd__textbtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  transition: border-color 0.15s;
}

.wfd__textbtn:hover {
  border-color: var(--accent);
}

/* ---------- 作品：等高排成一列列 ---------- */
.wfd__wall {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wfd__wall > * {
  position: relative;
  flex: none;
  width: calc(172px * var(--ar, 1));
  height: 172px;
  margin: 0;
  overflow: hidden;
  background: var(--card);
}

.wfd__wall i {
  position: absolute;
  inset: 0;
  transition: scale 0.5s var(--ease-out);
}

.wfd__wall > :hover i {
  scale: 1.05;
}

.wfd__wall > button:focus-visible {
  outline-offset: -3px;
}

.wfd__wall .shot-version {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  line-height: 19px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
}

/* 還有更多：最後一格 */
.wfd__wall > .wfd__rest {
  display: grid;
  place-items: center;
  width: 120px;
  border: 1px dashed var(--line-strong);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 700;
  color: var(--text-2);
  background: none;
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    color 0.2s;
}

.wfd__rest span {
  transform: skewX(10deg);
}

.wfd__wall > .wfd__rest:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.wfd__blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  padding: 34px 20px 10px;
}

.wfd__blank > div {
  position: relative;
  width: min(420px, 100%);
  aspect-ratio: 16 / 9;
}

/* ---------- 流程 ---------- */
.wfd__flow {
  position: relative;
  flex: 1;
  min-height: 0;
}

/* ---------- 版本 ---------- */
.wfd__versions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 1180px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wfd__versions > li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 5px 22px;
  padding: 14px 18px 16px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  background: var(--card);
}

.wfd__versions > li.is-current {
  border-left-color: var(--accent);
  background: var(--card-hover);
}

.wfd__versions > li > * {
  grid-column: 1;
}

.wfd__vhead {
  display: flex;
  align-items: center;
  gap: 8px;
}

.wfd__vname {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  transition: color 0.15s;
}

.wfd__vname:hover {
  color: var(--accent);
}

.wfd__vhead span {
  padding: 0 8px;
  border: 1px solid var(--line-strong);
  font-size: 11.5px;
  line-height: 18px;
  color: var(--text-2);
}

.wfd__vhead span.is-default {
  border-color: var(--accent);
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.wfd__vmeta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.wfd__vmeta .is-text {
  font-family: var(--font-sans);
  font-size: 12px;
}

.wfd__vnote {
  margin-top: 3px;
  font-size: 13px;
  color: var(--text);
}

.wfd__diff {
  margin-top: 8px;
  padding-top: 10px;
  border-top: 1px dashed var(--line-strong);
}

.wfd__diffhead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 12px;
  color: var(--text-2);
}

.wfd__diffhead em {
  font-style: normal;
  color: var(--text-3);
}

.wfd__diffhead b {
  padding: 0 8px;
  font-weight: 400;
  line-height: 19px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 10%, transparent);
  transform: skewX(-10deg);
}

.wfd__diffhead b.is-changed {
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.wfd__diffhead .is-add,
.wfd__nodes .is-add {
  color: var(--ok);
}

.wfd__diffhead .is-del,
.wfd__nodes .is-del {
  color: var(--bad);
}

.wfd__nodes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 9px 0 0;
  padding: 0;
  list-style: none;
}

.wfd__nodes li {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 2px 10px 2px 8px;
  border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  font-family: var(--font-display);
  font-size: 12.5px;
  font-weight: 600;
  background: color-mix(in srgb, currentColor 7%, transparent);
}

.wfd__nodes i {
  font-style: normal;
  font-weight: 700;
}

.wfd__nodes .is-del {
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, currentColor 50%, transparent);
}

.wfd__changes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 0 26px;
  margin: 8px 0 0;
}

.wfd__changes > div {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
  padding: 5px 0;
  border-bottom: 1px solid var(--line);
  font-size: 12.5px;
}

.wfd__changes dt {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}

.wfd__changes dt span {
  margin-right: 8px;
  font-family: var(--font-sans);
  color: var(--text-3);
}

.wfd__changes dd {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: 62%;
  margin: 0;
  font-family: var(--font-display);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.wfd__changes s {
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-3);
}

.wfd__changes svg {
  flex: none;
  color: var(--text-3);
}

.wfd__changes b {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  color: var(--accent);
}

.wfd__versions > li > .wfd__vbtns {
  grid-column: 2;
  grid-row: 1 / span 4;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
  max-width: 270px;
}

/* ---------- 參數 ---------- */
.wfd__tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 1px;
  margin: 0;
  border: 1px solid var(--line);
  background: var(--line);
}

.wfd__tiles > div {
  min-width: 0;
  padding: 11px 16px 12px;
  background: var(--card);
}

.wfd__tiles > div.is-wide {
  grid-column: span 2;
}

.wfd__tiles dd {
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfd__strip {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 760px;
}

.wfd__strip-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
}

.wfd__strip-row label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-2);
}

.wfd__strip-row input {
  width: 110px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-family: var(--font-display);
  color: var(--text);
}

.wfd__strip-row input[aria-invalid='true'] {
  border-color: var(--bad);
}

.wfd__strip-row small {
  flex: 1 1 100%;
  font-size: 12.5px;
  color: var(--bad);
}

.wfd__loras {
  max-width: 760px;
  border-bottom: 1px solid var(--line);
}

.wfd__lora {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 140px auto;
  align-items: center;
  gap: 16px;
  padding: 9px 4px;
  border-top: 1px solid var(--line);
  font-size: 13.5px;
}

.wfd__lora b {
  overflow: hidden;
  font-family: var(--font-display);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfd__lora.is-empty b {
  font-family: var(--font-sans);
  font-weight: 400;
  color: var(--text-3);
}

/* 兩條強度：上面是模型，下面是 CLIP */
.wfd__bars {
  display: flex;
  flex-direction: column;
  gap: 3px;
  transform: skewX(-10deg);
}

.wfd__bars i {
  height: 5px;
  background: linear-gradient(to right, var(--accent) calc(var(--v) * 100%), var(--line) 0);
}

.wfd__bars i + i {
  opacity: 0.55;
}

.wfd__lora em {
  font-family: var(--font-display);
  font-size: 13px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.wfd__blocks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
}

/* 節點的色條沿用藍圖上各類節點的顏色 */
.wfd__block {
  --tone: #7d8794;
  min-width: 0;
  border: 1px solid var(--line);
  border-top: 2px solid var(--tone);
  background: var(--card);
}

.wfd__block.kind-sampling {
  --tone: var(--accent);
}

.wfd__block.kind-latent {
  --tone: #d95fd0;
}

.wfd__block.kind-control {
  --tone: #e8872a;
}

.wfd__block.kind-images {
  --tone: #3d8fe0;
}

.wfd__block h4 {
  margin: 0;
  padding: 8px 14px 6px;
  font-family: var(--font-display);
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.wfd__block dl {
  margin: 0;
  padding: 0 14px 8px;
}

.wfd__block dl > div {
  display: flex;
  align-items: baseline;
  gap: 14px;
  padding: 4px 0;
  border-top: 1px solid var(--line);
  font-size: 12.5px;
}

.wfd__block dt {
  flex: none;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  color: var(--text-3);
}

.wfd__block dd {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfd__prompts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 10px;
}

.wfd__prompts h4 {
  margin: 0 0 5px;
  font-size: 12px;
  font-weight: 400;
  color: var(--text-3);
}

.wfd__prompts p {
  padding: 10px 12px;
  border-left: 2px solid var(--line-strong);
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-2);
  background: var(--card-hover);
  overflow-wrap: anywhere;
  user-select: text;
}

@media (max-width: 900px) {
  /* 窄畫面：主視覺在上、資料在下 */
  .wfd__hero:not(.is-compact) {
    grid-template-columns: minmax(0, 1fr);
  }

  .wfd__hero:not(.is-compact) .wfd__media {
    min-height: 0;
    height: 210px;
  }

  .wfd__hero:not(.is-compact) .wfd__mediaclip {
    clip-path: none;
  }

  .wfd__hero:not(.is-compact) .wfd__info {
    padding: 18px var(--gutter) 22px;
  }

  .wfd__hero.is-compact {
    grid-template-columns: 96px minmax(0, 1fr);
  }

  .wfd__versions > li {
    grid-template-columns: minmax(0, 1fr);
  }

  .wfd__versions > li > .wfd__vbtns {
    grid-column: 1;
    grid-row: auto;
    justify-content: flex-start;
    max-width: none;
    margin-top: 8px;
  }

  .wfd__wall > * {
    width: calc(120px * var(--ar, 1));
    height: 120px;
  }
}
</style>
