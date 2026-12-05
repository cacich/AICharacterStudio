<script setup lang="ts">
import '../../shared/controls.css'
import {live,act} from '../../data/workstation'
import {owner,row,rows} from '../../data/production'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useDatasetsStore } from '../../data/datasetsStore'
import { enqueueTraining } from '../../data/jobsStore'
import { useLorasStore, type Lora } from '../../data/lorasStore'
import { handoff } from '../../data/handoff'
import { messages } from '../../i18n'
import { clock } from '../jobs/format'
import { tileArt } from '../refs/art'
import SnapshotBuilder from './SnapshotBuilder.vue'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const props = defineProps<{
  /** 從某個 LoRA 的「接續訓練」進來時，預先選好的來源 */
  from: Lora | null
}>()

const emit = defineEmits<{ notify: [text: string]; submitted: [] }>()

const m = messages
const loras = useLorasStore()
const datasets = useDatasetsStore()

const BASE = 'Anima Base v1.0'
const MODES = ['fresh', 'continued', 'resume'] as const
type Mode = (typeof MODES)[number]

/* ---------- 參數 ---------- */
const PRESETS = {
  quick: { rank: 8, alpha: 4, learningRate: 0.0001, steps: 200, epochs: 0, batch: 1, accumulation: 1, resolution: 512, checkpointEvery: 100 },
  standard: { rank: 16, alpha: 8, learningRate: 0.0001, steps: 2000, epochs: 0, batch: 1, accumulation: 1, resolution: 512, checkpointEvery: 400 },
  fine: { rank: 32, alpha: 16, learningRate: 0.00005, steps: 4000, epochs: 0, batch: 1, accumulation: 1, resolution: 768, checkpointEvery: 500 },
} as const
type PresetKey = keyof typeof PRESETS
const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[]

type NumKey = 'rank' | 'alpha' | 'learningRate' | 'steps' | 'epochs' | 'batch' | 'accumulation' | 'resolution' | 'blockSwap' | 'checkpointEvery' | 'seed'
type Field = { key: NumKey; label: string; min: number; max: number; step: number }

/** 數值欄位：名稱沿用訓練工具的英文術語 */
const FIELDS: Record<'network' | 'steps' | 'output', Field[]> = {
  network: [
    { key: 'rank', label: 'Rank', min: 1, max: 256, step: 1 },
    { key: 'alpha', label: 'Alpha', min: 0.1, max: 256, step: 0.1 },
    { key: 'learningRate', label: 'Learning rate', min: 0.0000001, max: 0.1, step: 0.00001 },
  ],
  steps: [
    { key: 'steps', label: 'Steps', min: 1, max: 1_000_000, step: 1 },
    { key: 'epochs', label: 'Epochs', min: 0, max: 100_000, step: 1 },
    { key: 'batch', label: 'Batch size', min: 1, max: 8, step: 1 },
    { key: 'accumulation', label: 'Gradient accumulation', min: 1, max: 128, step: 1 },
  ],
  output: [
    { key: 'resolution', label: 'Resolution', min: 256, max: 1536, step: 64 },
    { key: 'checkpointEvery', label: 'Checkpoint interval', min: 1, max: 1_000_000, step: 1 },
    { key: 'blockSwap', label: 'Block swap', min: 0, max: 24, step: 1 },
    { key: 'seed', label: 'Seed', min: 0, max: 4_294_967_295, step: 1 },
  ],
}
const GROUPS = ['network', 'steps', 'output'] as const

const CHOICES = {
  optimizer: ['AdamW', 'AdamW8bit'],
  scheduler: ['constant', 'linear', 'cosine'],
  precision: ['bf16', 'fp16'],
} as const
const CHOICE_LABELS = { optimizer: 'Optimizer', scheduler: 'Scheduler', precision: 'Precision' } as const
const CHOICE_KEYS = Object.keys(CHOICES) as (keyof typeof CHOICES)[]
const CACHES = ['checkpointing', 'latentCache', 'textCache'] as const

const form = reactive({
  mode: 'fresh' as Mode,
  sourceLora: null as string | null,
  sourceVersion: null as string | null,
  /** 恢復中斷時要接續的步數 */
  resumeStep: null as number | null,
  dataset: null as string | null,
  ...PRESETS.standard,
  blockSwap: 12,
  seed: 42,
  optimizer: 'AdamW' as string,
  scheduler: 'constant' as string,
  precision: 'bf16' as string,
  checkpointing: true,
  latentCache: true,
  textCache: true,
  loraName: '',
  versionName: 'v1',
  samplePrompt: '',
})

