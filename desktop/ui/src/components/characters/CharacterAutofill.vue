<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { uploadChatImage } from '../../data/chatAttachment'
import { APPEARANCE_KEYS, type AppearanceKey } from '../../data/charactersStore'
import { useGenerateStore, type SlotImage } from '../../data/generateStore'
import { useCharactersStore } from '../../data/charactersStore'
import AssistantOptions, { assistantConfig, defaultChoice } from './AssistantOptions.vue'
import UiSelect from '../../../../../frontend/src/components/UiSelect.vue'
import { desk } from '../../data/production'
import { live } from '../../data/workstation'
import { text as t } from '../../i18n/sections/characters'
import { closeDialog } from '../../composables/motion'
import { notifyTask } from '../../data/taskNotify'
import { text as nt } from '../../i18n/sections/notify'

/**
 * AI 填寫：上傳角色圖、填作品與角色名稱，交給助手整理 Trigger、標籤、核心／負向 Prompt 與外觀細節。
 * 結果先在視窗裡預覽，按「填入表單」才寫進草稿，仍要按「儲存角色」才會存檔。
 */
export interface CharacterProfile {
  trigger: string
  tags: string[]
  core: string
  negative: string
  appearance: Record<AppearanceKey, string>
  note: string
}
export type FillMode = 'blank' | 'all'

const props = defineProps<{
  game: string
  name: string
  /** 表單目前的內容：只填空白欄位時判斷哪些會被填入，也一併給助手參考 */
  current: { trigger: string; corePrompt: string; negative: string; appearance: Record<AppearanceKey, string> }
}>()
const emit = defineEmits<{ apply: [result: CharacterProfile, form: { game: string; name: string; mode: FillMode }]; close: [] }>()

const MAX_IMAGES = 6
const dialog = ref<HTMLDialogElement>()
const fileInput = ref<HTMLInputElement>()
const form = reactive({ game: props.game, name: props.name, note: '', language: 'en' as 'en' | 'zh-TW', mode: 'blank' as FillMode })
const images = ref<SlotImage[]>([])
const uploading = ref(0)
const busy = ref(false)
const error = ref('')
const result = ref<CharacterProfile>()

const gen = useGenerateStore()
const assistants = computed(() => gen.state.assistants.filter((a) => a.connected))
/** 這次分析用的助手、模型與推理強度；預設沿用圖片生成的助手設定 */
const choice = ref(defaultChoice())
/** 作品名稱可以自己打，也可以從其他角色用過的名稱選 */
const games = computed(() => [...new Set(useCharactersStore().state.characters.map((c) => c.game.trim()).filter(Boolean))].sort())

onMounted(() => dialog.value?.showModal())

/* ---------- 角色圖 ---------- */
async function addFiles(files: Iterable<File>) {
  error.value = ''
  for (const file of [...files].filter((f) => f.type.startsWith('image/'))) {
    if (images.value.length + uploading.value >= MAX_IMAGES) {
      error.value = t.value.autofill.tooMany(MAX_IMAGES)
      break
    }
    uploading.value++
    try {
      images.value.push(await uploadChatImage(file, file.name))
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e)
    } finally {
      uploading.value--
    }
  }
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  void addFiles(input.files ?? [])
  input.value = ''
}
function onDrop(e: DragEvent) {
  void addFiles(e.dataTransfer?.files ?? [])
}
function onPaste(e: ClipboardEvent) {
  const files = [...(e.clipboardData?.files ?? [])]
  if (files.length) {
    e.preventDefault()
    void addFiles(files)
  }
}

/* ---------- 分析 ---------- */
const canRun = computed(() => images.value.length > 0 && !uploading.value && !busy.value && (!!choice.value.assistant || !live))

