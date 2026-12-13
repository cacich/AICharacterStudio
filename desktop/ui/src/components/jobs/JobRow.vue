<script setup lang="ts">
import { travel } from '../../composables/subRoute'
import { live, read, type RecordRow } from '../../data/workstation'
import { recipeDraft } from '../../data/referenceRemix'
import { text as statusText } from '../../i18n/sections/imageStatus'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'
import {fail, imageUrl, row} from '../../data/production'
import { computed, nextTick, ref, watch } from 'vue'
import { handoff } from '../../data/handoff'
import type { Job } from '../../data/jobsStore'
import { messages } from '../../i18n'
import { duration, gigabytes, swatch, timestamp } from './format'
import JobIcon from './JobIcon.vue'
import { errorText, showError } from '../../data/errorDetails'

const props = defineProps<{ job: Job; open: boolean }>()

const emit = defineEmits<{
  missingImage: []
  toggle: []
  rerun: []
  /** 點列上的角色、模型、工作流、LoRA，直接加進篩選條件 */
  filter: [key: 'character' | 'model' | 'workflow' | 'lora', value: string]
}>()

const m = messages
const viewing = ref('')
const detail = ref<RecordRow['data']>()
const retry = ref(0)
const failed = ref(false)
const record = computed(() => row(props.job.id))
const parameters = computed(() => record.value?.data._catalogSummary ? detail.value : record.value?.data)
const waiting = computed(() => !!record.value?.data._catalogSummary && !detail.value)
watch([() => props.open, record, retry], async ([open, current], _, cleanup) => {
  detail.value = undefined
  failed.value = false
  if (!live || !open || !current?.data._catalogSummary) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  try {
    const rows = await read<RecordRow[]>('/api/records?scope=job&id=' + encodeURIComponent(current.id), { signal: controller.signal })
    if (controller.signal.aborted) return
    const full = rows.find(r => r.kind === 'job' && r.id === current.id && r.character === current.character)
    if (!full || full.data._catalogSummary) throw Error(statusText.value.detailError)
    detail.value = full.data
  } catch {
    if (!controller.signal.aborted) failed.value = true
  }
}, { immediate: true })
const outputs = computed<ViewerImage[]>(() => {
  const result = row(props.job.id)?.data.result
  if (props.job.type !== 'generate' || !Array.isArray(result)) return []
  return result.flatMap(id => {
    const item = row(id)
    return item?.kind === 'image' ? [{ id, file: item.data.name, width: item.data.width, height: item.data.height }] : []
  })
})

const canInspect = computed(() => outputs.value.length > 0 ||
  (live && props.job.type === 'generate' && props.job.status === 'done'))