/** 目前的數值剛好等於哪一組預設；都不是就是自訂 */
const preset = computed<PresetKey | null>(
  () => PRESET_KEYS.find((key) => (Object.keys(PRESETS[key]) as (keyof (typeof PRESETS)['quick'])[]).every((k) => form[k] === PRESETS[key][k])) ?? null,
)

const showAdvanced = ref(false)

/* ---------- 來源（接續／恢復） ---------- */
const ownLoras = computed(() => loras.state.loras.filter((l) => l.own))
const source = computed(() => ownLoras.value.find((l) => l.id === form.sourceLora) ?? null)
const sourceVersion = computed(() => source.value?.versions.find((v) => v.id === form.sourceVersion) ?? null)

/** 來源版本保存過的狀態（示意：每隔一段步數一個） */
const resumeStates = computed(() => {
  if(live)return (row(sourceVersion.value?.id||"")?.data.states||[]).map((v:string)=>Number(v.match(/(\d+)-state/)?.[1]||0)).filter(Boolean) as number[]
  const steps = sourceVersion.value?.steps
  if (!steps) return []
  return [steps, Math.round((steps * 2) / 3 / 100) * 100, Math.round(steps / 3 / 100) * 100].filter((s, i, list) => s > 0 && list.indexOf(s) === i)
})

function pickSource(lora: Lora) {
  form.sourceLora = lora.id
  form.sourceVersion = lora.current
}

/* ---------- 資料集 ---------- */
const snapshot = computed(() => datasets.state.snapshots.find((s) => s.id === form.dataset) ?? null)
/** 恢復中斷：鎖定在來源當初用的快照 */
const lockedSnapshot = computed(() =>
  live && form.mode==='resume'?datasets.state.snapshots.find(s=>s.id===row(sourceVersion.value?.id||'')?.data.snapshot)||null:form.mode === 'resume' && source.value?.training ? (datasets.state.snapshots.find((s) => s.name === source.value!.training!.dataset) ?? null) : null,
)

/** 建立新快照：開啟挑圖的畫面，從已核准的訓練素材裡自己選 */
const creating = ref(false)
/** 從訓練素材的「建立快照」進來時要預選的角色 */
const builderCharacter = ref<string | null>(null)

function closeBuilder() {
  creating.value = false
  builderCharacter.value = null
}

function onCreated(id: string) {
  form.dataset = id
  closeBuilder()
  emit('notify', m.value.lora.bench.created)
}

// 從訓練素材跳過來：直接開建立器，角色已經選好
watch(
  () => handoff.trainSnapshot,
  (request) => {
    if (!request) return
    handoff.trainSnapshot = null
    builderCharacter.value = request.character
    creating.value = true
  },
  { immediate: true },
)

/* ---------- 讓各欄位保持一致 ---------- */
const nextVersion = (lora: Lora) => `v${Math.max(0, ...lora.versions.map((v) => Number(/\d+/.exec(v.name)?.[0] ?? 0))) + 1}`

// 換訓練方式或來源時，名稱與版本跟著帶入
watch(
  () => [form.mode, form.sourceLora] as const,
  ([mode]) => {
    if (mode === 'fresh') {
      form.loraName = snapshot.value?.trigger ?? ''
      form.versionName = 'v1'
      return
    }
    if (!source.value && ownLoras.value.length) pickSource(ownLoras.value[0])
    if (source.value) {
      form.loraName = source.value.name
      form.versionName = nextVersion(source.value)
    }
  },
)

// 換來源版本時，恢復點預設用最後保存的狀態
watch(resumeStates, (list) => { if (!list.includes(form.resumeStep ?? -1)) form.resumeStep = list[0] ?? null }, { immediate: true })

// 恢復中斷只能用原本的快照
watch(lockedSnapshot, (locked) => locked && (form.dataset = locked.id), { immediate: true })

// 從頭訓練：選了資料集就用它的觸發詞當預設名稱（使用者改過就不動）
watch(snapshot, (now, before) => {
  if (form.mode !== 'fresh' || !now) return
  if (form.loraName && form.loraName !== before?.trigger) return
  form.loraName = now.trigger
  // 同名的 LoRA 已經存在時，版本直接帶下一號，避免撞名
  const existing = loras.state.loras.find((l) => l.name === now.trigger)
  form.versionName = existing ? nextVersion(existing) : 'v1'
})

