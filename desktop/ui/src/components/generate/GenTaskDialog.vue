<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { DRAFT_ID, castOf, genPrefs, modelDefOf, workflowModelName as modelNameOfWorkflow, useGenerateStore, type FixId, type PreviewPurpose, type Recipe, type Session, type SessionSetup, type SlotKey } from '../../data/generateStore'
import { fail } from '../../data/production'
import { useRefsStore } from '../../data/refsStore'
import { live as workstation } from '../../data/workstation'
import { text, type TaskKind } from '../../i18n/sections/generate'
import { text as summaryText } from '../../i18n/sections/generateSummary'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { text as intentText } from '../../i18n/sections/generationIntents'
import { issueText, text as issueWords } from '../../i18n/sections/generationIssues'
import { text as roleText } from '../../i18n/sections/generationRoles'
import type { Issue } from '../../shared/generationCheck'
import { tileArt } from '../refs/art'
import GenSelect from './GenSelect.vue'
import GenCharacterOutfit from './GenCharacterOutfit.vue'
import GenSlider from './GenSlider.vue'
import GenSlot from './GenSlot.vue'
import { flipEnter, flipLeave } from './flip'
import { genUi, notify, openCharacters, openPicker, remixOptions, taskOriginRect, type PurposeKey } from './genUi'
import { TASK_ICON } from './taskIcons'
import { clearUnsent } from './unsent'

const t = text
const s = summaryText
const it = intentText
const gen = useGenerateStore()
const { state } = gen
const characters = useCharactersStore()
const refs = useRefsStore()

type ImageField = 'style' | 'pose' | 'outfit' | 'source'
const IMAGE_FIELDS: ImageField[] = ['source', 'style', 'pose', 'outfit']
/** 一場對話最多幾位出場角色（助手那邊也只看這麼多） */
const MAX_CAST = 6

const form = reactive<SessionSetup>({ kind: 'text', characterId: null, castIds: [], workflow: '', style: null, pose: null, outfit: null, source: null, assistant: 'claude' })
/** 關閉的動畫期間 genUi.task 已經是 null，畫面要留著原本的內容 */
const mode = ref<'new' | 'edit'>('new')
/** 選中的用途：只在這個視窗裡，按套用才生效 */
const picked = ref<PurposeKey | null>(null)
/** 打開時代表目前狀態的用途；沒換用途就不重做一次（避免把預設提示詞再填一次） */
const initialPick = ref<PurposeKey | null>(null)
let initialSetup = ''
/** 套用後要接著做的用途：等視窗收起才交給新對話畫面或對話（例如接著開換角視窗） */
let pending: PurposeKey | null = null

/** 這個視窗在改的那一份：新對話是草稿，進行中的對話是那一場 */
const base = computed<Session>(() => (mode.value === 'new' ? state.draft : gen.ws.value))
const setupNow = (): SessionSetup => ({ ...form, castIds: [...(form.castIds ?? [])] })
const snapshot = () => JSON.stringify(setupNow())

/* ---------- 用途 ---------- */
/** 每個用途對配方的作用：和按下套用後實際呼叫的動作相同（預覽用） */
const EFFECT: Record<PurposeKey, PreviewPurpose & { kind?: TaskKind }> = {
  'ref:style': { intent: 'style' },
  'ref:swap': { intent: 'on-image', detail: 'swap' },
  'ref:light': { intent: 'on-image', detail: 'relight' },
  'ref:camera': { intent: 'style' },
  'ref:pose': { intent: 'pose' },
  reproduce: { intent: 'reproduce' },
  'kind:text': { intent: 'free', kind: 'text' },
  'kind:character': { intent: 'character', kind: 'character' },
  'kind:style': { intent: 'style', kind: 'style' },
  'kind:pose': { intent: 'pose', kind: 'pose' },
  'kind:edit': { intent: 'edit', kind: 'edit' },
  inpaint: { inpaint: true },
  'remix:swap': { intent: 'on-image', detail: 'swap' },
  'remix:style': { intent: 'style' },
  'remix:camera': { intent: 'style' },
  'remix:light': { intent: 'on-image', detail: 'relight' },
}

/** 圖示（16×16 的線條路徑） */
const ICON = {
  style: 'M3 13c2.5 0 3.5-1.5 3.5-3l5-6.5 1.5 1.5-6.5 5c-1.5 0-3 1-3.5 3z',
  swap: 'M8 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 13.5c.6-2.3 2.5-3.5 5-3.5s4.4 1.2 5 3.5',
  light: 'M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  camera: 'M2.5 5.5h2l1-1.5h5l1 1.5h2v7h-11zM8 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  pose: 'M8 2.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM4 6.5l4 1 4-1M8 7.5v3.5M8 11l-2.5 3M8 11l2.5 3',
  reproduce: 'M3 8a5 5 0 0 1 8.5-3.5L13 6M13 3v3h-3M13 8a5 5 0 0 1-8.5 3.5L3 10M3 13v-3h3',
}