async function inspectOutput(id?: string) {
  if (!id) { emit('missingImage'); return }
  try {
    const response = await fetch(imageUrl(id), { method: 'HEAD', cache: 'no-store' })
    if (response.status === 404 || response.status === 410 || !outputs.value.some(image => image.id === id)) {
      viewing.value = ''
      emit('missingImage')
      return
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    viewing.value = id
  } catch (error) { fail(error) }
}

/* ---------- Console Log：在這一列底下展開，不另開分頁 ---------- */
const logOpen = ref(false)
const copied = ref(false)
const logEl = ref<HTMLElement>()

// 展開後把日誌帶進畫面，不用自己往下捲
watch(logOpen, async (open) => {
  if (!open) return
  await nextTick()
  logEl.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})

/** 示意的日誌內容；串接後改成向後端取這個任務的實際輸出 */
const realLog=ref('')
watch(() => props.open, open => { if (!open) logOpen.value = false })
watch([logOpen,()=>props.job.id], ([open,id],_,cleanup)=>{
  if (!live || !open) return
  const controller = new AbortController()
  let pending = false
  const load = async () => {
    if (pending) return
    pending = true
    try {
      const r=await fetch('/files/'+id+'?field=log',{signal:controller.signal,cache:'no-cache'})
      const value=r.ok?await r.text():'沒有 Console Log'
      if (!controller.signal.aborted) realLog.value=value
    } catch(err) { if(!controller.signal.aborted) fail(err) }
    finally { pending=false }
  }
  void load()
  const timer=window.setInterval(load,8000)
  cleanup(()=>{controller.abort();clearInterval(timer)})
})

const logLines = computed(() => {
  if(live)return realLog.value.split(/\r?\n/).map(text=>({time:'',text,level:undefined}))
  const job = props.job
  const start = job.createdAt
  const at = (seconds: number) => {
    const d = new Date(start + seconds * 1000)
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
  }
  const lines: { time: string; text: string; level?: 'warn' | 'error' }[] = []
  const add = (seconds: number, text: string, level?: 'warn' | 'error') => lines.push({ time: at(seconds), text, level })
  const total = Math.max(job.elapsed, 1)

  add(0, `got prompt  [${job.id}]`)
  if (job.type === 'tag') {
    add(0.4, `Loading tagger: ${job.model}`)
    add(total * 0.2, `tagging ${job.total} images, threshold 0.35`)
    add(total, `${job.step}/${job.total} captions written`)
  } else {
    add(0.3, `Requested to load ${job.model}`)
    for (const lora in job.loras) add(0.6 + Number(lora) * 0.2, `lora ${job.loras[lora].name} applied, strength ${job.loras[lora].weight}`)
    add(1.1, `loaded completely; ${(job.vramPeak / 1024).toFixed(1)} GB VRAM in use`)
    if (job.train) {
      const epochs = Math.max(job.train.epochs, 1)
      for (let e = 1; e <= Math.min(job.train.epoch, 4); e++) {
        const loss = job.train.loss[Math.floor((job.train.loss.length - 1) * (e / epochs))]
        add((total * e) / epochs, `epoch ${e}/${epochs}  step ${Math.round((job.total * e) / epochs)}  loss ${loss?.toFixed(4) ?? '—'}  lr ${job.train.lr}`)
      }
      if (job.train.epoch > 4) add(total * 0.9, `… ${job.train.epoch - 4} more epochs`)
    } else if (job.step > 0) {
      const speed = job.step / total
      add(total * 0.95, `${Math.round((job.step / job.total) * 100)}%|${'█'.repeat(10)}| ${job.step}/${job.total} [${duration(job.elapsed)}, ${speed.toFixed(2)}it/s]`)
    }
  }

  if (job.status === 'failed') {
    add(total, '!!! Exception during processing !!!', 'error')
    add(total, job.error ?? 'Unknown error', 'error')
    add(total, 'Traceback (most recent call last): execution.py, line 327, in execute', 'error')
  } else if (job.status === 'cancelled' || job.status === 'stopped') {
    add(total, 'Processing interrupted', 'warn')
  } else {
    if (job.outputs) add(total, `saved ${job.outputs} file(s)`)
    add(total, `Prompt executed in ${job.elapsed.toFixed(2)} seconds`)
  }
  return lines
})

async function copyLog() {
  try {
    await navigator.clipboard.writeText(logLines.value.map((line) => `[${line.time}] ${line.text}`).join('\n'))
  } catch {
    /* 原型：剪貼簿不可用時仍顯示回饋 */
  }
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

/** 重用參數：帶著這個任務的設定跳到圖片生成（先開生成頁讓使用者修改，和「重現任務」直接排隊不同） */
function reuse() {
  const job = props.job
  const [sampler, scheduler = 'simple'] = job.sampler.split(' / ')
  if (waiting.value) return
  const source = `${job.character} · ${timestamp(job.createdAt)}`
  handoff.generate = recipeDraft(parameters.value, source) ?? {
    source,
    model: job.model,
    workflow: job.workflow,
    loras: job.loras.map((l) => ({ name: l.name, weight: l.weight, clip: l.weight })),
    sampler,
    scheduler,
    steps: job.total,
    cfg: job.cfg,
    seed: job.seed,
    denoise: 1,
    width: job.width,
    height: job.height,
    positive: job.prompt,
    negative: parameters.value?.negative || '',
  }
  travel(['generate'], m.value.features.jobs.title)
}

function onKey(e: KeyboardEvent) {
  if (e.target !== e.currentTarget) return
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    emit('toggle')
  }
}
</script>

<template>
  <article class="jrow" :class="[`is-${job.status}`, { 'is-open': open }]">
    <div class="jrow__main" role="button" tabindex="0" :aria-expanded="open" @click="emit('toggle')" @keydown="onKey">
      <button v-if="canInspect" data-native-image-viewer class="jrow__thumb jrow__preview" type="button"
        :title="m.refs.actions.zoom" :aria-label="m.refs.actions.zoom"
        :style="{ background: outputs.length ? 'center/cover url(' + imageUrl(outputs[0].id) + '?field=thumb)' : 'var(--card)' }"
        @click.stop="inspectOutput(outputs[0]?.id)">
        <JobIcon v-if="!outputs.length" :type="job.type" />
      </button>
      <span v-else class="jrow__thumb" :style="{ background: live ? 'var(--card)' : swatch(job.hue) }" aria-hidden="true">
        <JobIcon :type="job.type" />
      </span>

      <span class="jrow__body">
        <button class="jrow__link jrow__name" type="button" @click.stop="emit('filter', 'character', job.character)">
          {{ job.character }}
        </button>
        <span class="jrow__sub">
          <button class="jrow__link" type="button" @click.stop="emit('filter', 'model', job.model)">{{ job.model }}</button>
          <i />
          <button class="jrow__link" type="button" @click.stop="emit('filter', 'workflow', job.workflow)">{{ job.workflow }}</button>
        </span>
      </span>

      <!-- 側邊欄拉寬後才顯示 -->
      <span class="jrow__loras">
        <button
          v-for="lora in job.loras.slice(0, 2)"
          :key="lora.name"
          class="chip"
          type="button"
          @click.stop="emit('filter', 'lora', lora.name)"
        >
          {{ lora.name }}
        </button>
        <span v-if="job.loras.length > 2" class="chip chip--more">+{{ job.loras.length - 2 }}</span>
      </span>

      <span class="jrow__state">
        <span class="badge" :class="`is-${job.status}`"><i />{{ m.jobs.status[job.status] }}</span>
        <small>{{ duration(job.elapsed) }} · {{ timestamp(job.createdAt) }}</small>
      </span>
    </div>

    <div v-if="open" class="jrow__detail">
      <button v-if="job.error" type="button" class="jrow__error" @click.stop="showError(job.error, [job.character, job.workflow].filter(Boolean).join(' · '))">
        <b>{{ m.jobs.error }}</b>{{ job.error }} <strong>{{ errorText.view }} →</strong>
      </button>

      <dl class="jrow__facts">
        <div>
          <dt>{{ m.jobs.filters.type }}</dt>
          <dd>{{ m.jobs.types[job.type] }} · {{ job.mode }}</dd>
        </div>
        <div>
          <dt>{{ m.jobs.duration }}</dt>
          <dd>{{ duration(job.elapsed) }}</dd>
        </div>
        <div>
          <dt>{{ m.jobs.vramPeak }}</dt>
          <dd>{{ gigabytes(job.vramPeak) }}</dd>
        </div>
        <div>
          <dt>Steps</dt>
          <dd>{{ job.step }} / {{ job.total }}</dd>
        </div>
        <div v-if="job.type === 'generate'">
          <dt>Seed</dt>
          <dd>{{ job.seed }}</dd>
        </div>
        <div v-if="job.type === 'generate'">
          <dt>CFG</dt>
          <dd>{{ job.cfg }}</dd>
        </div>
        <div v-if="job.type === 'generate'">
          <dt>Sampler</dt>
          <dd>{{ job.sampler }}</dd>
        </div>
        <div v-if="job.train">
          <dt>Epoch</dt>
          <dd>{{ job.train.epoch }} / {{ job.train.epochs }}</dd>
        </div>
        <div v-if="job.train">
          <dt>LR</dt>
          <dd>{{ job.train.lr }}</dd>
        </div>
        <div v-if="job.type !== 'tag'">
          <dt>{{ m.jobs.size }}</dt>
          <dd>{{ job.width }} × {{ job.height }}</dd>
        </div>
      </dl>

      <div v-if="job.loras.length" class="jrow__allloras">
        <button v-for="lora in job.loras" :key="lora.name" class="chip" type="button" @click="emit('filter', 'lora', lora.name)">
          {{ lora.name }} <em>{{ lora.weight }}</em>
        </button>
      </div>

      <p v-if="waiting" class="jrow__prompt" role="status">
        {{ failed ? statusText.detailError : statusText.detail }}
        <button v-if="failed" type="button" class="btn" @click="retry++"><span>{{ statusText.retry }}</span></button>
      </p>
      <p v-else-if="parameters?.prompt || job.prompt" class="jrow__prompt"><b>{{ m.jobs.prompt }}</b>{{ parameters?.prompt || job.prompt }}</p>

      <div class="jrow__actions">
        <button class="btn btn--solid" type="button" @click="emit('rerun')"><span>{{ m.jobs.rerun }}</span></button>
        <button v-if="job.type === 'generate'" class="btn" type="button" :disabled="waiting" @click="reuse"><span>{{ m.jobs.reuse }}</span></button>
        <button class="btn" type="button" :class="{ 'btn--solid': logOpen }" :aria-expanded="logOpen" @click="logOpen = !logOpen">
          <span>{{ m.jobs.log }}</span>
        </button>
        <span v-if="job.outputs" class="jrow__outputs">{{ m.jobs.outputs(job.outputs) }}</span>
      </div>

      <!-- Console Log：直接在這裡展開 -->
      <div v-if="logOpen" ref="logEl" class="jrow__log">
        <header>
          <span>{{ m.jobs.log }}</span>
          <button type="button" @click="copyLog">{{ copied ? m.refs.copied : m.refs.copy }}</button>
        </header>
        <pre><code v-for="(line, i) in logLines" :key="i" :class="line.level && `is-${line.level}`"><i>{{ line.time }}</i>{{ line.text }}</code></pre>
      </div>
    </div>
    <OutputViewer v-if="viewing" :id="viewing" :images="outputs" @select="inspectOutput" @close="viewing = ''" />
  </article>
</template>

<style>
/* ---------- Console Log ---------- */
.jrow__log {
  margin-top: 12px;
  /* 捲進畫面時底下留一點空間，不要貼著邊 */
  scroll-margin-bottom: 18px;
  border: 1px solid var(--line-strong);
  background: var(--bg);
  animation: fmenu-in 0.22s var(--ease-out);
}

.jrow__log header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px 6px 12px;
  border-bottom: 1px solid var(--line);
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.jrow__log header button {
  font-family: var(--font-sans);
  font-size: 12px;
  letter-spacing: 0;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.jrow__log header button:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.jrow__log pre {
  max-height: 240px;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--text-2);
  user-select: text;
}

.jrow__log code {
  display: block;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.jrow__log code i {
  margin-right: 10px;
  font-style: normal;
  color: var(--text-3);
}

.jrow__log code.is-warn {
  color: var(--warn);
}

.jrow__log code.is-error {
  color: var(--bad);
}

.jrow {
  border-bottom: 1px solid var(--line);
  transition: background-color 0.2s;
}

.jrow.is-open {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.jrow__main {
  display: grid;
  height: calc(var(--history-row, 64px) - 1px);
  grid-template-columns: 38px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 16px 10px 20px;
  cursor: pointer;
  transition: background-color 0.15s;
}

.jrow__main:hover {
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.jrow__main:focus-visible {
  outline-offset: -2px;
}

.jrow__thumb {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  color: #fff;
  transform: skewX(-10deg);
}

.jrow__preview { cursor: zoom-in }

.jrow__thumb .job-icon {
  transform: skewX(10deg);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));
}

/* 沒有產出的任務，縮圖退成灰階 */
.jrow.is-failed .jrow__thumb,
.jrow.is-cancelled .jrow__thumb {
  filter: grayscale(1) opacity(0.55);
}

.jrow__body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.jrow__link {
  max-width: 100%;
  min-width: 0;
  /* 文字只有一行高，上下各多 3px 的可點範圍（不改變列高） */
  margin-block: -3px;
  padding-block: 3px;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.15s;
}

.jrow__link:hover {
  color: var(--accent);
}

.jrow__name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text);
}