// 從某個 LoRA 的「接續訓練」進來
watch(
  () => props.from,
  (lora) => {
    if (!lora?.own) return
    form.mode = 'continued'
    pickSource(lora)
  },
  { immediate: true },
)

/* ---------- 檢查與摘要 ---------- */
const versionTaken = computed(() => {
  const name = form.loraName.trim().toLowerCase()
  const version = form.versionName.trim().toLowerCase()
  return loras.state.loras.some((l) => l.name.toLowerCase() === name && l.versions.some((v) => v.name.toLowerCase() === version))
})

const missing = computed(() => {
  const t = m.value.lora.bench.missing
  const list: { step: number; text: string }[] = []
  if (form.mode !== 'fresh' && !sourceVersion.value) list.push({ step: 0, text: t.source })
  if (!snapshot.value) list.push({ step: 0, text: t.dataset })
  if (!form.loraName.trim()) list.push({ step: 2, text: t.name })
  if (!form.versionName.trim()) list.push({ step: 2, text: t.version })
  else if (versionTaken.value) list.push({ step: 2, text: t.versionTaken })
  return list
})

/** 示意的估算：每步秒數隨解析度與批次增加 */
const estimate = computed(() => {
 if(live){const prev=rows.value.find(r=>r.kind==='job'&&r.status==='done'&&r.data.task==='train'&&r.data.resolution===form.resolution&&r.data.elapsed&&r.data.steps);return prev?prev.data.elapsed/prev.data.steps*form.steps:0}
 return form.steps * 0.72 * form.batch * form.accumulation * (form.resolution / 512) ** 2})

const review = computed<[string, string | number][]>(() => [
  ...GROUPS.flatMap((group) => FIELDS[group].map((f) => [f.label, form[f.key]] as [string, number])),
  ...CHOICE_KEYS.map((key) => [CHOICE_LABELS[key], form[key]] as [string, string]),
])

/* ---------- 步驟 ---------- */
const step = ref(0)
const STEP_COUNT = 3

const stepNotes = computed(() => {
  const t = m.value.lora.bench
  return [
    [t.modes[form.mode].title, snapshot.value?.name].filter(Boolean).join(' · '),
    `${preset.value ? t.presets[preset.value].title : t.custom} · ${form.steps.toLocaleString()} steps`,
    [form.loraName.trim(), form.versionName.trim()].filter(Boolean).join(' '),
  ]
})

const stepDone = (i: number) => !missing.value.some((item) => item.step === i)

async function submit() {
  if (missing.value.length || !snapshot.value) return
  if(live){
    await act('enqueue',{character:form.mode==='fresh'?owner(snapshot.value.id):owner(sourceVersion.value?.id||''),...form,task:'train',snapshot:snapshot.value.id,stateName:form.mode==="resume"?(row(sourceVersion.value?.id||"")?.data.states||[]).find((v:string)=>Number(v.match(/(\d+)-state/)?.[1])===form.resumeStep):undefined,parent:sourceVersion.value?.id,version:form.loraName+'_'+form.versionName,lr:form.learningRate,swap:form.blockSwap,accum:form.accumulation,interval:form.checkpointEvery,samplePrompt:form.samplePrompt})
  }else enqueueTraining({
    mode: form.mode,
    subject: snapshot.value.subject,
    name: `${form.loraName.trim()}_${form.versionName.trim()}`,
    steps: form.steps,
    epochs: form.epochs,
    learningRate: form.learningRate,
    resolution: form.resolution,
  })
  submitted.value = true
  emit('notify', m.value.lora.bench.submitted)
  emit('submitted')
}

/* ---------- 離開前 ---------- */
// 進來時的樣子；之後動過任何設定就算還沒送出的變更。
// 接續訓練帶入來源後，名稱與版本會由上面的 watch 跟著補上，等它們跑完再記
const pristine = ref<string | null>(null)
onMounted(async () => {
  await nextTick()
  pristine.value = JSON.stringify(form)
})
const submitted = ref(false)
const dirty = computed(() => !submitted.value && pristine.value !== null && (step.value > 0 || JSON.stringify(form) !== pristine.value))
defineExpose({ dirty })