interface Tile { key: PurposeKey; title: string; desc: string; icon: string; direct?: boolean }

const artOf = (w: Session) => !!(w.recipe.images.style?.artworkId || w.referenceArt || w.originalArtwork)
/** 帶入的參考原圖：檔名（標題列用），也用來辨認是不是同一張 */
function artLabel(w: Session) {
  if (w.originalArtwork) return w.originalArtwork.file
  if (w.recipe.images.style?.artworkId) return w.recipe.images.style.label
  return w.referenceArt ? (refs.state.arts.find((art) => art.id === w.referenceArt)?.file ?? '') : ''
}
const hasArtwork = computed(() => artOf(base.value))
const reproduction = gen.reproduction

const tiles = computed<Tile[]>(() => {
  const tt = t.value
  const desc = s.value.dialog.tiles
  const swap: Tile = { key: 'ref:swap', title: tt.swap.title, desc: desc.swap, icon: ICON.swap }
  const light: Tile = { key: 'ref:light', title: tt.referencePresets.light, desc: desc.light, icon: ICON.light }
  const camera: Tile = { key: 'ref:camera', title: tt.referencePresets.camera, desc: desc.camera, icon: ICON.camera }
  // 進行中的對話：和原本輸入框裡的改編按鈕同樣的條件
  if (mode.value === 'edit') {
    const can = remixOptions(base.value)
    return [
      ...(can.swap ? [{ ...swap, key: 'remix:swap' as const }] : []),
      ...(can.discuss
        ? [
            { key: 'remix:style' as const, title: tt.referencePresets.style, desc: desc.remixStyle, icon: ICON.style },
            { ...camera, key: 'remix:camera' as const },
            { ...light, key: 'remix:light' as const },
          ]
        : []),
    ]
  }
  if (hasArtwork.value)
    return [
      { key: 'ref:style', title: it.value.presets.styleFrom, desc: desc.styleFrom, icon: ICON.style },
      swap,
      // 討論方向要靠工作站的助手串接
      ...(workstation ? [light, camera] : []),
      { key: 'ref:pose', title: it.value.presets.poseFrom, desc: desc.pose, icon: ICON.pose },
      ...(reproduction.value ? [{ key: 'reproduce' as const, title: it.value.reproduce.title, desc: desc.reproduce, icon: ICON.reproduce, direct: true }] : []),
    ]
  return (['text', 'character', 'style', 'pose', 'edit'] as const).map((kind) => ({ key: `kind:${kind}` as const, title: tt.tasks[kind].title, desc: tt.tasks[kind].desc, icon: TASK_ICON[kind] }))
})

/** 方塊下面那一排：帶入原圖時是「不用這張圖」的兩個選項，否則只有局部重繪 */
const others = computed<{ key: PurposeKey; title: string }[]>(() => {
  if (mode.value === 'edit') return []
  const inpaint = { key: 'inpaint' as const, title: s.value.dialog.inpaint }
  return hasArtwork.value ? [{ key: 'kind:text', title: t.value.tasks.text.title }, inpaint] : [inpaint]
})
const choices = computed(() => [...tiles.value, ...others.value].map((choice) => choice.key))

const purposeTitle = computed(() => (mode.value === 'edit' ? s.value.dialog.remix : hasArtwork.value ? s.value.dialog.fromArt : s.value.dialog.start))

/** 新對話上一次套用的用途：配方的用途還對得上、還是同一張原圖時，打開視窗就選著它 */
let remembered: { id: string; art: string; key: PurposeKey } | null = null

/** 打開視窗時代表目前狀態的用途；進行中的對話的改編方向是一次性的動作，不預選 */
function currentPurpose(w: Session): PurposeKey | null {
  const intent = w.recipe.intent
  if (remembered && remembered.id === w.id && remembered.art === artLabel(w) && EFFECT[remembered.key].intent === intent) return remembered.key
  if (artOf(w)) return intent === 'style' ? 'ref:style' : intent === 'pose' ? 'ref:pose' : intent === 'free' ? 'kind:text' : null
  const kinds: Partial<Record<string, PurposeKey>> = { free: 'kind:text', character: 'kind:character', style: 'kind:style', pose: 'kind:pose', edit: 'kind:edit' }
  // 還沒設過用途的空白草稿不預選：選「只用文字描述」並套用才會填入它的開場白
  return (intent && kinds[intent]) || null
}

