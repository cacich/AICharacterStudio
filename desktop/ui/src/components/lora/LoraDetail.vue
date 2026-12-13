<script setup lang="ts">
import '../../shared/controls.css'
import { loraStem } from '../../data/loraNames'
import { splitTags } from '../../data/tags'

import {live} from '../../data/workstation'
import {metadata,rows,desk,row,smallUrl} from '../../data/production'
import { computed, reactive, ref, watch } from 'vue'
import { LORA_BASES, LORA_TYPES, useLorasStore, type Lora, type LoraSample, type LoraType } from '../../data/lorasStore'
import { text as coverText } from '../../i18n/sections/loraCover'
import { text as sourceText } from '../../i18n/sections/loraSource'
import { text as deleteText } from '../../i18n/sections/loraDelete'
import { fieldDraft } from '../../shared/fieldDraft'
import { refreshCatalog, loraMetadata } from '../../data/catalog'
import { useRefsStore } from '../../data/refsStore'
import { messages } from '../../i18n'
import { clock } from '../jobs/format'
import { artwork, tileArt } from '../refs/art'
import ConfirmationDialog from '../ConfirmationDialog.vue'

const props = defineProps<{
  lora: Lora
  /** 進出這一頁時，封面要參與放大轉場 */
  morph: boolean
}>()

const emit = defineEmits<{
  notify: [text: string]
  send: []
  /** 以這個 LoRA 接續訓練 */
  continue: []
  /** 到參考資源看用到這個 LoRA 的作品 */
  refs: []
}>()

const m = messages
const lc = coverText
const { toggleFavorite, setCurrent, generatePreview, setCover, uploadCover } = useLorasStore()

/* ---------- 封面：效果圖之一或上傳的圖；指定後生成新圖不會換掉 ---------- */
const coverInput = ref<HTMLInputElement>()
async function chooseCover(sample: LoraSample | null) {
  try {
    await setCover(props.lora, sample)
    emit('notify', sample ? lc.value.done : lc.value.reset)
  } catch (error) {
    emit('notify', String(error))
  }
}
async function onCoverFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    await uploadCover(props.lora, file)
    emit('notify', lc.value.done)
  } catch (error) {
    emit('notify', String(error))
  }
}
const refs = useRefsStore()

/* ---------- 分頁 ---------- */
type Tab = 'effect' | 'versions' | 'training'
const tab = ref<Tab>('effect')
const tabs = computed<Tab[]>(() => (props.lora.training ? ['effect', 'versions', 'training'] : ['effect', 'versions']))

const current = computed(() => props.lora.versions.find((v) => v.id === props.lora.current) ?? props.lora.versions[0])
const versions = computed(() => [...props.lora.versions].reverse())

/* ---------- 效果 ---------- */
/** 最接近建議強度的那一格 */
function previewImage(i:number){const id=row((props.lora.preview as any)?.jobs?.[i])?.data.result?.[0];return id?'/files/'+id:''}
async function download(file:string,id:string){
 if(id.startsWith('ckpt:')){const [,parent,key]=id.split(':');const registered=await desk('registerCheckpoint',{parent,file:key});const link=document.createElement('a');link.href='/files/'+registered;link.download=file;link.click();return}
 const a=document.createElement('a');a.href='/api/desktop-lora?file='+encodeURIComponent(file);a.download=file.split('/').pop()!;a.click()}
const recommended = computed(() => {
  const list = props.lora.preview?.strengths ?? []
  return list.reduce((best, s) => (Math.abs(s - props.lora.strength) < Math.abs(best - props.lora.strength) ? s : best), list[0] ?? 0)
})

/** 參考資源裡用到這個 LoRA 的作品 */
const usedIn = computed(() => refs.state.arts.filter((art) => art.meta?.loras.some((l) => l.name === props.lora.name)))

async function makePreview() {
  await generatePreview(props.lora)
  emit('notify', m.value.lora.effect.queued)
}

/* ---------- 訓練紀錄 ---------- */
const lossLine = computed(() => {
  const loss = props.lora.training?.loss ?? []
  if (loss.length < 2) return ''
  const max = Math.max(...loss)
  const span = max - Math.min(...loss) || 1
  return loss.map((v, i) => `${((i / (loss.length - 1)) * 100).toFixed(1)},${(6 + ((max - v) / span) * 88).toFixed(1)}`).join(' ')
})

const params = computed<[string, string | number][]>(() => {
  const t = props.lora.training
  if (!t) return []
  return [
    ['Rank', t.rank],
    ['Alpha', t.alpha],
    ['Learning rate', t.learningRate],
    ['Steps', t.steps],
    ['Epochs', t.epochs || '—'],
    ['Batch size', t.batch],
    ['Resolution', t.resolution],
    ['Optimizer', t.optimizer],
    ['Scheduler', t.scheduler],
    ['Precision', t.precision],
  ]
})

/* ---------- 編輯資料 ---------- */
const editing = ref(false)
const draft = reactive({
  name: '',
  own: false,
  author: '',
  source: '',
  license: '',
  type: 'style' as LoraType,
  base: '',
  triggers: '',
  tags: '',
  strength: 0.8,
  clip: 0.8,
  note: '',
})


