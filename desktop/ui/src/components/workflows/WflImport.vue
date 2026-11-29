<script setup lang="ts">
import {live} from '../../data/workstation'
import {desk,toGraph} from '../../data/production'
import {refreshCatalog,workflowParams} from '../../data/catalog'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { isReducedMotion } from '../../composables/useSettings'
import { IMPORT_SAMPLES, useWorkflowsStore, type ImportCase, type ImportHint, type WfCandidate, type WfFormat } from '../../data/workflowsStore'
import type { LibraryWorkflow } from '../../data/refsStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/workflows'
import MiniGraph from '../refs/MiniGraph.vue'

const emit = defineEmits<{
  close: []
  /** 匯入完成；label 是「名稱 版本」 */
  done: [label: string]
}>()

const m = messages
const t = text
const { makeCandidate, importWorkflow, matchesOf, clashes, nextVersion } = useWorkflowsStore()

/* ---------- 選檔與讀取 ---------- */
const stage = ref<'pick' | 'reading' | 'ready'>('pick')
const candidate = shallowRef<WfCandidate | null>(null)
const readingName = ref('')
const error = ref('')
const dragging = ref(false)
const fileInput = ref<HTMLInputElement>()
let timer = 0
let rawDoc=""

function analyse(file: string, bytes: number, hint: ImportHint) {
  error.value = ''
  readingName.value = file
  stage.value = 'reading'
  window.clearTimeout(timer)
  timer = window.setTimeout(
    async () => {
      candidate.value = makeCandidate(file, bytes, hint)
      prefill()
      stage.value = 'ready'
      await nextTick()
      nameField.value?.select()
    },
    isReducedMotion() ? 0 : 850,
  )
}

/** 畫布格式有 nodes／links；API 格式是一個個帶 class_type／inputs 的節點物件 */
function detectFormat(json: unknown): WfFormat | null {
  if (!json || typeof json !== 'object') return null
  const data = json as Record<string, unknown>
  if (Array.isArray(data.nodes) && Array.isArray(data.links)) return 'canvas'
  const nodes = Object.values(data)
  const isNode = (node: unknown) => !!node && typeof node === 'object' && 'class_type' in node && 'inputs' in node
  return nodes.length && nodes.every(isNode) ? 'api' : null
}

async function readFile(file: File | undefined) {
  if (!file || stage.value === 'reading') return
  let format: WfFormat | null = null
  try {
    // 只確認是不是 ComfyUI 的 JSON、是哪一種格式；節點結構的比對是示意
    format = detectFormat(JSON.parse(await file.text()))
  } catch {
    format = null
  }
  if (!format) {
    error.value = t.value.import.invalid
    return
  }
  if(live){
   try{stage.value='reading';readingName.value=file.name;rawDoc=await file.text();const f=await desk('inspectFlow',{json:rawDoc});const params=workflowParams(f.params)
   candidate.value={file:file.name,size:file.size,format,fingerprint:f.fingerprint,setting:f.setting,params,structure:{base:'unet',techniques:f.techniques,lora:!!params.loras.length},graph:toGraph(f.graph)};prefill();stage.value='ready'}
   catch(e){stage.value='pick';error.value=String(e)}
   return
  }
  analyse(file.name, file.size, { format })
}

function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  readFile(input.files?.[0])
  // 清掉才能再選同一個檔案
  input.value = ''
}

function onDrop(e: DragEvent) {
  dragging.value = false
  readFile(e.dataTransfer?.files[0])
}

async function reset() {
  candidate.value = null
  stage.value = 'pick'
  await nextTick()
  fileInput.value?.focus()
}

/* ---------- 重複判斷：和參考資源的「另存工作流」同一套 ---------- */
const name = ref('')
const version = ref('v1')
const nameField = ref<HTMLInputElement>()

/** 遇到完全相同的工作流時，使用者仍堅持要匯入 */
const force = ref(false)

const entryName = (entry: Pick<LibraryWorkflow, 'name' | 'version'>) => `${entry.name} ${entry.version}`