watch(
  () => genUi.task,
  (task) => {
    if (!task) return
    mode.value = task.mode
    // 新對話：從草稿帶入（別的功能帶過來的角色、工作流會先出現在這裡）；修改：從這一場目前的設定開始
    const w = task.mode === 'new' ? state.draft : gen.ws.value
    Object.assign(form, gen.setupOf(w), { kind: task.kind, workflowChosen: false })
    initialSetup = snapshot()
    const current = task.mode === 'new' ? currentPurpose(w) : null
    initialPick.value = picked.value = current && choices.value.includes(current) ? current : null
    reseed.value = false
    pending = null
  },
)

/** 單選群組：方向鍵在選項之間移動並選取 */
function onRadioKey(e: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!step) return
  const radios = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')]
  const at = radios.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  const next = radios[(at + step + radios.length) % radios.length]
  next.focus()
  next.click()
}
const tabOf = (key: PurposeKey) => ((picked.value ? picked.value === key : choices.value[0] === key) ? 0 : -1)

/* ---------- 出場角色：彼此地位相同 ---------- */
const castIds = computed(() => castOf(form))
const cast = computed(() => castIds.value.flatMap((id, index) => {
  const character = characters.find(id)
  return character ? [{ id, index, character }] : []
}))

function setCast(ids: string[]) {
  const unique = [...new Set(ids)]
  form.characterId = unique[0] ?? null
  form.castIds = unique.slice(1)
  form.castOutfits = Object.fromEntries(Object.entries(form.castOutfits ?? {}).filter(([id]) => unique.includes(id)))
}

function addCharacter() {
  openCharacters(null, (id) => id && setCast([...castIds.value, id]))
}

/** 點角色卡：換成別的角色；在選擇面板按「不指定」等於移除 */
function changeCharacter(index: number) {
  const ids = [...castIds.value]
  openCharacters(ids[index], (id) => {
    if (id) ids[index] = id
    else ids.splice(index, 1)
    setCast(ids)
  })
}

function removeCharacter(index: number) {
  setCast(castIds.value.filter((_, i) => i !== index))
}

/* ---------- 會這樣生成：由資料層用和套用時同一段邏輯算出 ---------- */
const effect = computed(() => (picked.value ? EFFECT[picked.value] : {}))
const plannedRecipe = computed<Recipe>(() => gen.previewSetup(base.value, { ...setupNow(), kind: effect.value.kind ?? form.kind }, effect.value))
const inputs = computed(() => gen.generationSlots(plannedRecipe.value))
const isInput = (field: ImageField) => inputs.value.includes(field)

/** 來源圖在「修改既有的圖」、已經放了一張，或生成方式需要卻還空著時出現，放最前面 */
const imageFields = computed<ImageField[]>(() => {
  const source = form.kind === 'edit' || effect.value.kind === 'edit' || !!form.source || (isInput('source') && !plannedRecipe.value.images.source)
  return source ? IMAGE_FIELDS : IMAGE_FIELDS.slice(1)
})

function pickImage(field: ImageField, origin: HTMLElement) {
  openPicker(field, origin, (image) => (form[field] = image))
}

const how = computed(() => {
  const r = plannedRecipe.value
  const st = r.settings[r.model]
  const words = issueWords.value
  const pictures = (['source', 'style', 'pose', 'outfit', 'character'] as SlotKey[]).flatMap((key) => {
    const image = r.images[key]
    return image ? [{ key, image, input: inputs.value.includes(key) }] : []
  })
  return {
    mode: roleText.value.modelMode(modelDefOf(r).name, words.modes[st.mode]),
    denoise: st.mode === 'img2img' || st.mode === 'inpaint' ? `${words.fields.denoise} ${st.denoise}` : '',
    inputs: pictures.filter((p) => p.input),
    observes: pictures.filter((p) => !p.input),
  }
})

/** 接近原圖：選的用途和參考原圖有關時，標出保真度和一句原因 */
const closeness = computed(() => {
  const key = picked.value
  const r = plannedRecipe.value
  const why = s.value.dialog.why
  const levels = it.value.fidelities
  if (key === 'reproduce') {
    const exact = !!reproduction.value?.exact
    return { label: levels[exact ? 'pixel' : 'approx'].label, reason: exact ? why.reproduceExact : why.reproduceApprox }
  }
  const fidelity = gen.fidelityOf(r)
  if (key ? !(key.startsWith('ref:') || key.startsWith('remix:')) : !fidelity) return null
  if (fidelity === 'pixel' || fidelity === 'skeleton') return { label: levels[fidelity].label, reason: levels[fidelity].hint }
  if (r.intent === 'on-image' || r.intent === 'pose') return { label: levels.approx.label, reason: why.textOnly(modelDefOf(r).name) }
  return { label: levels.approx.label, reason: key === 'ref:style' || key === 'remix:style' ? why.styleOnly : levels.approx.hint }
})