/* ---------- 刪除：檔案移到資源回收筒，並清掉工作室裡的資料 ---------- */
const ld = deleteText
const askingDelete = ref(false)
const deleting = ref(false)
/** 後端拒絕刪除的原因（任務或角色預設仍在用、自訓 LoRA 等），留在刪除鈕下方直到重試或換頁 */
const deleteError = ref('')
watch(() => props.lora.id, () => {
  askingDelete.value = false
  deleteError.value = ''
})
/** 確認框收起之後才執行（ConfirmationDialog 保證只送出一次） */
async function removeLora() {
  askingDelete.value = false
  const file = current.value?.file
  if (!file || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    if (live) {
      await desk('deleteLora', { id: file })
    } else {
      const state = useLorasStore().state
      state.loras = state.loras.filter((l) => l.id !== props.lora.id)
    }
    // 刪除成功後目錄會自動重新整理，這一頁隨時可能被卸載：先送出回饋並回一覽
    emit('notify', ld.value.done)
    location.hash = '#/lora'
    if (live) await refreshCatalog()
  } catch (error) {
    deleteError.value = String(error instanceof Error ? error.message : error)
  } finally {
    deleting.value = false
  }
}

/* ---------- 從來源網址填入：Civitai／Hugging Face 的公開資訊 ---------- */
interface SourceInfo {
  site: string
  name: string
  author: string
  source: string
  base: string
  baseRaw: string
  type: LoraType | ''
  triggers: string[]
  tags: string[]
  note: string
  license: { kind: 'civitai'; commercial: boolean; derivatives: boolean; noCredit: boolean } | { kind: 'text'; text: string }
}
const ls = sourceText
const fetchingSource = ref(false)
const isUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim())
function licenseText(info: SourceInfo['license']) {
  if (info.kind === 'text') return info.text
  const t = ls.value.license
  return [info.commercial ? t.commercial : t.noCommercial, info.derivatives ? t.derivatives : t.noDerivatives, info.noCredit ? t.noCredit : t.credit].join('・')
}
async function fillFromSource() {
  const url = draft.source.trim()
  if (!isUrl(url) || fetchingSource.value) return
  fetchingSource.value = true
  try {
    const info: SourceInfo = live
      ? await desk('loraSourceInfo', { url, file: current.value?.file ?? '' }) as SourceInfo
      : { site: 'Civitai', name: 'demo character lora', author: 'demo_author', source: url, base: 'Krea 2', baseRaw: 'Krea 2', type: 'character', triggers: ['demo_trigger'], tags: ['character', 'demo'], note: '預覽模式的示意資料', license: { kind: 'civitai', commercial: true, derivatives: true, noCredit: false } }
    let n = 0
    const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => {
      if (value === '' || value === draft[key]) return
      draft[key] = value
      n++
    }
    // 名稱還是檔名（或空白）才換成來源上的名稱，自己改過的保留
    const fileName = loraStem(current.value?.file ?? '')
    if (!draft.name.trim() || draft.name.trim() === fileName || draft.name.trim() === props.lora.name) set('name', info.name)
    set('author', info.author)
    set('license', licenseText(info.license))
    set('source', info.source)
    if (info.type) set('type', info.type)
    if (info.base && LORA_BASES.includes(info.base)) set('base', info.base)
    if (info.triggers.length) set('triggers', info.triggers.join(', '))
    if (info.tags.length) set('tags', info.tags.join(', '))
    if (info.note && !draft.note.trim()) set('note', info.note)
    emit('notify', n ? ls.value.done(info.site, n) : ls.value.nothing)
    if (!info.base && info.baseRaw) emit('notify', ls.value.unknownBase(info.baseRaw))
  } catch (error) {
    emit('notify', String(error instanceof Error ? error.message : error))
  } finally {
    fetchingSource.value = false
  }
}
/** 在來源欄貼上網址就直接讀取 */
function onSourcePaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text') ?? ''
  if (!isUrl(text)) return
  e.preventDefault()
  draft.source = text.trim()
  void fillFromSource()
}

const editFields=fieldDraft()
function editValues(l:Lora) {
  return {
    name: l.name,
    own: l.own,
    author: l.author ?? '',
    source: l.source,
    license: l.license,
    type: l.type ?? 'style',
    base: l.base || LORA_BASES[0],
    triggers: l.triggers.join(', '),
    tags: l.tags.join(', '),
    strength: l.strength,
    clip: l.clip,
    note: l.note,
  }
}
function syncEdit(reset=false) {
  const fresh=editValues(props.lora)
  const clean=editFields.update(draft,fresh,loraMetadata(decodeURIComponent(props.lora.id)),reset)
  Object.assign(draft,clean)
}
watch(()=>props.lora,()=>{ if(editing.value) syncEdit() })
function startEdit() {
  syncEdit(true)
  editing.value = true
}