function day(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <div class="tb">
    <!-- 左：步驟 -->
    <nav class="tb__steps" :aria-label="m.lora.trainPage.title">
      <ol>
        <li v-for="(item, i) in m.lora.trainPage.steps" :key="i">
          <button type="button" :class="{ 'is-on': step === i, 'is-done': stepDone(i) && step !== i }" :aria-current="step === i ? 'step' : undefined" @click="step = i">
            <b><span>{{ i + 1 }}</span></b>
            <span class="tb__steptext">
              <strong>{{ item.title }}</strong>
              <small>{{ stepNotes[i] || item.note }}</small>
            </span>
          </button>
        </li>
      </ol>
    </nav>

    <!-- 中：這一步的內容 -->
    <div class="tb__main">
      <!-- ① 資料集 -->
      <div v-if="step === 0" class="tb__pane">
        <section class="tb__sec">
          <h3>{{ m.lora.bench.mode }}</h3>
          <div class="tb__cards" role="radiogroup" :aria-label="m.lora.bench.mode">
            <button v-for="mode in MODES" :key="mode" class="tb__card" type="button" role="radio" :class="{ 'is-on': form.mode === mode }" :aria-checked="form.mode === mode" @click="form.mode = mode">
              <strong>{{ m.lora.bench.modes[mode].title }}</strong>
              <small>{{ m.lora.bench.modes[mode].note }}</small>
            </button>
          </div>
        </section>

        <!-- 接續／恢復：選來源 -->
        <section v-if="form.mode !== 'fresh'" class="tb__sec">
          <h3>{{ m.lora.bench.source }}</h3>
          <div class="tb__sources" role="radiogroup" :aria-label="m.lora.bench.source">
            <button v-for="lora in ownLoras" :key="lora.id" class="tb__source" type="button" role="radio" :class="{ 'is-on': form.sourceLora === lora.id }" :aria-checked="form.sourceLora === lora.id" @click="pickSource(lora)">
              <i :style="{ background: tileArt(lora.hue, lora.seed, 'cover') }" />
              <span>
                <strong>{{ lora.name }}</strong>
                <small>{{ lora.type ? m.lora.types[lora.type] : '' }} · {{ m.lora.versions(lora.versions.length) }}</small>
              </span>
            </button>
          </div>

          <div v-if="source" class="tb__chips">
            <button
              v-for="v in [...source.versions].reverse()"
              :key="v.id"
              class="tchip"
              type="button"
              :class="{ 'is-on': form.sourceVersion === v.id }"
              :aria-pressed="form.sourceVersion === v.id"
              @click="form.sourceVersion = v.id"
            >
              <span>{{ v.name }}<em v-if="v.steps">{{ m.lora.version.steps(v.steps) }}</em></span>
            </button>
          </div>

          <template v-if="form.mode === 'resume' && resumeStates.length">
            <h4>{{ m.lora.bench.resumeState }}</h4>
            <div class="tb__chips">
              <button
                v-for="(s, i) in resumeStates"
                :key="s"
                class="tchip"
                type="button"
                :class="{ 'is-on': form.resumeStep === s }"
                :aria-pressed="form.resumeStep === s"
                @click="form.resumeStep = s"
              >
                <span>step {{ s }}<em v-if="i === 0">{{ m.lora.bench.lastState }}</em></span>
              </button>
            </div>
          </template>
        </section>

        <section class="tb__sec">
          <header>
            <h3>{{ m.lora.bench.dataset }}</h3>
            <p>{{ m.lora.bench.datasetNote }}</p>
            <button v-if="!lockedSnapshot" class="btn" type="button" :class="{ 'btn--solid': creating }" :aria-expanded="creating" @click="creating = true">
              <span>
                <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
                {{ m.lora.bench.newSnapshot }}
              </span>
            </button>
          </header>

          <p v-if="lockedSnapshot" class="tb__hint">{{ m.lora.bench.lockedDataset }}</p>

          <!-- 既有的快照；一份都沒有時顯示空狀態，按鈕和標題列的「建立新快照」做同一件事 -->
          <EmptyState v-if="!lockedSnapshot && !datasets.state.snapshots.length" class="tb__nosnap" compact :level="4" :title="et.snapshots.title" :hint="et.snapshots.hint">
            <button class="btn btn--solid" type="button" aria-haspopup="dialog" @click="creating = true"><span>{{ et.snapshots.action }}</span></button>
          </EmptyState>
          <div v-else class="tb__snaps" role="radiogroup" :aria-label="m.lora.bench.dataset">
            <button
              v-for="snap in lockedSnapshot ? [lockedSnapshot] : datasets.state.snapshots"
              :key="snap.id"
              class="tb__snap"
              type="button"
              role="radio"
              :class="{ 'is-on': form.dataset === snap.id }"
              :aria-checked="form.dataset === snap.id"
              :disabled="!!lockedSnapshot"
              @click="form.dataset = snap.id"
            >
              <i class="tb__radio" />
              <span class="tb__snapname">
                <strong>{{ snap.name }}</strong>
                <small>{{ snap.subject }} · {{ day(snap.createdAt) }}</small>
              </span>
              <span class="tb__snapnum">
                <b>{{ snap.train + snap.val }}</b>
                <small>{{ m.lora.bench.trainVal(snap.train, snap.val) }}</small>
              </span>
              <span class="tb__snapflags">
                <em>{{ m.lora.types[snap.kind] }}</em>
                <span v-if="snap.nearDupes">{{ m.lora.bench.nearDupes(snap.nearDupes) }}</span>
                <span v-if="snap.lowRes">{{ m.lora.bench.lowRes(snap.lowRes) }}</span>
              </span>
            </button>
          </div>
        </section>
      </div>

      <!-- ② 參數 -->
      <div v-else-if="step === 1" class="tb__pane">
        <section class="tb__sec">
          <header>
            <h3>{{ m.lora.bench.preset }}</h3>
            <span v-if="!preset" class="tb__custom">{{ m.lora.bench.custom }}</span>
          </header>
          <div class="tb__cards" role="radiogroup" :aria-label="m.lora.bench.preset">
            <button v-for="key in PRESET_KEYS" :key="key" class="tb__card" type="button" role="radio" :class="{ 'is-on': preset === key }" :aria-checked="preset === key" @click="Object.assign(form, PRESETS[key])">
              <strong>{{ m.lora.bench.presets[key].title }}</strong>
              <small>{{ m.lora.bench.presets[key].note }}</small>
              <span class="tb__cardnums">
                <em>{{ PRESETS[key].steps.toLocaleString() }}<i>steps</i></em>
                <em>{{ PRESETS[key].rank }}<i>rank</i></em>
                <em>{{ PRESETS[key].resolution }}<i>px</i></em>
              </span>
            </button>
          </div>
        </section>

        <section v-for="group in GROUPS" :key="group" class="tb__sec">
          <h3>{{ m.lora.bench.groups[group] }}</h3>
          <div class="tb__grid">
            <label v-for="f in FIELDS[group]" :key="f.key" class="tb__field">
              <span>{{ f.label }}<small>{{ f.key === 'epochs' ? m.lora.bench.epochsHint : `${f.min} – ${f.max.toLocaleString()}` }}</small></span>
              <input v-model.number="form[f.key]" type="number" :min="f.min" :max="f.max" :step="f.step" />
            </label>
          </div>
        </section>

        <section class="tb__sec">
          <button class="tb__toggle" type="button" :aria-expanded="showAdvanced" @click="showAdvanced = !showAdvanced">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
            <h3>{{ m.lora.bench.groups.advanced }}</h3>
          </button>
          <div v-if="showAdvanced" class="tb__advanced">
            <div v-for="key in CHOICE_KEYS" :key="key" class="tb__field">
              <span>{{ CHOICE_LABELS[key] }}</span>
              <div class="tb__chips" role="radiogroup" :aria-label="CHOICE_LABELS[key]">
                <button v-for="option in CHOICES[key]" :key="option" class="tchip" type="button" role="radio" :class="{ 'is-on': form[key] === option }" :aria-checked="form[key] === option" @click="form[key] = option">
                  <span>{{ option }}</span>
                </button>
              </div>
            </div>
            <div class="tb__field is-wide">
              <label v-for="key in CACHES" :key="key" class="lform__check">
                <input v-model="form[key]" type="checkbox" />
                <i />
                <span>{{ m.lora.bench.caches[key] }}</span>
              </label>
            </div>
          </div>
        </section>
      </div>

      <!-- ③ 確認送出 -->
      <div v-else class="tb__pane">
        <section class="tb__sec">
          <div class="tb__grid">
            <label class="tb__field">
              <span>{{ m.lora.bench.loraName }}</span>
              <input v-model="form.loraName" type="text" maxlength="60" spellcheck="false" :readonly="form.mode !== 'fresh'" />
            </label>
            <label class="tb__field">
              <span>{{ m.lora.bench.versionName }}</span>
              <input v-model="form.versionName" type="text" maxlength="24" spellcheck="false" :aria-invalid="versionTaken" />
            </label>
            <label class="tb__field is-wide">
              <span>{{ m.lora.bench.samplePrompt }}<small>{{ m.lora.bench.samplePromptHint }}</small></span>
              <textarea v-model="form.samplePrompt" rows="3" maxlength="600" spellcheck="false" :placeholder="snapshot ? `${snapshot.trigger}, 1girl, solo, upper body` : ''" />
            </label>
          </div>
        </section>

        <section class="tb__sec">
          <h3>{{ m.lora.bench.review }}</h3>
          <dl class="tb__review">
            <div v-for="[name, value] in review" :key="name">
              <dt>{{ name }}</dt>
              <dd>{{ typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 7 }) : value }}</dd>
            </div>
            <div v-for="key in CACHES" :key="key" :class="{ 'is-off': !form[key] }">
              <dt>{{ m.lora.bench.caches[key] }}</dt>
              <dd>{{ form[key] ? 'ON' : 'OFF' }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>

    <!-- 右：摘要與送出 -->
    <aside class="tb__summary">
      <h3>{{ m.lora.bench.summary }}</h3>

      <p class="tb__big">
        <b>{{ form.loraName.trim() || '—' }}</b>
        <em>{{ form.versionName.trim() }}</em>
      </p>

      <dl>
        <div>
          <dt>{{ m.lora.bench.mode }}</dt>
          <dd>{{ m.lora.bench.modes[form.mode].title }}</dd>
        </div>
        <div v-if="form.mode !== 'fresh'">
          <dt>{{ m.lora.bench.source }}</dt>
          <dd>
            {{ source && sourceVersion ? `${source.name} ${sourceVersion.name}` : '—' }}
            <small v-if="form.mode === 'resume' && form.resumeStep">step {{ form.resumeStep }}</small>
          </dd>
        </div>
        <div>
          <dt>{{ m.lora.bench.dataset }}</dt>
          <dd>
            {{ snapshot?.name ?? '—' }}
            <small v-if="snapshot">{{ m.lora.bench.trainVal(snapshot.train, snapshot.val) }}</small>
          </dd>
        </div>
        <div>
          <dt>{{ m.lora.facts.base }}</dt>
          <dd>{{ BASE }}</dd>
        </div>
        <div>
          <dt>{{ m.lora.bench.preset }}</dt>
          <dd>{{ preset ? m.lora.bench.presets[preset].title : m.lora.bench.custom }}</dd>
        </div>
      </dl>

      <div class="tb__totals">
        <p>
          <span>{{ m.lora.bench.totalSteps }}</span>
          <b>{{ form.steps.toLocaleString() }}</b>
        </p>
        <p>
          <span>{{ m.lora.bench.estimate }}</span>
          <b>{{ estimate ? clock(estimate) : "—" }}</b>
        </p>
      </div>

      <ul v-if="missing.length" class="tb__missing">
        <li v-for="item in missing" :key="item.text">
          <button type="button" @click="step = item.step">{{ item.text }}</button>
        </li>
      </ul>

      <div class="tb__nav">
        <button class="btn" type="button" :disabled="step === 0" @click="step--"><span>{{ m.lora.bench.prev }}</span></button>
        <button v-if="step < STEP_COUNT - 1" class="btn btn--solid" type="button" @click="step++"><span>{{ m.lora.bench.next }}</span></button>
        <button v-else class="btn btn--solid" type="button" :disabled="missing.length > 0" @click="submit"><span>{{ m.lora.bench.submit }}</span></button>
      </div>
    </aside>

    <!-- 建立新快照：蓋在工作台上面的挑圖畫面 -->
    <SnapshotBuilder v-if="creating" :character="builderCharacter" @close="closeBuilder" @created="onCreated" />
  </div>
</template>

<style>
.tb {
  position: relative;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr) 336px;
  height: 100%;
  min-height: 0;
}