/** 從別的功能帶入的參數：讓使用者看得到帶了什麼 */
const carriedHere = computed(() => (state.carried?.target === base.value.id ? state.carried : null))
const carried = computed(() => {
  if (!carriedHere.value?.parts.some((part) => part.kind === 'params' || part.kind === 'lora')) return ''
  const recipe = base.value.recipe
  const st = recipe.settings[recipe.model]
  const on = st.loras.filter((l) => l.on).length
  return [modelDefOf(recipe).name, `${st.width} × ${st.height}`, `${st.steps} steps`, on ? `LoRA ${on}` : ''].filter(Boolean).join('・')
})
/** 帶入時因為這個模型不能用而停用的 LoRA */
const lorasOff = computed(() => carriedHere.value?.parts.reduce((sum, part) => sum + (part.lorasOff ?? 0), 0) ?? 0)

function viewLoras() {
  close()
  genPrefs.way = 'manual'
}

/** 擋下生成的問題：提示詞由助手寫，空著不算；重現原圖用帶入的提示詞，所以要算 */
const blocks = computed(() => gen.issuesOf(plannedRecipe.value).filter((issue) => issue.level === 'block' && (picked.value === 'reproduce' || issue.code !== 'prompt-empty')))
/** 一鍵修正；局部重繪就是要拿圖重繪，不提供「改成文生圖」 */
const fixesOf = (issue: Issue) => gen.fixesOf(issue, plannedRecipe.value).filter((fix) => !(picked.value === 'inpaint' && fix === 'to-text'))

/** 套用修正：圖片在這個視窗裡，改這裡的選擇；生成方式、LoRA、數值改在配方上 */
function fix(id: FixId, issue: Issue) {
  if (id !== 'style-as-source' && id !== 'remove-input') return gen.applyFix(id, issue)
  const before = plannedRecipe.value
  const after = JSON.parse(JSON.stringify(before)) as Recipe
  gen.applyFixTo(after, id, issue)
  for (const field of IMAGE_FIELDS) if (JSON.stringify(after.images[field]) !== JSON.stringify(before.images[field])) form[field] = after.images[field]
  // 角色圖不在這個視窗裡：直接從配方移除
  if (before.images.character && !after.images.character) gen.applyFix(id, issue)
}

/* ---------- 工作流 ---------- */
const workflowModelName = (label: string) => modelNameOfWorkflow(label, plannedRecipe.value)
const workflowOptions = computed(() => [...new Set(['', plannedRecipe.value.workflow, ...gen.workflows.value])].map((label) => ({ value: label, label: label || extraText.value.manual.builtin, hint: workflowModelName(label).split(' ')[0] })))

/* ---------- 標題列 ---------- */
const subtitle = computed(() => {
  const label = artLabel(base.value)
  if (label) return s.value.dialog.reference(label)
  return mode.value === 'edit' ? s.value.dialog.neutralEdit : s.value.dialog.neutralNew
})
const headIcon = computed(() => TASK_ICON[effect.value.kind ?? form.kind])

/* ---------- 套用、重現原圖 ---------- */
const close = () => (genUi.task = null)

function apply() {
  // 收起的動畫期間再按一次不重做
  if (!genUi.task) return
  const key = picked.value
  if (key === 'reproduce') return void runReproduce()
  const changed = snapshot() !== initialSetup
  if (mode.value === 'edit') {
    if (changed) {
      gen.updateSetup(setupNow())
      notify(t.value.dialog.applied)
    }
  } else if (changed) gen.prepareDraft({ ...setupNow(), kind: effect.value.kind ?? form.kind })
  // 換了用途才做那個用途的動作（填入預設提示詞、開換角視窗……），只改設定時不動輸入框
  if (key && key !== initialPick.value) {
    pending = key
    if (mode.value === 'new') remembered = { id: base.value.id, art: artLabel(base.value), key }
  }
  close()
}

/** 收起後才把用途交出去：換角視窗、選圖面板要在這個視窗收起之後才開 */
function handOff() {
  if (!pending) return
  genUi.purpose = pending
  pending = null
}

/* 重現原圖：照帶入的原配方直接排入，不經過助手 */
const reseed = ref(false)
const reproducing = ref(false)

async function runReproduce() {
  // 排入中、視窗正在收起（草稿已清掉）或還有擋下生成的問題時不排
  if (reproducing.value || !genUi.task || !reproduction.value || reproduction.value.issue) return
  reproducing.value = true
  try {
    if (snapshot() !== initialSetup) gen.prepareDraft(setupNow())
    await gen.reproduce(reseed.value)
    clearUnsent(DRAFT_ID)
    notify(it.value.reproduce.queued)
    close()
  } catch (error) {
    fail(error)
  } finally {
    reproducing.value = false
  }
}