async function saveEdit() {
  const l = props.lora
  if(live){
    const {fields,expectedFields}=editFields.patch(draft)
    const patch:Record<string,any> = l.organized ? fields : {...draft}
    for(const key of ['name','author','source','license','note']) if(key in patch) patch[key]=String(patch[key]).trim()
    for(const key of ['tags','triggers']) if(key in patch) patch[key]=splitTags(patch[key])
    for(const key of ['strength','clip']) if(key in patch) patch[key]=Number(patch[key])
    if (!l.organized) {
      const current=loraMetadata(decodeURIComponent(l.id))
      for (const key of [...Object.keys(patch),'organized']) if (!(key in expectedFields)) expectedFields[key]=current[key] ?? null
    }
    if (!l.organized || 'base' in patch) patch.organized=true
    await metadata('lora',decodeURIComponent(l.id),patch,{expectedFields,character:rows.value.find(r=>r.kind==='character')?.id})
  }
  l.name = draft.name.trim() || l.name
  l.own = draft.own
  l.author = draft.own ? null : draft.author.trim() || null
  l.source = draft.source.trim()
  l.license = draft.license.trim()
  l.type = draft.type
  l.base = draft.base
  l.triggers = splitTags(draft.triggers)
  l.tags = splitTags(draft.tags)
  l.strength = Number(draft.strength) || 0
  l.clip = Number(draft.clip) || 0
  l.note = draft.note.trim()
  if (!l.organized) {
    l.organized = true
    l.hue = Math.floor(Math.random() * 360)
    l.seed = Math.floor(Math.random() * 1000)
  }
  editing.value = false
  emit('notify', m.value.lora.edit.saved)
}

// 還沒整理的檔案：一進來就是填資料的畫面
watch(
  () => props.lora.id,
  () => {
    tab.value = 'effect'
    if (props.lora.organized) editing.value = false
    else startEdit()
  },
  { immediate: true },
)

/** 收起編輯表單；有收起就回傳 true（外層按 Esc 時先呼叫） */
function dismiss() {
  if (!editing.value || !props.lora.organized) return false
  editing.value = false
  return true
}

defineExpose({ dismiss })

/* ---------- 小工具 ---------- */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    /* 原型：剪貼簿不可用時仍顯示回饋 */
  }
  emit('notify', m.value.lora.copied)
}