/** 預覽模式沒有後端：給一份示意結果，方便看版面 */
function sample(): CharacterProfile {
  const name = form.name.trim() || 'character'
  return {
    trigger: name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'character',
    tags: ['主角', '示意'],
    core: 'solo, 1girl, shoulder-length hair, silver hair, straight hair, blunt bangs, amber eyes, narrow eyes, small face, fair skin, petite build, black ribbon choker, silver crescent hair clip on left side, dark green scarf',
    negative: 'long hair, blonde hair, black hair, twin tails, ponytail, blue eyes, heterochromia, missing hair clip, hair clip on right side, missing scarf, cat ears, mature face',
    appearance: {
      hair: 'Straight silver hair that reaches the shoulders, with blunt bangs cut just above the eyebrows and the ends turned slightly inward.',
      eyes: 'Narrow amber eyes with a calm, steady gaze and thin lower lashes.',
      face: 'Small face with a pointed chin and fair skin. No visible scars or moles.',
      body: 'Petite build with narrow shoulders; proportions stay youthful and balanced in full-body views.',
      outfit: 'Charcoal duffle coat with wooden toggles over a cream turtleneck, a dark green pleated skirt, black tights and brown lace-up boots.',
      items: 'A silver crescent hair clip on the left side, a black ribbon choker and a long dark green scarf.',
      mood: 'Quiet and composed with a faint smile; posture is upright and attentive.',
      core: 'Silver shoulder-length hair with blunt bangs, amber eyes and the left-side crescent hair clip must always appear.',
      variable: 'Coat, shoes and expression can change between scenes; the scarf may be removed indoors.',
      pending: 'The scarf length differs between the two images, and it is unclear whether the choker has a pendant.',
    },
    note: '預覽模式的示意結果，接上後端後會由助手依圖片整理。',
  }
}

async function run() {
  if (!canRun.value) return
  busy.value = true
  error.value = ''
  result.value = undefined
  try {
    if (!live) {
      await new Promise((resolve) => setTimeout(resolve, 900))
      result.value = sample()
      return
    }
    const assistant = assistantConfig(choice.value)
    if (!assistant) throw new Error(t.value.autofill.noAssistant)
    const payload = images.value.map((image) => ({ id: decodeURIComponent((image.url ?? '').replace('/files/', '').split('?')[0]), label: image.label }))
    result.value = await desk('characterProfile', {
      assistant,
      images: payload,
      context: { game: form.game.trim(), name: form.name.trim(), note: form.note.trim(), language: form.language, current: { trigger: props.current.trigger, corePrompt: props.current.corePrompt, negative: props.current.negative, appearance: props.current.appearance } },
    }) as CharacterProfile
    notifyTask({ keys: [`profile:${Date.now()}`], kind: 'ai', ok: true, title: nt.value.ai.profileDone, body: form.name.trim() || form.game.trim(), quiet: document.hasFocus() && !document.hidden })
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
    notifyTask({ keys: [`profile:${Date.now()}`], kind: 'ai', ok: false, title: nt.value.ai.profileFailed, body: error.value, quiet: document.hasFocus() && !document.hidden })
  } finally {
    busy.value = false
  }
}

/* ---------- 預覽：哪些欄位會被填入 ---------- */
const rows = computed(() => {
  const r = result.value
  if (!r) return []
  const fills = (current: string) => form.mode === 'all' || !current.trim()
  return [
    { key: 'trigger', label: t.value.file.fields.trigger, value: r.trigger, fills: fills(props.current.trigger) },
    { key: 'core', label: t.value.file.fields.corePrompt, value: r.core, fills: fills(props.current.corePrompt) },
    { key: 'negative', label: t.value.file.fields.negative, value: r.negative, fills: fills(props.current.negative) },
    ...APPEARANCE_KEYS.map((key) => ({ key, label: t.value.file.appearance[key], value: r.appearance[key], fills: fills(props.current.appearance[key]) })),
  ].filter((row) => row.value)
})

/** 收回動畫播完才通知外層關閉 */
const leave = () => closeDialog(dialog.value, () => emit('close'))