/* ---------- 轉場：從被點的摘要列（或按鈕）展開，關閉時縮回去 ---------- */
const FLIP = { panel: '.gtask__panel', inner: '.gtask__inner', shade: '.gtask__shade' }
const onEnter = (el: Element, done: () => void) => flipEnter(el, done, FLIP, taskOriginRect)
const onLeave = (el: Element, done: () => void) => flipLeave(el, done, FLIP, taskOriginRect)
</script>

<!-- 「這次要做什麼」：選用途（決定生成方式）、出場角色與參考圖，右欄即時顯示會怎麼生成。新對話與進行中的對話共用 -->
<template>
  <Transition :css="false" @enter="onEnter" @leave="onLeave" @after-leave="handOff">
    <div v-if="genUi.task" class="gtask" role="dialog" aria-modal="true" :aria-label="s.dialog.title">
      <div class="gtask__shade" @click="close" />

      <section class="gtask__panel">
        <div class="gtask__inner">
          <header class="gtask__head">
            <span class="gtask__icon">
              <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path :d="headIcon" /></svg>
            </span>
            <div>
              <h2>{{ s.dialog.title }}</h2>
              <p :title="subtitle">{{ subtitle }}</p>
            </div>
            <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="close">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </header>

          <div class="gtask__body gen-scroll">
            <!-- 左欄：做什麼、畫面裡有什麼 -->
            <div class="gtask__main">
              <!-- 用途：選一項決定生成方式 -->
              <section v-if="choices.length" class="gtask__sec gdo">
                <header class="gtask__sechead">
                  <h3>{{ purposeTitle }}</h3>
                  <p>{{ mode === 'edit' ? s.dialog.remixHint : s.dialog.pickHint }}</p>
                </header>
                <div class="gdo__pick" role="radiogroup" :aria-label="purposeTitle" @keydown="onRadioKey">
                  <div v-if="tiles.length" class="gdo__tiles" :class="{ 'is-two': tiles.length === 4 || tiles.length === 2 }">
                    <button
                      v-for="tile in tiles"
                      :key="tile.key"
                      type="button"
                      role="radio"
                      class="gdo__tile"
                      :class="{ 'is-on': picked === tile.key, 'is-direct': tile.direct }"
                      :aria-checked="picked === tile.key"
                      :tabindex="tabOf(tile.key)"
                      @click="picked = tile.key"
                    >
                      <span>
                        <strong>
                          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path :d="tile.icon" /></svg>
                          {{ tile.title }}
                        </strong>
                        <small>{{ tile.desc }}</small>
                      </span>
                    </button>
                  </div>
                  <div v-if="others.length" class="gdo__other">
                    <small v-if="hasArtwork">{{ s.dialog.withoutArt }}</small>
                    <button
                      v-for="other in others"
                      :key="other.key"
                      type="button"
                      role="radio"
                      class="chip"
                      :class="{ 'chip--on': picked === other.key }"
                      :aria-checked="picked === other.key"
                      :tabindex="tabOf(other.key)"
                      @click="picked = other.key"
                    >
                      {{ other.title }}
                    </button>
                  </div>
                </div>
              </section>

              <!-- 出場角色 -->
              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.dialog.cast }}</h3>
                  <small v-if="cast.length > 1" class="gtask__count">{{ t.dialog.castCount(cast.length) }}</small>
                </header>

                <div class="gtask__cast">
                  <div v-for="member in cast" :key="member.id" class="gtask__member">
                    <button class="gtask__char" type="button" :aria-label="`${t.dialog.change}：${member.character.name}`" :title="t.dialog.change" @click="changeCharacter(member.index)">
                      <!-- 立繪 -->
                      <i :style="{ background: tileArt(member.character.hue, member.character.art, 'cover') }" />
                      <span>
                        <strong>{{ member.character.name }}</strong>
                        <small>{{ member.character.game }}</small>
                        <code>{{ member.character.trigger }}</code>
                      </span>
                    </button>
                    <div class="gtask__member-tools">
                      <button class="gtask__x" type="button" :aria-label="`${t.common.remove} ${member.character.name}`" :title="t.common.remove" @click="removeCharacter(member.index)">
                        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
                      </button>
                    </div>
                    <GenCharacterOutfit :character="member.character" :choices="form.castOutfits"
                      @choose="outfit => form.castOutfits = { ...form.castOutfits, [member.id]: outfit }" />
                  </div>

                  <button v-if="cast.length < MAX_CAST" class="gtask__add" type="button" @click="addCharacter">
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3v14M3 10h14" /></svg>
                    <strong>{{ cast.length ? t.dialog.addCharacter : t.brief.pickCharacter }}</strong>
                  </button>
                </div>
              </section>

              <!-- 參考圖 -->
              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.dialog.refs }}</h3>
                </header>
                <div class="gtask__slots" :style="{ '--slots': imageFields.length }">
                  <div v-for="field in imageFields" :key="field" class="gtask__slot">
                    <p class="gtask__label">
                      {{ t.slots.names[field] }}
                      <!-- 這張圖會送進採樣器，還是只給助手觀察 -->
                      <small class="gtask__role" :class="{ 'is-input': isInput(field) }" :title="isInput(field) ? undefined : roleText.observeHint">{{ isInput(field) ? roleText.inputTag : roleText.observeTag }}</small>
                    </p>
                    <GenSlot :name="field" :image="form[field] ?? null" @pick="pickImage(field, $event)" @clear="form[field] = null">
                      <!-- 只有動作參考送進採樣器時，強度才有作用（就是姿勢重繪幅度） -->
                      <GenSlider v-if="field === 'pose' && isInput('pose') && form.pose" v-model="form.pose.strength" inline :min="0" :max="1" :step="0.02" :label="`${t.slots.names.pose} ${t.brief.influence}`" />
                    </GenSlot>
                  </div>
                </div>
              </section>
            </div>

            <!-- 右欄：會這樣生成 -->
            <aside class="gtask__side">
              <section class="gtask__sec gdo__plan">
                <header class="gtask__sechead">
                  <h3>{{ s.dialog.how }}</h3>
                </header>
                <dl class="gdo__how">
                  <dt>{{ roleText.mode }}</dt>
                  <dd>{{ how.mode }}<template v-if="how.denoise"> · {{ how.denoise }}</template></dd>
                  <dt>{{ roleText.inputTag }}</dt>
                  <dd :class="{ 'is-none': !how.inputs.length }">
                    <span v-for="pic in how.inputs" :key="pic.key" class="gdo__pic" :title="pic.image.label"><i :style="{ background: tileArt(pic.image.hue, pic.image.seed, 'cover') }" />{{ t.slots.names[pic.key] }}</span>
                    <template v-if="!how.inputs.length">{{ s.dialog.noImage }}</template>
                  </dd>
                  <dt>{{ roleText.observeTag }}</dt>
                  <dd v-if="picked === 'reproduce'" class="is-none">{{ s.dialog.noAssistant }}</dd>
                  <dd v-else :class="{ 'is-none': !how.observes.length }">
                    <span v-for="pic in how.observes" :key="pic.key" class="gdo__pic" :title="pic.image.label"><i :style="{ background: tileArt(pic.image.hue, pic.image.seed, 'cover') }" />{{ t.slots.names[pic.key] }}</span>
                    <template v-if="!how.observes.length">{{ s.dialog.noImage }}</template>
                  </dd>
                  <template v-if="closeness">
                    <dt>{{ s.dialog.closeness }}</dt>
                    <dd><span class="gdo__fid">{{ closeness.label }}</span>{{ closeness.reason }}</dd>
                  </template>
                </dl>
                <p v-if="picked === 'reproduce' && reproduction" class="gdo__carried">{{ reproduction.exact ? it.reproduce.exact : it.reproduce.approx }}</p>
                <p v-if="carried" class="gdo__carried"><small>{{ t.newChat.carriedParams }}</small>{{ carried }}</p>
                <div v-if="lorasOff" class="gdo__issue is-note" role="status">
                  {{ t.carried.lorasOff(lorasOff) }}
                  <div class="gdo__fixes">
                    <button class="btn" type="button" @click="viewLoras"><span>{{ s.dialog.viewLoras }}</span></button>
                  </div>
                </div>
                <div v-for="(issue, index) in blocks" :key="issue.code + index" class="gdo__issue" role="status">
                  <b>{{ roleText.blocked }}</b>
                  {{ issueText(issue) }}
                  <div v-if="fixesOf(issue).length" class="gdo__fixes">
                    <button v-for="id in fixesOf(issue)" :key="id" class="btn" type="button" @click="fix(id, issue)"><span>{{ roleText.fixes[id] }}</span></button>
                  </div>
                </div>
              </section>

              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.brief.workflow }}</h3>
                </header>
                <GenSelect :model-value="plannedRecipe.workflow" :options="workflowOptions" :label="t.brief.workflow" @update:model-value="label => { form.workflow = label; form.workflowChosen = true }" />
                <small class="gtask__hint">{{ modelDefOf(plannedRecipe).name }}</small>
              </section>
            </aside>
          </div>

          <footer class="gtask__foot">
            <!-- 重現原圖：不經過助手，按下去就排入 -->
            <template v-if="picked === 'reproduce'">
              <span class="gdo__footnote" :class="{ 'is-warn': reproduction?.issue }" :role="reproduction?.issue ? 'status' : undefined">{{ reproduction?.issue ? issueText(reproduction.issue) : s.dialog.footReproduce }}</span>
              <label class="gdo__reseed"><input v-model="reseed" type="checkbox" />{{ s.dialog.reseed }}</label>
              <button class="btn" type="button" @click="close"><span>{{ t.common.cancel }}</span></button>
              <button class="btn btn--solid" type="button" :disabled="reproducing || !!reproduction?.issue" :aria-busy="reproducing" @click="runReproduce"><span>{{ it.reproduce.run }}</span></button>
            </template>
            <template v-else>
              <span class="gdo__footnote">{{ mode === 'edit' ? s.dialog.footEdit : s.dialog.footNew }}</span>
              <button class="btn" type="button" @click="close"><span>{{ t.common.cancel }}</span></button>
              <button class="btn btn--solid" type="button" @click="apply"><span>{{ s.dialog.apply }}</span></button>
            </template>
          </footer>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style>