/** 結構相同（節點與接線一樣）的工作流，新的版本排前面 */
const matches = computed(() => (candidate.value ? matchesOf(candidate.value.fingerprint) : []))
/** 其中連設定都一樣的那一個 */
const exact = computed(() => matches.value.find((entry) => entry.setting !== null && entry.setting === candidate.value?.setting))
const kind = computed<ImportCase>(() => (exact.value ? 'exact' : matches.value.length ? 'similar' : 'fresh'))
const clash = computed(() => clashes(name.value, version.value))

const verdict = computed(() => {
  const copy = t.value.import
  if (exact.value) return copy.exactNote(entryName(exact.value))
  return matches.value.length ? copy.similarNote(entryName(matches.value[0])) : copy.freshNote
})

function prefill() {
  const base = matches.value[0]
  force.value = false
  if (base) {
    // 已有相同結構：預設存成那個工作流的下一個版本
    name.value = base.name
    version.value = nextVersion(base.name)
  } else {
    name.value = (candidate.value?.file ?? '').replace(/\.[a-z]+$/i, '').replace(/[_-]api$/i, '')
    version.value = 'v1'
  }
}

async function importAnyway() {
  force.value = true
  await nextTick()
  nameField.value?.select()
}

async function submit() {
  const n = name.value.trim()
  const v = version.value.trim()
  if (!candidate.value || !n || !v || clash.value) return
  if(live){await desk("workflowSave",{name:n,version:v,json:rawDoc,origin:"import"});await refreshCatalog()}else importWorkflow(candidate.value, n, v)
  emit('done', `${n} ${v}`)
}

onMounted(() => fileInput.value?.focus())
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<!-- 匯入工作流：從頂列的按鈕往下展開 -->
<template>
  <div class="wfli" role="dialog" aria-modal="true" :aria-label="t.import.title" @click.self="emit('close')">
    <section class="wfli__sheet">
      <header class="wfli__head">
        <h2>{{ t.import.title }}</h2>
        <button type="button" :aria-label="t.import.close" :title="t.import.close" @click="emit('close')">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </header>

      <!-- 第一步：拖放或選檔 -->
      <template v-if="stage !== 'ready'">
        <label
          class="wfli__drop"
          :class="{ 'is-over': dragging, 'is-reading': stage === 'reading' }"
          @dragenter.prevent="dragging = true"
          @dragover.prevent="dragging = true"
          @dragleave="dragging = false"
          @drop.prevent="onDrop"
        >
          <input ref="fileInput" type="file" accept=".json,application/json" :disabled="stage === 'reading'" @change="onPick" />
          <svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <path d="M11 5h13l7 7v23H11z" />
            <path d="M24 5v7h7" />
            <path d="M17.500 21.500c-2 0-1 3.500-3 3.500 2 0 1 3.500 3 3.500M24.500 21.500c2 0 1 3.500 3 3.500-2 0-1 3.500-3 3.500" />
          </svg>

          <template v-if="stage === 'reading'">
            <b class="wfli__name">{{ readingName }}</b>
            <span role="status">{{ t.import.reading }}</span>
            <i class="wfli__scan" />
          </template>
          <template v-else>
            <b>{{ t.import.drop }}</b>
            <span>{{ t.import.accepts }}</span>
            <span class="btn wfli__browse"><span>{{ t.import.browse }}</span></span>
          </template>
        </label>

        <p v-if="error" class="wfli__error" role="alert">{{ error }}</p>

        <div class="wfli__samples">
          <em>{{ t.import.samples }}</em>
          <button v-for="sample in (live?[]:IMPORT_SAMPLES)" :key="sample.file" class="chip" type="button" :disabled="stage === 'reading'" @click="analyse(sample.file, sample.bytes, sample.hint)">
            {{ sample.file }}
          </button>
        </div>
      </template>

      <!-- 第二步：比對結果、名稱與版本 -->
      <template v-else-if="candidate">
        <div class="wfli__found">
          <div class="wfli__mini"><MiniGraph :nodes="candidate.graph.nodes" :links="candidate.graph.links" /></div>
          <div class="wfli__foundtext">
            <p class="wfli__name" :title="candidate.file">{{ candidate.file }}</p>
            <p class="wfli__tech">
              <span v-for="tech in candidate.structure.techniques" :key="tech">{{ m.refs.techniques[tech] }}</span>
            </p>
            <p class="wfli__meta">
              <b>{{ candidate.format === 'api' ? 'API' : 'CANVAS' }}</b>
              <span>#{{ candidate.fingerprint }}</span>
              <span>{{ m.refs.nodes(candidate.graph.nodes.length) }}</span>
              <span>{{ candidate.size }} KB</span>
            </p>
          </div>
          <button class="wfli__again" type="button" @click="reset">{{ t.import.another }}</button>
        </div>

        <div class="wfli__judge" :class="`is-${kind}`" role="alert">
          <h3>{{ t.import.titles[kind] }}</h3>
          <p>{{ verdict }}</p>
          <ul v-if="matches.length">
            <li v-for="entry in matches" :key="entry.id" :class="{ 'is-exact': entry === exact }">
              <b>{{ entry.name }}</b>
              <em>{{ entry.version }}</em>
              <span>{{ entry === exact ? t.import.exact : t.import.sameStructure }}</span>
            </li>
          </ul>
        </div>

        <!-- 完全相同：預設不匯入 -->
        <div v-if="kind === 'exact' && !force" class="wfli__form">
          <button class="btn btn--solid" type="button" @click="emit('close')"><span>{{ t.import.skip }}</span></button>
          <button class="btn" type="button" @click="importAnyway"><span>{{ t.import.anyway }}</span></button>
        </div>

        <form v-else class="wfli__form" @submit.prevent="submit">
          <label>
            <span>{{ t.import.name }}</span>
            <input ref="nameField" v-model="name" type="text" maxlength="60" required />
          </label>
          <label class="wfli__ver">
            <span>{{ t.import.version }}</span>
            <input v-model="version" type="text" maxlength="12" required :aria-invalid="clash" />
          </label>
          <button class="btn btn--solid" type="submit" :disabled="clash">
            <span>{{ matches.length ? t.import.submitVersion : t.import.submit }}</span>
          </button>
          <button class="btn" type="button" @click="emit('close')"><span>{{ t.import.cancel }}</span></button>
          <p v-if="clash" class="wfli__clash" role="alert">{{ t.import.clash(`${name.trim()} ${version.trim()}`) }}</p>
        </form>
      </template>
    </section>
  </div>