function apply() {
  if (!result.value) return
  const picked = result.value
  const chosen = { game: form.game.trim(), name: form.name.trim(), mode: form.mode }
  closeDialog(dialog.value, () => emit('apply', picked, chosen))
}
</script>

<template>
  <dialog ref="dialog" class="chraf" :aria-label="t.autofill.title" @cancel.prevent="leave" @paste="onPaste">
    <header class="chraf__head">
      <h2>{{ t.autofill.title }}</h2>
      <p>{{ t.autofill.hint }}</p>
    </header>

    <div class="chraf__body">
      <!-- 角色圖：點選、拖放或貼上，最多六張 -->
      <section class="chraf__images" @dragover.prevent @drop.prevent="onDrop">
        <figure v-for="(image, i) in images" :key="image.url ?? i">
          <img :src="image.url" :alt="image.label" />
          <button type="button" class="chraf__remove" :aria-label="t.autofill.remove(image.label)" @click="images.splice(i, 1)">×</button>
        </figure>
        <button v-if="images.length + uploading < MAX_IMAGES" type="button" class="chraf__add" @click="fileInput?.click()">
          <b>＋</b>{{ uploading ? t.autofill.uploading : t.autofill.addImages }}
          <small>{{ t.autofill.imagesHint(MAX_IMAGES) }}</small>
        </button>
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden @change="onPick" />
      </section>

      <section class="chraf__form">
        <label><span>{{ t.file.fields.game }}</span><UiSelect v-model="form.game" class="chraf__input" editable :options="games" :label="t.file.fields.game" :maxlength="60" /></label>
        <label><span>{{ t.file.fields.name }}</span><input v-model="form.name" class="chraf__input" type="text" maxlength="60" /></label>
        <label><span>{{ t.autofill.note }}</span><textarea v-model="form.note" class="chraf__input" rows="3" maxlength="600" :placeholder="t.autofill.notePlaceholder" /></label>
        <label><span>{{ t.autofill.language }}</span>
          <UiSelect v-model="form.language" class="chraf__input" :options="[{ value: 'en', label: 'English' }, { value: 'zh-TW', label: '繁體中文' }]" :label="t.autofill.language" />
        </label>
        <AssistantOptions v-model="choice" />
        <fieldset class="chraf__mode">
          <legend>{{ t.autofill.mode }}</legend>
          <label><input v-model="form.mode" type="radio" value="blank" /> {{ t.autofill.modes.blank }}</label>
          <label><input v-model="form.mode" type="radio" value="all" /> {{ t.autofill.modes.all }}</label>
        </fieldset>
        <p v-if="live && !assistants.length" class="chraf__error" role="alert">{{ t.autofill.noAssistant }}</p>
      </section>
    </div>

    <!-- 分析結果：灰字的欄位已經有內容，只填空白欄位時不會被覆蓋 -->
    <section v-if="result" class="chraf__result" aria-live="polite">
      <p v-if="result.note" class="chraf__note">{{ result.note }}</p>
      <p v-if="result.tags.length" class="chraf__tags"><small>{{ t.file.fields.tags }}</small><span v-for="tag in result.tags" :key="tag">{{ tag }}</span></p>
      <dl>
        <div v-for="row in rows" :key="row.key" :class="{ 'is-kept': !row.fills }">
          <dt>{{ row.label }}<em>{{ row.fills ? t.autofill.willFill : t.autofill.kept }}</em></dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
    </section>
    <p v-if="error" class="chraf__error" role="alert">{{ error }}</p>

    <footer class="chraf__foot">
      <button type="button" class="btn" @click="leave"><span>{{ t.confirm.cancel }}</span></button>
      <button type="button" class="btn" :class="{ 'btn--solid': !result }" :disabled="!canRun" @click="run">
        <span>{{ busy ? t.autofill.running : result ? t.autofill.rerun : t.autofill.run }}</span>
      </button>
      <button v-if="result" type="button" class="btn btn--solid" @click="apply"><span>{{ t.autofill.apply }}</span></button>
    </footer>
  </dialog>
</template>