.gtask {
  position: absolute;
  inset: 0;
  z-index: 11;
  display: grid;
  /* 只有一格且高度固定：視窗的 max-height: 100% 才有依據，內容太高時由中間自己捲，不會超出畫面 */
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  padding: 24px;
}

.gtask__shade {
  position: absolute;
  inset: 0;
  background: rgba(8, 8, 12, 0.62);
  backdrop-filter: blur(3px);
}

.gtask__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1080px, 100%);
  /* 畫面高度不夠時，中間的選項自己捲 */
  max-height: 100%;
  border: 1px solid var(--line-strong);
  background: var(--card);
  box-shadow: var(--lift);
  /* 從摘要列的位置放大出來，以左上角為基準換算位移與縮放 */
  transform-origin: 0 0;
}

.gtask__inner {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.gtask__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 20px 12px 26px;
  border-bottom: 1px solid var(--line-strong);
}

.gtask__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  color: var(--on-accent);
  background: var(--accent);
  clip-path: polygon(17% 0, 100% 0, 83% 100%, 0 100%);
}

.gtask__head > div {
  flex: 1;
  min-width: 0;
}

.gtask__head h2 {
  display: inline-block;
  font-size: 20px;
  font-weight: 900;
  line-height: 1.3;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gtask__head p {
  overflow: hidden;
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

/* 兩欄：左邊是做什麼與畫面內容，右邊是會怎麼生成 */
.gtask__body {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  min-height: 0;
  overflow-y: auto;
}

.gtask__main,
.gtask__side {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.gtask__main {
  padding: 2px 26px 16px;
}

.gtask__side {
  padding: 2px 22px 16px;
  border-left: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 2.5%, transparent);
}

.gtask__sec {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
}

.gtask__sec + .gtask__sec {
  border-top: 1px solid var(--line);
}

/* 區塊標題：斜體粗字，後面接說明 */
.gtask__sechead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.gtask__sechead h3 {
  display: inline-block;
  font-size: 14px;
  font-weight: 900;
  transform: skewX(-10deg);
}

.gtask__sechead p {
  flex: 1 1 100%;
  font-size: 12px;
  color: var(--text-3);
}

.gtask__count {
  font-family: var(--font-display);
  font-size: 12px;
  color: var(--text-2);
}

.gtask__label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-height: 18px;
  padding-left: 2px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-2);
}