.jrow__sub {
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  font-size: 12px;
  color: var(--text-3);
}

.jrow__sub i {
  flex: none;
  width: 1px;
  height: 10px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.jrow__loras {
  display: none;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.jrow__state {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
}

.jrow__state small {
  font-family: var(--font-display);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--text-3);
}

/* ---------- 展開的詳細資料 ---------- */
.jrow__detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 16px 16px 20px;
  animation: jrow-in 0.3s var(--ease-out);
}

@keyframes jrow-in {
  from {
    opacity: 0;
    translate: 0 -6px;
  }
}

.jrow__error,
.jrow__prompt {
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-2);
}

.jrow__error b,
.jrow__prompt b {
  margin-right: 10px;
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.jrow__error {
  text-align: start;
  white-space: pre-line;
  overflow-wrap: anywhere;
  padding: 9px 12px;
  border-left: 2px solid var(--bad);
  background: color-mix(in srgb, var(--bad) 9%, transparent);
  color: var(--text);
}

.jrow__error b {
  color: var(--bad);
}

.jrow__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  margin: 0;
}

.jrow__facts dt {
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--text-3);
}

.jrow__facts dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.jrow__allloras {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.jrow__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding-left: 4px;
}

.jrow__outputs {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
}

/* 側邊欄夠寬時多一欄 LoRA */
@container hist (min-width: 600px) {
  .jrow__main {
    grid-template-columns: 38px minmax(0, 1fr) minmax(0, 0.9fr) auto;
  }

  .jrow__loras {
    display: flex;
  }
}
</style>