/* ---------- 步驟 ---------- */
.tb__steps {
  padding: 22px 0 22px var(--gutter);
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.tb__steps ol {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tb__steps button {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  padding: 12px 14px 12px 10px;
  border-right: 3px solid transparent;
  text-align: left;
  color: var(--text-2);
  transition:
    background-color 0.2s,
    color 0.2s,
    border-color 0.2s;
}

.tb__steps button:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--text) 5%, transparent);
}

.tb__steps button.is-on {
  border-right-color: var(--accent);
  color: var(--text);
  background: var(--card);
}

/* 步驟編號：斜向方塊 */
.tb__steps b {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 15px;
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.tb__steps b span {
  transform: skewX(10deg);
}

.tb__steps button.is-on b {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.tb__steps button.is-done b {
  border-color: var(--ok);
  color: var(--ok);
}

.tb__steptext {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tb__steptext strong {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
}

.tb__steptext small {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.5;
  text-overflow: ellipsis;
  color: var(--text-3);
  overflow-wrap: anywhere;
}

/* ---------- 內容 ---------- */
.tb__main {
  min-width: 0;
  overflow-y: auto;
}

.tb__pane {
  display: flex;
  flex-direction: column;
  gap: 30px;
  max-width: 900px;
  padding: 26px 30px 56px;
}

.tb__sec > h3,
.tb__sec > header h3,
.tb__toggle h3 {
  font-size: 17px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.tb__sec > h3 {
  margin-bottom: 11px;
}

.tb__sec > header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-bottom: 11px;
}

.tb__sec > header p {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  color: var(--text-3);
}

.tb__sec h4 {
  margin: 14px 0 7px;
  font-size: 13px;
  font-weight: 700;
}

.tb__hint {
  margin-bottom: 10px;
  font-size: 13px;
  color: var(--text-2);
}

.tb__custom {
  padding: 0 9px;
  font-size: 12px;
  line-height: 20px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

/* 可選的卡片：訓練方式、預設組合 */
.tb__cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 8px;
}

.tb__card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 13px 15px 14px;
  border: 1px solid var(--line-strong);
  text-align: left;
  background: var(--card);
  transition:
    border-color 0.2s,
    background-color 0.2s,
    box-shadow 0.2s;
}

.tb__card strong {
  font-size: 15.5px;
  font-weight: 900;
}

.tb__card small {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-2);
}

.tb__card:hover {
  border-color: var(--text-2);
}

.tb__card.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card));
  box-shadow: inset 3px 0 0 var(--accent);
}