.gtask__hint {
  padding-left: 2px;
  font-family: var(--font-display);
  font-size: 12px;
  color: var(--text-3);
}

/* ---------- 用途：斜切的方塊，選中的一項主色框、淡底，右上角一塊實心標 ---------- */
.gdo__tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 0 8px;
}

.gdo__tiles.is-two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.gdo__tile {
  position: relative;
  min-height: 72px;
  padding: 9px 14px 10px 16px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  text-align: left;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.gdo__tile > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  transform: skewX(10deg);
}

.gdo__tile strong {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 900;
  line-height: 1.35;
  color: var(--text);
}

.gdo__tile strong svg {
  flex: none;
  color: var(--accent);
}

.gdo__tile small {
  font-size: 12px;
  line-height: 1.5;
}

.gdo__tile:hover,
.gdo__tile:focus-visible {
  border-color: var(--accent);
}

.gdo__tile.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--card));
  box-shadow: inset 0 0 0 1px var(--accent);
}

.gdo__tile.is-on::after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  width: 22px;
  height: 6px;
  background: var(--accent);
}

/* 不經助手的一項：虛線框，和其他用途區分 */
.gdo__tile.is-direct:not(.is-on) {
  border-style: dashed;
}

.gdo__other {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding-left: 2px;
}

.gdo__other > small {
  margin-right: 4px;
  font-size: 12px;
  color: var(--text-3);
}

/* ---------- 出場角色：這個視窗裡是次要設定，壓低高度 ---------- */
.gtask__cast {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}

.gtask__member {
  position: relative;
  min-width: 0;
}

