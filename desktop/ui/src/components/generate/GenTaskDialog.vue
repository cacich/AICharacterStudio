<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { MODELS, castOf, modelOfWorkflow, useGenerateStore, type Recipe, type SessionSetup, type SlotImage } from '../../data/generateStore'
import { text, type TaskKind } from '../../i18n/sections/generate'
import { text as roleText } from '../../i18n/sections/generationRoles'
import { text as setupRoleText } from '../../i18n/sections/genSetupRoles'
import { artwork } from '../refs/art'
import GenAssistantPick from './GenAssistantPick.vue'
import GenComposer from './GenComposer.vue'
import GenSelect from './GenSelect.vue'
import GenSlider from './GenSlider.vue'
import GenSlot from './GenSlot.vue'
import { flipEnter, flipLeave } from './flip'
import { genUi, notify, openCharacters, openPicker, taskOriginRect } from './genUi'
import { TASK_ICON } from './taskIcons'

const t = text
const gen = useGenerateStore()
const { state } = gen
const characters = useCharactersStore()

type Field = 'character' | 'workflow' | 'style' | 'pose' | 'outfit' | 'source' | 'assistant'
type ImageField = 'style' | 'pose' | 'outfit' | 'source'

/** 每種工作內容最相關的選項：標示「建議」，其餘照常顯示 */
const PRIMARY: Record<TaskKind, Field[]> = {
  character: ['character', 'workflow'],
  style: ['style', 'character'],
  pose: ['pose', 'character'],
  text: ['assistant'],
  edit: ['source', 'character'],
}
/** 一場對話最多幾位出場角色（助手那邊也只看這麼多） */
const MAX_CAST = 6

const form = reactive<SessionSetup>({ kind: 'text', characterId: null, castIds: [], workflow: '', style: null, pose: null, outfit: null, source: null, assistant: 'claude' })
const note = ref('')
const attach = ref<SlotImage[]>([])
/** 關閉的動畫期間 genUi.task 已經是 null，畫面要留著原本的內容 */
const mode = ref<'new' | 'edit'>('new')

watch(
  () => genUi.task,
  (task) => {
    if (!task) return
    mode.value = task.mode
    // 新對話：從草稿帶入（別的功能帶過來的角色、工作流會先出現在這裡）；修改：從這一場目前的設定開始
    Object.assign(form, gen.setupOf(task.mode === 'new' ? state.draft : gen.ws.value), { kind: task.kind })
    note.value = ''
    attach.value = []
  },
)

const recommended = (field: Field) => mode.value === 'new' && PRIMARY[form.kind].includes(field)
/** 來源圖在「修改既有的圖」、生成方式需要它，或已經放了一張時出現，放最前面 */
const imageFields = computed<ImageField[]>(() => (form.kind === 'edit' || isInput('source') || form.source ? ['source', 'style', 'pose', 'outfit'] : ['style', 'pose', 'outfit']))

/* ---------- 出場角色：彼此地位相同，關係與位置寫在額外說明 ---------- */
const castIds = computed(() => castOf(form))
const cast = computed(() => castIds.value.flatMap((id, index) => {
  const character = characters.find(id)
  return character ? [{ id, index, character }] : []
}))