function day(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <div class="ld">
    <!-- 左側：這個 LoRA 是什麼 -->
    <aside class="ld__side">
      <button type="button" :aria-label="lora.name" :disabled="!lora.organized" :data-image-zoom="lora.organized ? '' : undefined" class="ld__cover" :class="{ 'is-empty': !lora.organized }" :style="morph ? 'view-transition-name: lora-cover' : undefined">
        <i v-if="lora.organized" :style="{ background: artwork(lora.hue, lora.seed, 'cover') }" />
      </button>
      <p v-if="lora.organized" class="ld__coverset" :title="lc.hint">
        <button class="ld__textbtn" type="button" @click="coverInput?.click()">{{ lc.upload }}</button>
        <button v-if="lora.cover" class="ld__textbtn" type="button" @click="chooseCover(null)">{{ lc.auto }}</button>
        <input ref="coverInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="onCoverFile" />
      </p>

      <div class="ld__id">
        <p class="ld__badges">
          <b v-if="lora.own" class="is-own">{{ m.lora.own }}</b>
          <span v-if="lora.type">{{ m.lora.types[lora.type] }}</span>
          <span v-if="lora.base" class="is-line">{{ lora.base }}</span>
          <span v-if="!lora.organized" class="is-warn">{{ m.lora.unsorted }}</span>
        </p>
        <h2>{{ lora.name }}</h2>
        <p v-if="lora.organized" class="ld__by">
          <template v-if="lora.own">{{ m.lora.versions(lora.versions.length) }}</template>
          <template v-else>{{ m.lora.facts.author }}：{{ lora.author ?? '—' }}</template>
          <i />{{ m.lora.uses(lora.uses) }}
        </p>
      </div>

      <div v-if="lora.organized" class="ld__actions">
        <button class="btn btn--solid" type="button" @click="emit('send')">
          <span>
            {{ m.lora.actions.send }}
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
          </span>
        </button>
        <button
          class="btn ld__fav"
          type="button"
          :class="{ 'is-on': lora.favorite }"
          :aria-pressed="lora.favorite"
          :aria-label="lora.favorite ? m.lora.removeFav : m.lora.addFav"
          :title="lora.favorite ? m.lora.removeFav : m.lora.addFav"
          @click="toggleFavorite(lora)"
        >
          <span>
            <svg viewBox="0 0 14 14" width="13" height="13" :fill="lora.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
              <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
            </svg>
          </span>
        </button>
        <button class="btn" type="button" :aria-pressed="editing" @click="editing ? (editing = false) : startEdit()">
          <span>{{ m.lora.actions.edit }}</span>
        </button>
        <button v-if="lora.own" class="btn" type="button" @click="emit('continue')">
          <span>{{ m.lora.actions.continue }}</span>
        </button>
      </div>

      <template v-if="lora.organized">
        <section class="ld__block">
          <h3>{{ m.lora.triggers }}</h3>
          <p v-if="lora.triggers.length" class="ld__triggers">
            <button v-for="t in lora.triggers" :key="t" class="chip chip--on" type="button" :title="m.refs.copy" @click="copy(t)">{{ t }}</button>
          </p>
          <p v-else class="ld__muted">{{ m.lora.noTrigger }}</p>
        </section>

        <section class="ld__block">
          <h3>{{ m.lora.strength }}<small>{{ m.lora.strengthParts }}</small></h3>
          <div class="ld__strength">
            <b>{{ lora.strength.toFixed(2) }}</b>
            <span class="ld__bars">
              <i :style="{ '--v': Math.abs(lora.strength) / 1.2 }" />
              <i :style="{ '--v': Math.abs(lora.clip) / 1.2 }" />
            </span>
            <em>/ {{ lora.clip.toFixed(2) }}</em>
          </div>
        </section>

        <dl class="ld__facts">
          <div v-if="!lora.own && lora.source">
            <dt>{{ m.lora.facts.source }}</dt>
            <dd><a :href="lora.source" target="_blank" rel="noreferrer">{{ lora.source.replace(/^https?:\/\//, '') }}</a></dd>
          </div>
          <div v-if="lora.license">
            <dt>{{ m.lora.facts.license }}</dt>
            <dd>{{ lora.license }}</dd>
          </div>
          <div>
            <dt>{{ m.lora.facts.file }}</dt>
            <dd :title="current.file">{{ current.file }}</dd>
          </div>
          <div>
            <dt>{{ m.lora.facts.size }}</dt>
            <dd>{{ current.size }} MB</dd>
          </div>
          <div>
            <dt>{{ m.lora.facts.hash }}</dt>
            <dd>{{ current.hash }}</dd>
          </div>
        </dl>

        <section v-if="lora.tags.length" class="ld__block">
          <h3>{{ m.lora.facts.tags }}</h3>
          <p class="ld__triggers">
            <span v-for="tag in lora.tags" :key="tag" class="chip">{{ tag }}</span>
          </p>
        </section>

        <section v-if="lora.note" class="ld__block">
          <h3>{{ m.lora.facts.note }}</h3>
          <p class="ld__note">{{ lora.note }}</p>
        </section>
      </template>

      <dl v-else class="ld__facts">
        <div>
          <dt>{{ m.lora.facts.file }}</dt>
          <dd :title="current.file">{{ current.file }}</dd>
        </div>
        <div>
          <dt>{{ m.lora.facts.size }}</dt>
          <dd>{{ current.size }} MB</dd>
        </div>
        <div>
          <dt>{{ m.lora.facts.hash }}</dt>
          <dd>{{ current.hash }}</dd>
        </div>
      </dl>

      <!-- 自己訓練的 LoRA 不從這裡刪。被拒絕時原因留在按鈕下方，可直接再按一次重試 -->
      <div v-if="!lora.own" class="ld__delete">
        <button class="ld__textbtn is-danger" type="button" :disabled="deleting" @click="askingDelete = true">{{ deleting ? ld.working : ld.open }}</button>
        <p v-if="deleteError" class="ld__delerr" role="alert">{{ deleteError }}</p>
      </div>
    </aside>

    <ConfirmationDialog v-if="askingDelete" class="ldx" :title="ld.title" :cancel-label="ld.no" :confirm-label="ld.yes" danger
      @cancel="askingDelete = false" @confirm="removeLora">
      <h3>{{ ld.title }}</h3>
      <p class="ldx__file">{{ current.file }}</p>
      <p>{{ ld.note }}</p>
    </ConfirmationDialog>

    <!-- 右側：編輯資料，或效果／版本／訓練紀錄 -->
    <div class="ld__main">
      <form v-if="editing" class="lform" @submit.prevent="saveEdit">
        <h3 class="lform__title">{{ m.lora.edit.title }}</h3>

        <label class="lform__field is-wide">
          <span>{{ m.lora.edit.name }}</span>
          <input v-model="draft.name" type="text" maxlength="80" required />
        </label>

        <label class="lform__check is-wide">
          <input v-model="draft.own" type="checkbox" />
          <i />
          <span>{{ m.lora.edit.own }}</span>
        </label>

        <template v-if="!draft.own">
          <div class="lform__field is-wide">
            <span>{{ m.lora.edit.source }}</span>
            <div class="lform__source">
              <input v-model="draft.source" type="url" maxlength="200" placeholder="https://" :title="ls.hint" :aria-label="m.lora.edit.source" @paste="onSourcePaste" @keydown.enter.prevent="fillFromSource" />
              <button class="btn" type="button" :disabled="!isUrl(draft.source) || fetchingSource" :title="ls.hint" @click="fillFromSource"><span>{{ fetchingSource ? ls.filling : ls.fill }}</span></button>
            </div>
            <small class="lform__hint">{{ ls.hint }}</small>
          </div>
          <label class="lform__field">
            <span>{{ m.lora.edit.author }}</span>
            <input v-model="draft.author" type="text" maxlength="60" />
          </label>
          <label class="lform__field">
            <span>{{ m.lora.edit.license }}</span>
            <input v-model="draft.license" type="text" maxlength="60" />
          </label>
        </template>

        <div class="lform__field is-wide">
          <span>{{ m.lora.edit.type }}</span>
          <div class="lform__chips" role="radiogroup" :aria-label="m.lora.edit.type">
            <button v-for="type in LORA_TYPES" :key="type" class="tchip" type="button" role="radio" :class="{ 'is-on': draft.type === type }" :aria-checked="draft.type === type" @click="draft.type = type">
              <span>{{ m.lora.types[type] }}</span>
            </button>
          </div>
        </div>

        <div class="lform__field is-wide">
          <span>{{ m.lora.edit.base }}</span>
          <div class="lform__chips" role="radiogroup" :aria-label="m.lora.edit.base">
            <button v-for="base in LORA_BASES" :key="base" class="tchip" type="button" role="radio" :class="{ 'is-on': draft.base === base }" :aria-checked="draft.base === base" @click="draft.base = base">
              <span>{{ base }}</span>
            </button>
          </div>
        </div>

        <label class="lform__field is-wide">
          <span>{{ m.lora.edit.triggers }}<small>{{ m.lora.edit.listHint }}</small></span>
          <input v-model="draft.triggers" type="text" maxlength="200" spellcheck="false" />
        </label>

        <label class="lform__field">
          <span>{{ m.lora.strength }}<small>{{ m.lora.strengthParts }}</small></span>
          <span class="lform__pair">
            <input v-model.number="draft.strength" type="number" :min="lora.strengthRange?.[0] ?? -3" :max="lora.strengthRange?.[1] ?? 3" step="0.05" />
            <input v-model.number="draft.clip" type="number" min="-3" max="3" step="0.05" />
          </span>
        </label>

        <label class="lform__field">
          <span>{{ m.lora.edit.tags }}<small>{{ m.lora.edit.listHint }}</small></span>
          <input v-model="draft.tags" type="text" maxlength="200" />
        </label>

        <label class="lform__field is-wide">
          <span>{{ m.lora.edit.note }}</span>
          <textarea v-model="draft.note" rows="3" maxlength="400" />
        </label>

        <div class="lform__actions is-wide">
          <button class="btn btn--solid" type="submit"><span>{{ m.lora.edit.save }}</span></button>
          <button v-if="lora.organized" class="btn" type="button" @click="editing = false"><span>{{ m.lora.edit.cancel }}</span></button>
        </div>
      </form>

      <template v-else>
        <div class="rtabs ld__tabs" role="tablist">
          <button v-for="key in tabs" :key="key" type="button" role="tab" :aria-selected="tab === key" :class="{ 'is-on': tab === key }" @click="tab = key">
            <span>{{ m.lora.tabs[key] }}</span>
          </button>
        </div>

        <!-- 效果 -->
        <div v-if="tab === 'effect'" class="ld__pane">
          <section v-if="lora.preview" class="ld__sec">
            <header>
              <h3>{{ m.lora.effect.strengthTitle }}</h3>
              <p>{{ m.lora.effect.strengthNote }}</p>
              <button class="ld__textbtn" type="button" @click="makePreview">{{ m.lora.effect.regenerate }}</button>
            </header>
            <div class="ld__strip" data-image-gallery>
              <figure v-for="(s,index) in lora.preview.strengths" :key="s" :class="{ 'is-rec': s === recommended }">
                <button type="button" :aria-label="lora.name + ' · ' + s" :disabled="!previewImage(index)" :data-image-zoom="previewImage(index) ? '' : undefined" class="ld__shot">
                  <!-- 示意：強度越高，疊上去的畫面越明顯 -->
                  <img v-if="live && previewImage(index)" :src="smallUrl(previewImage(index))" loading="lazy" decoding="async" alt="" style="width:100%;height:100%;object-fit:contain" /><span v-else-if="live">{{ row((lora.preview as any).jobs?.[index])?.status }}</span>
                  <i v-if="!live" :style="{ background: artwork((lora.hue + 150) % 360, lora.preview.seed % 997) }" />
                  <i v-if="!live" :style="{ background: artwork(lora.hue, lora.seed), opacity: Math.min(1, s / 1.1) }" />
                </button>
                <figcaption>
                  <b>{{ s === 0 ? m.lora.effect.off : s.toFixed(1) }}</b>
                  <span v-if="s === recommended">{{ m.lora.effect.recommended }}</span>
                </figcaption>
              </figure>
            </div>
            <p class="ld__prompt">
              <span>seed {{ lora.preview.seed }}</span>
              {{ lora.preview.prompt }}
            </p>
          </section>

          <section v-else class="ld__empty">
            <h3>{{ m.lora.effect.emptyTitle }}</h3>
            <p>{{ m.lora.effect.emptyHint }}</p>
            <button class="btn btn--solid" type="button" @click="makePreview"><span>{{ m.lora.effect.generate }}</span></button>
          </section>

          <section v-if="lora.samples.length" class="ld__sec">
            <header>
              <h3>{{ m.lora.effect.samplesTitle }}</h3>
              <p>{{ lora.samples.length }}</p>
            </header>
            <div class="ld__shots" data-image-gallery>
              <figure v-for="sample in lora.samples" :key="sample.id" class="ld__sample" :class="{ 'is-cover': lora.cover === sample.id }" :style="{ '--ar': sample.width / sample.height }">
                <button data-image-zoom type="button" class="ld__shotzoom" :aria-label="sample.prompt || lc.current">
                  <i :style="{ background: tileArt(sample.hue, sample.seed) }" />
                </button>
                <span class="sample-strength">{{ sample.strength.toFixed(2) }}</span>
                <b v-if="lora.cover === sample.id" class="ld__coverbadge">{{ lc.current }}</b>
                <button v-else type="button" class="ld__setcover" @click="chooseCover(sample)">{{ lc.set }}</button>
              </figure>
            </div>
          </section>

          <section v-if="usedIn.length" class="ld__sec">
            <header>
              <h3>{{ m.lora.effect.usedTitle }}</h3>
              <button class="ld__textbtn" type="button" @click="emit('refs')">{{ m.lora.effect.viewInRefs(usedIn.length) }}</button>
            </header>
            <div class="ld__shots" data-image-gallery>
              <button v-for="art in usedIn.slice(0, 10)" :key="art.id" type="button" :style="{ '--ar': art.width / art.height }" :aria-label="art.file" :title="art.file" data-image-zoom>
                <i :style="{ background: tileArt(art.hue, art.seed) }" />
              </button>
            </div>
          </section>
        </div>

        <!-- 版本 -->
        <div v-else-if="tab === 'versions'" class="ld__pane">
          <ol class="ld__versions">
            <li v-for="v in versions" :key="v.id" :class="{ 'is-current': v.id === lora.current }">
              <div class="ld__vname">
                <b>{{ v.name }}</b>
                <span v-if="v.id === lora.current" class="is-current">{{ m.lora.version.current }}</span>
                <span v-if="v.checkpoint">{{ m.lora.version.checkpoint }}</span>
              </div>
              <p class="ld__vmeta">
                <span>{{ day(v.createdAt) }}</span>
                <span v-if="v.steps">{{ m.lora.version.steps(v.steps) }}</span>
                <span>{{ v.size }} MB</span>
                <span>{{ v.hash }}</span>
              </p>
              <p class="ld__vfile">{{ v.file }} <button v-if="live && !v.id.startsWith('ckpt:')" class="btn" @click="desk('loraFile',{id:v.file,reveal:true})">開啟檔案位置</button></p>
              <p v-if="v.note" class="ld__vnote">{{ v.note }}</p>
              <div class="ld__vbtns">
                <button v-if="v.id !== lora.current" class="btn" type="button" @click="setCurrent(lora, v.id)"><span>{{ m.lora.version.setCurrent }}</span></button>
                <button class="btn" type="button" @click="live?download(v.file,v.id):emit('notify', m.lora.version.downloading)"><span>{{ m.lora.version.download }}</span></button>
              </div>
            </li>
          </ol>
        </div>

        <!-- 訓練紀錄 -->
        <div v-else-if="lora.training" class="ld__pane">
          <dl class="ld__tiles">
            <div class="is-wide">
              <dt>{{ m.lora.training.dataset }}</dt>
              <dd>{{ lora.training.dataset }}</dd>
              <small>{{ m.lora.training.images(lora.training.trainImages, lora.training.valImages) }}</small>
            </div>
            <div>
              <dt>{{ m.lora.training.duration }}</dt>
              <dd>{{ clock(lora.training.duration) }}</dd>
            </div>
            <div>
              <dt>{{ m.lora.training.finalLoss }}</dt>
              <dd>{{ lora.training.loss.length ? lora.training.loss[lora.training.loss.length - 1].toFixed(4) : '—' }}</dd>
            </div>
          </dl>

          <section class="ld__sec">
            <header>
              <h3>{{ m.lora.training.loss }}</h3>
              <a class="ld__textbtn" href="#/jobs">{{ m.lora.training.viewJobs }}</a>
            </header>
            <div class="ld__chart">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 25h100M0 50h100M0 75h100" />
                <polyline :points="lossLine" />
              </svg>
            </div>
          </section>

          <section class="ld__sec">
            <header>
              <h3>{{ m.lora.training.params }}</h3>
            </header>
            <dl class="ld__params">
              <div v-for="[name, value] in params" :key="name">
                <dt>{{ name }}</dt>
                <dd>{{ value }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </template>
    </div>
  </div>
</template>

<style>
.ld {
  display: grid;
  grid-template-columns: minmax(300px, 372px) minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}

/* ---------- 左側 ---------- */
.ld__side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 0 0 32px;
  overflow-y: auto;
  border-right: 1px solid var(--line-strong);
  background: var(--card);
}

.ld__side > * {
  flex: none;
}

.ld__side > :not(.ld__cover) {
  margin: 0 22px 0 var(--gutter);
}

.ld__cover {
  display: block;
  width: 100%;
  position: relative;
  aspect-ratio: 5 / 3.6;
  overflow: hidden;
  background: color-mix(in srgb, var(--text) 6%, transparent);
  clip-path: polygon(0 0, 100% 0, 100% 88%, 0 100%);
}

.ld__cover.is-empty {
  aspect-ratio: 5 / 1.6;
  background: repeating-linear-gradient(-45deg, transparent 0 9px, var(--line) 9px 10px);
}

.ld__cover i {
  position: absolute;
  inset: 0;
}

.ld__id {
  margin-top: -6px !important;
}

.ld__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 7px;
  padding-left: 3px;
}

.ld__badges > * {
  padding: 0 9px;
  font-size: 12px;
  font-weight: 400;
  line-height: 21px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 10%, transparent);
  transform: skewX(-10deg);
}

.ld__badges .is-own {
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.ld__badges .is-line {
  font-family: var(--font-display);
  background: none;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}

.ld__badges .is-warn {
  color: #1c1300;
  background: #f2b84b;
}

.ld__id h2 {
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.ld__by {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  margin-top: 5px;
  font-size: 13px;
  color: var(--text-2);
}

.ld__by i {
  width: 1px;
  height: 11px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.ld__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  padding-left: 4px;
}

.ld__fav {
  padding: 0 11px;
}

.ld__fav.is-on {
  border-color: #d9a400;
  color: #d9a400;
}

.ld__block h3,
.ld__sec h3 {
  font-size: 13px;
  font-weight: 700;
}

.ld__block h3 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}

.ld__block h3 small,
.lform__field small {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--text-3);
}

.ld__triggers {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.ld__triggers button.chip {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
}

.ld__muted {
  font-size: 13px;
  color: var(--text-3);
}

.ld__strength {
  display: flex;
  align-items: center;
  gap: 12px;
  font-family: var(--font-display);
  font-variant-numeric: tabular-nums;
}

.ld__strength b {
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
  color: var(--accent);
}

.ld__strength em {
  font-size: 15px;
  font-style: normal;
  font-weight: 600;
  color: var(--text-2);
}

/* 兩條強度：上面是模型，下面是 CLIP */
.ld__bars {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 150px;
  transform: skewX(-10deg);
}

.ld__bars i {
  height: 6px;
  background: linear-gradient(to right, var(--accent) calc(var(--v) * 100%), var(--line) 0);
}

.ld__bars i + i {
  opacity: 0.55;
}

.ld__facts {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line);
}

.ld__facts > div {
  display: flex;
  align-items: baseline;
  gap: 14px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}

.ld__facts dt {
  flex: none;
  width: 64px;
  font-size: 12px;
  color: var(--text-3);
}

.ld__facts dd {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld__facts a {
  border-bottom: 1px dashed var(--line-strong);
  transition:
    color 0.15s,
    border-color 0.15s;
}

.ld__facts a:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.ld__note {
  padding: 9px 12px;
  border-left: 2px solid var(--accent);
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-2);
  background: var(--card-hover);
}

/* ---------- 右側 ---------- */
.ld__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.ld__tabs {
  position: sticky;
  top: 0;
  z-index: 2;
  margin-top: 0;
  padding: 16px var(--gutter) 0 30px;
  background: color-mix(in srgb, var(--bg-raise) 90%, transparent);
  backdrop-filter: blur(10px);
}

.ld__pane {
  display: flex;
  flex-direction: column;
  gap: 30px;
  padding: 24px var(--gutter) 48px 30px;
}

.ld__sec > header {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 11px;
}

.ld__sec > header h3 {
  font-size: 17px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.ld__sec > header p {
  min-width: 0;
  font-size: 12.5px;
  color: var(--text-3);
}

.ld__textbtn {
  margin-left: auto;
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  transition: border-color 0.15s;
}

.ld__textbtn:hover {
  border-color: var(--accent);
}

/* 強度對照 */
.ld__strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.ld__strip figure {
  margin: 0;
}

.ld__shot {
  display: block;
  width: 100%;
  position: relative;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  outline: 0 solid var(--accent);
  background: var(--card);
}

.ld__shot i {
  position: absolute;
  inset: 0;
}

.ld__strip .is-rec .ld__shot {
  outline-width: 3px;
}

.ld__strip figcaption {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 7px;
  font-size: 12px;
}

.ld__strip figcaption b {
  font-family: var(--font-display);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.ld__strip figcaption span {
  padding: 0 8px;
  font-weight: 700;
  line-height: 19px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.ld__prompt {
  margin-top: 12px;
  padding: 9px 12px;
  border-left: 2px solid var(--line-strong);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-2);
  background: var(--card);
  overflow-wrap: anywhere;
}

.ld__prompt span {
  margin-right: 10px;
  color: var(--text-3);
}

/* 範例圖：等高排成一列列 */
.ld__shots {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ld__shots > * {
  position: relative;
  flex: none;
  width: calc(168px * var(--ar));
  height: 168px;
  margin: 0;
  overflow: hidden;
  background: var(--card);
}

.ld__shots i {
  position: absolute;
  inset: 0;
  transition: scale 0.5s var(--ease-out);
}

.ld__shots button:hover i {
  scale: 1.05;
}

.ld__shotzoom {
  position: absolute;
  inset: 0;
  padding: 0;
}

.ld__sample.is-cover {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* 設為封面：滑過效果圖才出現；目前的封面標一個主色標籤 */
.ld__setcover,
.ld__coverbadge {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 1;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
  transform: skewX(-10deg);
}

.ld__setcover {
  color: #fff;
  background: rgba(8, 8, 12, 0.62);
  opacity: 0;
  transition: opacity 0.15s, background-color 0.15s;
}

.ld__sample:hover .ld__setcover,
.ld__setcover:focus-visible {
  opacity: 1;
}

.ld__setcover:hover {
  color: var(--on-accent);
  background: var(--accent);
}

.ld__coverbadge {
  color: var(--on-accent);
  background: var(--accent);
}

.lform__source {
  display: flex;
  gap: 8px;
}

.lform__source input {
  flex: 1;
  min-width: 0;
}

.lform__hint {
  font-size: 11.5px;
  color: var(--text-3);
}

.ld__delete {
  display: grid;
  gap: 8px;
  margin-top: 18px !important;
  margin-bottom: 24px !important;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

/* 被拒絕的原因（可能附上仍在使用的角色清單）：留在畫面上，不像提示訊息一閃即逝 */
.ld__delerr {
  padding: 7px 11px;
  border-left: 2px solid var(--bad);
  font-size: 12.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  color: var(--text);
  background: color-mix(in srgb, var(--bad) 10%, transparent);
}

.ld__textbtn.is-danger {
  justify-self: start;
  margin-left: 0;
  color: color-mix(in srgb, var(--bad) 85%, var(--text));
  border-color: color-mix(in srgb, var(--bad) 45%, transparent);
}

.ld__textbtn:disabled {
  opacity: 0.6;
  cursor: default;
}

/* 刪除確認：框與按鈕由 ConfirmationDialog 負責 */
.ldx h3 {
  font-size: 19px;
  font-weight: 900;
}

.ldx p {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--text-2);
}

.ldx p.ldx__file {
  margin-top: 10px;
  padding: 6px 10px;
  border-left: 2px solid var(--bad);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
  color: var(--text);
  background: var(--card);
  overflow-wrap: anywhere;
}

.ld__coverset {
  display: flex;
  justify-content: flex-end;
  gap: 14px;
  margin-top: 6px !important;
}

.ld__coverset .ld__textbtn {
  margin-left: 0;
}

.ld__shots .sample-strength {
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

.ld__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 22px 24px;
  border: 1px dashed var(--line-strong);
}

.ld__empty h3 {
  font-size: 17px;
  font-weight: 900;
}

.ld__empty p {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--text-2);
}

/* ---------- 版本 ---------- */
.ld__versions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ld__versions li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 3px 18px;
  padding: 13px 16px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  background: var(--card);
}

.ld__versions li.is-current {
  border-left-color: var(--accent);
  background: var(--card-hover);
}

.ld__vname {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ld__vname b {
  font-family: var(--font-display);
  font-size: 18px;
}

.ld__vname span {
  padding: 0 8px;
  border: 1px solid var(--line-strong);
  font-size: 11.5px;
  line-height: 18px;
  color: var(--text-2);
}

.ld__vname span.is-current {
  border-color: var(--accent);
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.ld__vmeta {
  grid-column: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.ld__vfile {
  grid-column: 1;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.ld__vnote {
  grid-column: 1;
  margin-top: 3px;
  font-size: 13px;
  color: var(--text-2);
}

.ld__vbtns {
  grid-column: 2;
  grid-row: 1 / span 4;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
}

/* ---------- 訓練紀錄 ---------- */
.ld__tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1px;
  margin: 0;
  border: 1px solid var(--line);
  background: var(--line);
}

.ld__tiles > div {
  padding: 12px 16px;
  background: var(--card);
}

.ld__tiles > div.is-wide {
  grid-column: span 2;
}

.ld__tiles dt,
.ld__params dt {
  font-size: 12px;
  color: var(--text-3);
}

.ld__tiles dd {
  margin: 0;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld__tiles small {
  font-size: 12px;
  color: var(--text-2);
}

.ld__chart {
  height: 200px;
  padding: 10px;
  border: 1px solid var(--line);
  background: var(--card);
}

.ld__chart svg {
  display: block;
  width: 100%;
  height: 100%;
}

.ld__chart path {
  stroke: var(--line);
  vector-effect: non-scaling-stroke;
}

.ld__chart polyline {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.ld__params {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 1px;
  margin: 0;
  padding: 1px;
}

/* 每格自己畫框線，最後一列沒排滿也不會露出底色 */
.ld__params > div {
  padding: 8px 14px 9px;
  background: var(--card);
  box-shadow: 0 0 0 1px var(--line);
}

.ld__params dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* ---------- 編輯資料 ---------- */
.lform {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 18px;
  max-width: 760px;
  padding: 26px var(--gutter) 48px 30px;
}

.lform .is-wide {
  grid-column: 1 / -1;
}

.lform__title {
  grid-column: 1 / -1;
  font-size: 20px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.lform__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.lform__field > span:first-child {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.lform input[type='text'],
.lform input[type='url'],
.lform input[type='number'],
.lform textarea {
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

.lform textarea {
  resize: vertical;
  line-height: 1.7;
}

.lform input:focus,
.lform textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.lform__pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.lform__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.lform__actions {
  display: flex;
  gap: 8px;
  padding: 4px 0 0 4px;
}

@media (max-width: 860px) {
  /* 窄畫面：上下排列，整頁一起捲動 */
  .ld {
    display: block;
    overflow-y: auto;
  }

  .ld__side {
    overflow: visible;
    border-right: 0;
    border-bottom: 1px solid var(--line-strong);
  }

  .ld__main {
    overflow: visible;
  }

  /* 封面不要佔掉整個畫面 */
  .ld__cover,
  .ld__cover.is-empty {
    aspect-ratio: auto;
    height: 200px;
  }

  .ld__cover.is-empty {
    height: 90px;
  }

  .ld__tabs {
    position: static;
  }
}
</style>