.tb__cardnums {
  display: flex;
  gap: 14px;
  margin-top: 8px;
}

.tb__cardnums em {
  font-family: var(--font-display);
  font-size: 16px;
  font-style: normal;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tb__cardnums i {
  margin-left: 3px;
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
  color: var(--text-3);
}

/* 來源 LoRA */
.tb__sources {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.tb__source {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 200px;
  padding: 6px 14px 6px 6px;
  border: 1px solid var(--line-strong);
  text-align: left;
  background: var(--card);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.tb__source i {
  flex: none;
  width: 40px;
  height: 40px;
  transform: skewX(-10deg);
}

.tb__source span {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tb__source strong {
  font-family: var(--font-display);
  font-size: 14px;
}

.tb__source small {
  font-size: 11.5px;
  color: var(--text-3);
}

.tb__source:hover {
  border-color: var(--text-2);
}

.tb__source.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card));
}

.tb__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

/* ---------- 快照清單 ---------- */
.tb__snaps {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* 一份快照都沒有：空狀態框出快照清單的位置 */
.tb__nosnap {
  border: 1px dashed var(--line-strong);
}

.tb__snap {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 14px;
  padding: 11px 16px 11px 14px;
  border: 1px solid var(--line);
  text-align: left;
  background: var(--card);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.tb__snap:hover:not(:disabled) {
  border-color: var(--text-2);
}

.tb__snap:disabled {
  cursor: default;
}

.tb__snap.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--card));
}