function setCast(ids: string[]) {
  const unique = [...new Set(ids)]
  form.characterId = unique[0] ?? null
  form.castIds = unique.slice(1)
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

/* ---------- 工作流、參考圖 ---------- */
const setupRecipe = computed(() => (mode.value === 'new' ? state.draft : gen.ws.value).recipe)
const workflowModelName = (label: string) => MODELS[modelOfWorkflow(label, setupRecipe.value).model].name
const workflowOptions = computed(() => [...new Set([form.workflow, ...gen.workflows.value].filter(Boolean))].map((label) => ({ value: label, label, hint: workflowModelName(label).split(' ')[0] })))

/**
 * 按下確認後這份配方的模型與生成方式（比照 applySetup：換了工作流就跟著工作流的模型，
 * 「修改既有的圖」放了來源圖會改成 Anima 圖生圖），用來標出每張圖是送進生成還是只給助手看
 */
const plannedRecipe = computed<Recipe>(() => {
  const base = setupRecipe.value
  let model = base.model
  let mode = base.settings[model].mode
  if (form.workflow && form.workflow !== base.workflow) {
    const target = modelOfWorkflow(form.workflow, base)
    model = target.model
    const kept = base.settings[model].mode
    mode = target.mode !== 'text' ? target.mode : kept === 'reference' ? 'text' : kept
  }
  if (form.kind === 'edit' && form.source) {
    model = 'anima'
    mode = 'img2img'
  }
  return { ...base, model, settings: { ...base.settings, [model]: { ...base.settings[model], mode } } }
})
const inputs = computed(() => gen.generationSlots(plannedRecipe.value))
const isInput = (field: ImageField) => inputs.value.includes(field)

function pickImage(field: ImageField, origin: HTMLElement) {
  openPicker(field, origin, (image) => (form[field] = image))
}

const close = () => (genUi.task = null)

function confirm() {
  const setup: SessionSetup = { ...form, castIds: [...(form.castIds ?? [])] }
  if (mode.value === 'edit') {
    gen.updateSetup(setup)
    notify(t.value.dialog.applied)
    return close()
  }
  // 只把設定與說明放進新對話畫面，還能再補服裝、附件或改文字；按輸入框的開始對話或交給AI才送出
  gen.prepareDraft(setup)
  genUi.compose = { text: note.value.trim() || t.value.tasks[setup.kind].opener, attach: [...attach.value] }
  close()
}

/* ---------- 轉場：從被點的預設卡片（或設定標籤）展開，關閉時縮回去 ---------- */
const FLIP = { panel: '.gtask__panel', inner: '.gtask__inner', shade: '.gtask__shade' }
const onEnter = (el: Element, done: () => void) => flipEnter(el, done, FLIP, taskOriginRect)
const onLeave = (el: Element, done: () => void) => flipLeave(el, done, FLIP, taskOriginRect)
</script>

<!-- 對話的設定視窗：開新對話前選角色、參考圖、工作流與助手，寫額外說明；進行中的對話也用它改設定 -->
<template>
  <Transition :css="false" @enter="onEnter" @leave="onLeave">
    <div v-if="genUi.task" class="gtask" role="dialog" aria-modal="true" :aria-label="mode === 'edit' ? t.dialog.settings : t.tasks[form.kind].title">
      <div class="gtask__shade" @click="close" />

      <section class="gtask__panel">
        <div class="gtask__inner">
          <header class="gtask__head">
            <span class="gtask__icon">
              <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path :d="TASK_ICON[form.kind]" /></svg>
            </span>
            <div>
              <h2>{{ mode === 'edit' ? t.dialog.settings : t.tasks[form.kind].title }}</h2>
              <p>{{ mode === 'edit' ? t.tasks[form.kind].title : t.tasks[form.kind].desc }}</p>
            </div>
            <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="close">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </header>

          <div class="gtask__body gen-scroll">
            <!-- 左欄：畫面裡有什麼 -->
            <div class="gtask__main">
              <!-- 出場角色 -->
              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.dialog.cast }}</h3>
                  <em v-if="recommended('character')">{{ t.dialog.recommended }}</em>
                  <small v-if="cast.length > 1" class="gtask__count">{{ t.dialog.castCount(cast.length) }}</small>
                  <p>{{ t.dialog.castHint }}</p>
                </header>

                <div class="gtask__cast">
                  <div v-for="member in cast" :key="member.id" class="gtask__member">
                    <button class="gtask__char" type="button" :aria-label="`${t.dialog.change}：${member.character.name}`" :title="t.dialog.change" @click="changeCharacter(member.index)">
                      <!-- 立繪 -->
                      <i :style="{ background: artwork(member.character.hue, member.character.art, 'cover') }" />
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
                      <em v-if="recommended(field)">{{ t.dialog.recommended }}</em>
                      <!-- 這張圖會送進採樣器，還是只給助手觀察 -->
                      <small class="gtask__role" :class="{ 'is-input': isInput(field) }" :title="isInput(field) ? undefined : roleText.observeHint">{{ isInput(field) ? roleText.inputTag : roleText.observeTag }}</small>
                    </p>
                    <GenSlot :name="field" :image="form[field] ?? null" @pick="pickImage(field, $event)" @clear="form[field] = null">
                      <!-- 只有動作參考送進採樣器時，強度才有作用（就是姿勢重繪幅度） -->
                      <GenSlider v-if="field === 'pose' && isInput('pose') && form.pose" v-model="form.pose.strength" inline :min="0" :max="1" :step="0.02" :label="`${t.slots.names.pose} ${t.brief.influence}`" />
                    </GenSlot>
                  </div>
                </div>
                <p class="gtask__split">{{ setupRoleText.split }}</p>
              </section>

              <!-- 額外說明：按填入之後放進新對話的輸入框 -->
              <section v-if="mode === 'new'" class="gtask__sec gtask__note">
                <header class="gtask__sechead">
                  <h3>{{ t.dialog.note }}</h3>
                </header>
                <GenComposer v-model="note" v-model:attach="attach" no-hint :placeholder="t.dialog.notePlaceholder" @submit="confirm" />
              </section>
            </div>

            <!-- 右欄：怎麼生成 -->
            <aside class="gtask__side">
              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.brief.assistant }}</h3>
                  <em v-if="recommended('assistant')">{{ t.dialog.recommended }}</em>
                </header>
                <GenAssistantPick v-model="form.assistant" />
              </section>

              <section class="gtask__sec">
                <header class="gtask__sechead">
                  <h3>{{ t.brief.workflow }}</h3>
                  <em v-if="recommended('workflow')">{{ t.dialog.recommended }}</em>
                </header>
                <GenSelect v-model="form.workflow" :options="workflowOptions" :label="t.brief.workflow" />
                <small class="gtask__hint">{{ workflowModelName(form.workflow) }}</small>
              </section>
            </aside>
          </div>

          <footer class="gtask__foot">
            <button class="btn" type="button" @click="close"><span>{{ t.common.cancel }}</span></button>
            <button class="btn btn--solid" type="button" @click="confirm">
              <span>
                {{ mode === 'edit' ? t.dialog.apply : t.compose.fill }}
                <svg v-if="mode === 'new'" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
              </span>
            </button>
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
  /* 從預設卡片的位置放大出來，以左上角為基準換算位移與縮放 */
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
  padding: 18px 20px 14px 26px;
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
  font-size: 12.5px;
  color: var(--text-2);
}