<style>
/* 結果出現後內容變長：整個視窗捲動，底部按鈕固定在下緣 */
.chraf { margin:auto; padding:18px 20px 0; width:min(1040px,94vw); max-height:92vh; overflow-y:auto; display:flex; flex-direction:column; gap:14px; color:var(--text); background:var(--card); border:1px solid var(--line-strong); border-top:3px solid var(--accent) }
.chraf:not([open]) { display:none }
.chraf::backdrop { background:#0a0d14cc }
.chraf__head h2 { font-size:20px; font-weight:900; transform:skewX(-8deg); transform-origin:left bottom }
.chraf__head p { margin-top:4px; font-size:13px; color:var(--text-2) }
.chraf__body { flex:none; display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,1fr); gap:18px }
.chraf__images { display:grid; grid-template-columns:repeat(auto-fill,minmax(120px,1fr)); gap:8px; align-content:start; padding:10px; border:1px dashed var(--line-strong); background:var(--bg) }
.chraf__images figure { position:relative; margin:0; aspect-ratio:3/4; overflow:hidden; background:var(--card) }
.chraf__images img { width:100%; height:100%; object-fit:cover }
.chraf__remove { position:absolute; top:4px; right:4px; width:24px; height:24px; color:#fff; background:#000a; font-size:16px; line-height:1 }
.chraf__add { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; aspect-ratio:3/4; padding:8px; border:1px solid var(--line-strong); color:var(--text-2); background:var(--card); font-size:13px; text-align:center }
.chraf__add b { font-size:22px; color:var(--accent) }
.chraf__add small { font-size:11px; color:var(--text-3) }
.chraf__add:hover { border-color:var(--accent); color:var(--text) }
.chraf__form { display:flex; flex-direction:column; gap:10px; min-width:0 }
.chraf__form label { display:flex; flex-direction:column; gap:4px; font-size:12.5px; color:var(--text-2) }
.chraf__row { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px }
.chraf__input { width:100%; padding:7px 10px; border:1px solid var(--line-strong); background:var(--card-hover); color:var(--text); font:inherit; font-size:13.5px }
.chraf__input:focus { outline:none; border-color:var(--accent) }
.chraf__mode { display:flex; flex-wrap:wrap; gap:6px 16px; margin:0; padding:8px 10px; border:1px solid var(--line); font-size:13px }
.chraf__mode legend { padding:0 4px; font-size:12px; color:var(--text-2) }
.chraf__mode label { flex-direction:row; align-items:center; gap:6px; color:var(--text) }
.chraf__mode input { accent-color:var(--accent) }
.chraf__result { flex:none; padding:10px 12px; border:1px solid var(--line); background:var(--bg) }
.chraf__note { margin-bottom:8px; font-size:13px; color:var(--text) }
.chraf__tags { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:8px; font-size:12.5px }
.chraf__tags small { color:var(--text-2) }
.chraf__tags span { padding:0 8px; line-height:22px; background:color-mix(in srgb, var(--accent) 16%, var(--card-hover)); transform:skewX(-10deg) }
.chraf__result dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 16px; margin:0 }
.chraf__result dl > div { min-width:0 }
.chraf__result dt { display:flex; align-items:baseline; gap:8px; font-size:12px; color:var(--text-2) }
.chraf__result dt em { font-style:normal; font-size:11px; color:var(--accent) }
.chraf__result dd { margin:2px 0 0; font-size:13px; line-height:1.55; overflow-wrap:anywhere }
.chraf__result .is-kept dd { color:var(--text-3) }
.chraf__result .is-kept dt em { color:var(--text-3) }
.chraf__error { font-size:13px; color:var(--bad) }
.chraf__foot { position:sticky; bottom:0; display:flex; justify-content:flex-end; gap:8px; margin:0 -20px; padding:12px 20px 16px; background:var(--card); border-top:1px solid var(--line) }
@media (max-width:760px) { .chraf__body, .chraf__result dl { grid-template-columns:1fr } }
</style>