.gtask__char,
.gtask__add {
  display: flex;
  align-items: center;
  width: 100%;
  border: 1px solid var(--line-strong);
  text-align: left;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.gtask__char {
  gap: 12px;
  height: 64px;
  overflow: hidden;
  background: var(--card-hover);
}

.gtask__add {
  height: 52px;
}

.gtask__char:hover,
.gtask__char:focus-visible {
  border-color: var(--accent);
}

.gtask__char i {
  flex: none;
  align-self: stretch;
  width: 54px;
  clip-path: polygon(0 0, 100% 0, 76% 100%, 0 100%);
}

.gtask__char > span {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* 右上角留給移除鈕 */
  padding: 4px 32px 4px 0;
}

.gtask__char strong {
  overflow: hidden;
  font-size: 14px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gtask__char small {
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.gtask__char code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

/* 卡片右上角：移除 */
.gtask__member-tools {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.gtask__member-tools button {
  height: 22px;
  padding: 0 7px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-size: 11.5px;
  color: var(--text-2);
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.gtask__member-tools button:hover,
.gtask__member-tools button:focus-visible {
  border-color: var(--accent);
  color: var(--accent);
}

.gtask__member-tools .gtask__x {
  display: grid;
  place-items: center;
  width: 22px;
  padding: 0;
}

.gtask__member-tools .gtask__x:hover {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}

.gtask__add {
  justify-content: center;
  gap: 9px;
  border-style: dashed;
  background: color-mix(in srgb, var(--text) 4%, transparent);
  font-size: 13.5px;
  color: var(--text-2);
}

.gtask__add:hover,
.gtask__add:focus-visible {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

/* ---------- 參考圖：等寬排成一列 ---------- */
.gtask__slots {
  display: grid;
  grid-template-columns: repeat(var(--slots, 3), minmax(0, 1fr));
  gap: 10px 6px;
}

.gtask__slot {
  --gslot-h: 92px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

/* 欄位名稱已經寫在上面，空插槽裡只留加號 */
.gtask__slot .gslot:not(.is-filled) .gslot__name {
  display: none;
}

.gtask__slot .gslot:not(.is-filled) .gslot__plus {
  inset: 0;
}

/* 參考圖的用途：送進生成用強調色，只給助手看用淡色；排在標題列最右邊 */
.gtask__role {
  margin-left: auto;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
  color: var(--text-3);
  transform: skewX(-10deg);
}

.gtask__role.is-input {
  border-color: color-mix(in srgb, var(--ok) 55%, transparent);
  color: var(--ok);
}

/* ---------- 右欄：會這樣生成 ---------- */
.gdo__how {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 7px 12px;
  margin: 0;
  font-size: 13px;
}

.gdo__how dt {
  font-size: 12.5px;
  color: var(--text-2);
}

.gdo__how dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.gdo__how dd.is-none {
  color: var(--text-3);
}

.gdo__pic {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.gdo__pic i {
  flex: none;
  width: 14px;
  height: 18px;
  background: var(--card-hover);
}

.gdo__fid {
  flex: none;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  font-size: 11px;
  line-height: 16px;
  color: var(--text-2);
}

.gdo__carried {
  font-family: var(--font-display);
  font-size: 12px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  color: var(--text-3);
}

.gdo__carried small {
  margin-right: 8px;
  font-family: var(--font-sans);
  font-size: 12px;
  color: var(--accent);
}

/* 擋下生成的問題與帶入時停用的 LoRA：左邊一條色帶，附一鍵修正 */
.gdo__issue {
  padding: 8px 10px 10px 12px;
  border-left: 3px solid var(--warn);
  background: color-mix(in srgb, var(--warn) 9%, transparent);
  font-size: 12.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.gdo__issue.is-note {
  border-left-color: var(--line-strong);
  background: color-mix(in srgb, var(--text) 4%, transparent);
}

.gdo__issue b {
  display: block;
  font-weight: 700;
  color: var(--warn);
}

.gdo__fixes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.gdo__fixes .btn {
  height: 28px;
  padding: 0 12px;
  font-size: 12.5px;
}

/* ---------- 底部 ---------- */
.gtask__foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 26px 14px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.gdo__footnote {
  flex: 1 1 auto;
  min-width: 0;
  margin-right: auto;
  font-size: 12px;
  color: var(--text-3);
}

.gdo__footnote.is-warn {
  color: var(--warn);
}

.gdo__reseed {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-right: 6px;
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--text-2);
  cursor: pointer;
}

.gdo__reseed input {
  accent-color: var(--accent);
}

.gtask__foot .btn {
  flex: none;
}

@media (max-width: 900px) {
  .gtask {
    padding: 10px;
  }

  .gtask__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .gtask__side {
    border-top: 1px solid var(--line);
    border-left: 0;
  }

  .gtask__slots {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gdo__tiles,
  .gdo__tiles.is-two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