/* 兩欄：左邊是畫面內容，右邊是生成方式 */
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
  padding: 4px 26px 22px;
}

.gtask__side {
  padding: 4px 22px 22px;
  border-left: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 2.5%, transparent);
}

.gtask__sec {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 0 20px;
}

.gtask__sec + .gtask__sec {
  border-top: 1px solid var(--line);
}

/* 區塊標題：斜體粗字，後面接建議標記與說明 */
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

.gtask__sechead em,
.gtask__label em {
  padding: 0 7px;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
  line-height: 17px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.gtask__hint {
  padding-left: 2px;
  font-family: var(--font-display);
  font-size: 12px;
  color: var(--text-3);
}

/* ---------- 出場角色 ---------- */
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
  height: 92px;
  border: 1px solid var(--line-strong);
  text-align: left;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.gtask__char {
  gap: 12px;
  overflow: hidden;
  background: var(--card-hover);
}

.gtask__char:hover,
.gtask__char:focus-visible {
  border-color: var(--accent);
}

.gtask__char i {
  flex: none;
  align-self: stretch;
  width: 70px;
  clip-path: polygon(0 0, 100% 0, 76% 100%, 0 100%);
}

.gtask__char > span {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* 右上角留給移除鈕 */
  padding: 8px 32px 8px 0;
}

.gtask__char strong {
  overflow: hidden;
  font-size: 14.5px;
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
  gap: 14px 6px;
}

.gtask__slot {
  --gslot-h: 150px;
  display: flex;
  flex-direction: column;
  gap: 8px;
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

.gtask__split {
  padding-left: 2px;
  font-size: 12px;
  color: var(--text-3);
}

.gtask__note {
  gap: 10px;
}

.gtask__foot {
  flex: none;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 26px 14px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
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
}
</style>