.tb__radio {
  grid-row: 1 / span 2;
  width: 16px;
  height: 16px;
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    box-shadow 0.15s;
}

.tb__snap.is-on .tb__radio {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: inset 0 0 0 3px var(--card);
}

.tb__snapname {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tb__snapname strong {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 13.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tb__snapname small,
.tb__snapnum small {
  font-size: 12px;
  color: var(--text-3);
}

.tb__snapnum {
  grid-row: 1 / span 2;
  grid-column: 3;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.tb__snapnum b {
  font-family: var(--font-display);
  font-size: 22px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.tb__snapflags {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 11.5px;
}

.tb__snapflags em {
  font-family: var(--font-display);
  font-style: normal;
  color: var(--text-3);
}

.tb__snapflags span {
  padding: 0 7px;
  border: 1px solid color-mix(in srgb, var(--warn) 60%, transparent);
  line-height: 17px;
  color: var(--warn);
}

.tb .is-wide {
  grid-column: 1 / -1;
}

/* ---------- 欄位 ---------- */
.tb__grid,
.tb__advanced {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 14px 16px;
  /* 標籤換行時，輸入框仍然對齊在同一條線上 */
  align-items: end;
}

.tb__advanced {
  margin-top: 14px;
}

.tb__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.tb__field > span:first-child {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.tb__field small {
  font-size: 11px;
  color: var(--text-3);
}

.tb__field.is-wide:has(.lform__check) {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 10px 26px;
}

.tb input[type='text'],
.tb input[type='number'],
.tb textarea {
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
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

.tb input[type='number'] {
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tb textarea {
  resize: vertical;
  line-height: 1.7;
}

.tb input:focus,
.tb textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.tb input[readonly] {
  border-style: dashed;
  color: var(--text-2);
}

.tb input[aria-invalid='true'] {
  border-color: var(--bad);
}

.tb__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
}

.tb__toggle svg {
  transition: rotate 0.25s var(--ease-out);
}

.tb__toggle[aria-expanded='true'] svg {
  rotate: 90deg;
}

.tb__toggle:hover h3 {
  color: var(--accent);
}

/* 全部設定 */
.tb__review {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 1px;
  margin: 0;
  padding: 1px;
}

.tb__review > div {
  padding: 8px 14px 9px;
  background: var(--card);
  box-shadow: 0 0 0 1px var(--line);
}

.tb__review dt {
  font-size: 11.5px;
  color: var(--text-3);
}

.tb__review dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tb__review .is-off dd {
  color: var(--text-3);
}

/* ---------- 摘要 ---------- */
.tb__summary {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  padding: 24px var(--gutter) 24px 24px;
  overflow-y: auto;
  border-left: 1px solid var(--line-strong);
  background: var(--card);
}

.tb__summary > h3 {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--text-3);
}

.tb__big {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 10px;
  margin-top: -6px;
  font-family: var(--font-display);
}

.tb__big b {
  font-size: 24px;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.tb__big em {
  font-size: 17px;
  font-style: normal;
  font-weight: 700;
  color: var(--accent);
}

.tb__summary dl {
  display: flex;
  flex-direction: column;
  margin: 0;
  border-top: 1px solid var(--line);
}

.tb__summary dl > div {
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}

.tb__summary dt {
  font-size: 11.5px;
  color: var(--text-3);
}

.tb__summary dd {
  display: flex;
  flex-direction: column;
  margin: 0;
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.tb__summary dd small {
  font-size: 12px;
  color: var(--text-2);
}

.tb__totals {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.tb__totals p {
  display: flex;
  flex-direction: column;
}

.tb__totals span {
  font-size: 11.5px;
  color: var(--text-3);
}

.tb__totals b {
  font-family: var(--font-display);
  font-size: 26px;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

/* 還缺什麼：點了跳到該步驟 */
.tb__missing {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tb__missing button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border-left: 2px solid var(--warn);
  font-size: 12.5px;
  text-align: left;
  color: var(--warn);
  background: color-mix(in srgb, var(--warn) 9%, transparent);
  transition: background-color 0.15s;
}

.tb__missing button:hover {
  background: color-mix(in srgb, var(--warn) 18%, transparent);
}

.tb__nav {
  display: flex;
  gap: 8px;
  margin-top: auto;
  padding: 10px 0 0 4px;
}

.tb__nav .btn {
  height: 40px;
}

.tb__nav .btn--solid {
  flex: 1;
  font-size: 14.5px;
}

.tb__nav .btn--solid span {
  justify-content: center;
}

@media (max-width: 1180px) {
  /* 中等寬度：步驟改成橫列放在上方 */
  .tb {
    grid-template-columns: minmax(0, 1fr) 300px;
    grid-template-rows: auto minmax(0, 1fr);
  }

  .tb__steps {
    grid-column: 1 / -1;
    padding: 0 var(--gutter);
    border-right: 0;
    border-bottom: 1px solid var(--line);
    overflow: visible;
  }

  .tb__steps ol {
    flex-direction: row;
  }

  .tb__steps li {
    flex: 1;
    min-width: 0;
  }

  .tb__steps button {
    border-right: 0;
    border-bottom: 3px solid transparent;
  }

  .tb__steps button.is-on {
    border-bottom-color: var(--accent);
  }

  .tb__steptext small {
    white-space: nowrap;
  }
}

@media (max-width: 820px) {
  /* 窄畫面：摘要移到最下面，整頁一起捲動 */
  .tb {
    display: block;
    overflow-y: auto;
  }

  .tb__main,
  .tb__summary {
    overflow: visible;
  }

  .tb__summary {
    border-left: 0;
    border-top: 1px solid var(--line-strong);
  }

  .tb__steptext small {
    display: none;
  }
}
</style>