</template>

<style>
.wfli {
  position: absolute;
  inset: 0;
  z-index: 11;
  background: rgba(8, 8, 12, 0.5);
  backdrop-filter: blur(2px);
}

.wfli__sheet {
  position: absolute;
  top: 0;
  right: calc(var(--gutter) + 40px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(580px, calc(100% - 32px));
  max-height: calc(100% - 20px);
  padding: 18px 22px 22px;
  overflow-y: auto;
  border: 1px solid var(--accent);
  border-top: 3px solid var(--accent);
  background: var(--card-hover);
  box-shadow: var(--lift);
}

/* 進場：沿著斜邊由上往下攤開；離場直接淡出 */
.wfli-enter-active,
.wfli-leave-active {
  transition: opacity var(--dur-base);
}

.wfli-enter-from,
.wfli-leave-to {
  opacity: 0;
}

.wfli-enter-active .wfli__sheet {
  animation: wfli-drop var(--dur-slide) var(--ease-out);
}

@keyframes wfli-drop {
  from {
    translate: 0 -10px;
    clip-path: polygon(0 0, 100% 0, 100% 0, 0 -22%);
  }
  to {
    translate: 0 0;
    clip-path: polygon(0 0, 100% 0, 100% 122%, 0 100%);
  }
}

.wfli__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.wfli__head h2 {
  flex: 1;
  font-size: 19px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.wfli__head button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.wfli__head button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

/* ---------- 拖放區 ---------- */
.wfli__drop {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 26px 20px 24px;
  overflow: hidden;
  border: 1px dashed var(--line-strong);
  text-align: center;
  color: var(--text-3);
  background: repeating-linear-gradient(-55deg, transparent 0 10px, color-mix(in srgb, var(--text) 3%, transparent) 10px 11px);
  cursor: pointer;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.wfli__drop input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.wfli__drop:hover,
.wfli__drop:focus-within,
.wfli__drop.is-over {
  border-color: var(--accent);
  color: var(--accent);
}

.wfli__drop:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.wfli__drop.is-over {
  border-style: solid;
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
}

.wfli__drop b {
  margin-top: 6px;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--text);
}

.wfli__drop > span {
  font-size: 12.5px;
  color: var(--text-2);
}

.wfli__drop .wfli__browse {
  display: inline-flex;
  align-items: center;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text);
  /* 整塊都是選檔的範圍，按鈕只是提示 */
  pointer-events: none;
}

.wfli__drop:hover .wfli__browse {
  border-color: var(--accent);
  color: var(--accent);
}

.wfli__drop.is-reading {
  border-style: solid;
  border-color: var(--accent);
  color: var(--accent);
  cursor: progress;
}

/* 讀取中：一道斜的光掃過去 */
.wfli__scan {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 34%;
  background: linear-gradient(to right, transparent, color-mix(in srgb, var(--accent) 22%, transparent), transparent);
  transform: skewX(-10deg);
  animation: wfli-scan 0.85s var(--ease-io) infinite;
  pointer-events: none;
}

@keyframes wfli-scan {
  from {
    translate: -120% 0;
  }
  to {
    translate: 320% 0;
  }
}

.wfli__name {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 13.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfli__error {
  margin-top: -6px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--bad);
}

.wfli__samples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.wfli__samples em {
  margin-right: 4px;
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

.wfli__samples .chip {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
}

.wfli__samples .chip:disabled {
  opacity: 0.5;
  cursor: default;
}

/* ---------- 讀到的工作流 ---------- */
.wfli__found {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 14px;
  padding: 11px 12px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  animation: fmenu-in 0.25s var(--ease-out);
}

.wfli__mini {
  height: 58px;
  padding: 6px;
  background: var(--bg);
}

.wfli__foundtext {
  min-width: 0;
}

.wfli__tech {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
  padding-left: 2px;
}

.wfli__tech span {
  padding: 0 8px;
  font-size: 12px;
  line-height: 20px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.wfli__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  margin-top: 5px;
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.wfli__meta b {
  font-weight: 600;
  color: var(--text-2);
}

.wfli__again {
  align-self: start;
  font-size: 12px;
  white-space: nowrap;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.wfli__again:hover {
  color: var(--accent);
  border-color: var(--accent);
}

/* ---------- 比對結果 ---------- */
.wfli__judge {
  --tone: var(--accent);
  padding: 11px 14px 12px;
  border: 1px solid var(--tone);
  border-left-width: 3px;
  background: color-mix(in srgb, var(--tone) 7%, transparent);
  animation: fmenu-in 0.3s var(--ease-out) 0.06s both;
}

/* 完全相同：用警示色，預設動作是不要匯入 */
.wfli__judge.is-exact {
  --tone: var(--warn);
}

.wfli__judge.is-fresh {
  --tone: var(--ok);
}

.wfli__judge h3 {
  font-size: 14px;
  font-weight: 700;
  color: var(--tone);
}

.wfli__judge p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-2);
}

.wfli__judge ul {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 9px 0 0;
  padding: 0;
  list-style: none;
}

.wfli__judge li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 5px 10px;
  border-left: 2px solid var(--line-strong);
  font-size: 13px;
  background: var(--card);
}

.wfli__judge li.is-exact {
  border-left-color: var(--tone);
}

.wfli__judge li b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wfli__judge li em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-weight: 600;
  color: var(--text-2);
}

.wfli__judge li span {
  margin-left: auto;
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.wfli__judge li.is-exact span {
  font-weight: 700;
  color: var(--tone);
}

/* ---------- 名稱與版本 ---------- */
.wfli__form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
  padding-left: 3px;
}

.wfli__form label {
  flex: 1 1 180px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  color: var(--text-2);
}

.wfli__form label.wfli__ver {
  flex: 0 0 84px;
}

.wfli__form input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.wfli__form input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.wfli__form input[aria-invalid='true'] {
  border-color: var(--bad);
}

.wfli__form .btn {
  margin: 0 2px;
}

.wfli__clash {
  flex: 1 1 100%;
  font-size: 12.5px;
  color: var(--bad);
}

@media (max-width: 900px) {
  .wfli__sheet {
    right: 16px;
  }

  .wfli__found {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .wfli__mini {
    display: none;
  }
}
</style>
