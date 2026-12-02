<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { fail } from '../../data/production'
import { DRAFT_ID, MODELS, genPrefs, useGenerateStore, type IntentId, type SlotImage } from '../../data/generateStore'
import { text, type TaskKind } from '../../i18n/sections/generate'
import { text as intentText } from '../../i18n/sections/generationIntents'
import { issueText } from '../../i18n/sections/generationIssues'
import GenAssistantPick from './GenAssistantPick.vue'
import GenComposer from './GenComposer.vue'
import GenRemixTools from './GenRemixTools.vue'
import { live as workstation } from '../../data/workstation'
import GenSetupChips from './GenSetupChips.vue'
import { genUi, notify, openCharacters, openPicker, openTask } from './genUi'
import { TASK_ICON } from './taskIcons'
import { clearUnsent, unsentText } from './unsent'

const t = text
const it = intentText
const gen = useGenerateStore()
const { state } = gen

// 打到一半的描述放在共用的地方：離開圖片生成再回來還在
const draft = unsentText(() => DRAFT_ID)
const attach = ref<SlotImage[]>([])
const deepReview = ref(false)
const composer = ref<InstanceType<typeof GenComposer>>()
const remix = ref<InstanceType<typeof GenRemixTools>>()

/** 從參考資源帶入原圖時，清單多一組「參考這張圖」 */
const hasArtwork = computed(() => !!(state.draft.recipe.images.style?.artworkId || state.draft.referenceArt || state.draft.originalArtwork))

/** 新對話要找哪個助手（記在草稿上，設定視窗也會帶過去） */
const assistant = computed({ get: () => gen.assistantOf(state.draft).id, set: (id) => gen.switchAssistant(id) })

/** 從別的功能帶進草稿的參數：讓使用者看得到帶了什麼 */
const carried = computed(() => {
  if (state.carried?.target !== DRAFT_ID || !state.carried.parts.some((part) => part.kind === 'params' || part.kind === 'lora')) return ''
  const recipe = state.draft.recipe
  const s = recipe.settings[recipe.model]
  const loras = s.loras.filter((l) => l.on).length
  return [MODELS[recipe.model].name, `${s.width} × ${s.height}`, `${s.steps} steps`, loras ? `LoRA ${loras}` : ''].filter(Boolean).join('・')
})

/** 直接打字送出：等於用「只用文字描述」開一場 */
function start(delegatePlan = false) {
  if (!gen.assistantOf(state.draft).connected) return notify(t.value.toast.needAssistant)
  // 改寫過的草稿不會送出已經放棄的討論方向或換角設定
  const taken = remix.value?.take(draft.value.trim())
  const extra = taken?.touched ? { referencePreset: taken.referencePreset, swap: taken.swap } : {}
  gen.startSession(gen.setupOf(state.draft), draft.value, attach.value, delegatePlan, deepReview.value, extra)
  clearUnsent(DRAFT_ID)
  filled = ''
}

/** 設定視窗或其他按鈕要填進來的文字：接在已經打的內容後面，不會送出 */
watch(
  () => genUi.compose,
  (fill) => {
    if (!fill || state.activeId) return
    genUi.compose = null
    draft.value = draft.value.trim() ? `${draft.value.trimEnd()}\n${fill.text}` : fill.text
    if (fill.attach?.length) attach.value.push(...fill.attach)
    void composer.value?.focus()
  },
  { immediate: true },
)

/* ---------- 預設提示詞：選一筆就填入文字並設定用途，缺什麼才問什麼 ---------- */
/** 上一次由預設填進去的文字：還沒被改掉時，換一筆預設會把它換掉 */
let filled = ''

function fill(line: string) {
  let rest = draft.value
  if (filled && rest.startsWith(filled)) rest = rest.slice(filled.length).replace(/^\n/, '')
  draft.value = rest.trim() ? `${line}\n${rest}` : line
  filled = line
  void composer.value?.focus()
}

/** 選一種工作內容：設定草稿的種類與用途，填入這種工作的開場白 */
function begin(kind: TaskKind, intent: IntentId, changes: Partial<ReturnType<typeof gen.setupOf>> = {}) {
  gen.prepareDraft({ ...gen.setupOf(state.draft), ...changes, kind })
  gen.setIntent(intent)
  fill(t.value.tasks[kind].opener)
}

function pickKind(kind: TaskKind, origin: HTMLElement) {
  const recipe = state.draft.recipe
  if (kind === 'text') return begin('text', 'free')
  // 指定角色：還沒選角色就先選
  if (kind === 'character') {
    if (recipe.characterId) return begin('character', 'character')
    return openCharacters(null, (id) => id && begin('character', 'character', { characterId: id }))
  }
  // 模仿風格、模仿動作、修改既有的圖：缺那一張圖就先選圖
  if (kind === 'style') return recipe.images.style ? begin('style', 'style') : openPicker('style', origin, (image) => begin('style', 'style', { style: image }))
  if (kind === 'pose') return recipe.images.pose ? begin('pose', 'pose') : openPicker('pose', origin, (image) => begin('pose', 'pose', { pose: image }))
  if (recipe.images.source) return begin('edit', 'edit', { source: recipe.images.source })
  openPicker('source', origin, (image) => begin('edit', 'edit', { source: image }))
}

/** 帶入參考作品時不重複列出「模仿風格」「模仿動作」：上面那一組已經有對應的預設 */
const kinds = computed<TaskKind[]>(() => (hasArtwork.value ? ['text', 'character', 'edit'] : ['text', 'character', 'style', 'pose', 'edit']))

/** 參考這張圖的預設：借風格（預設）、借姿勢 */
function fromArtwork(intent: 'style' | 'pose') {
  gen.setIntent(intent)
  fill(t.value.tasks[intent].opener)
}

/** 局部重繪要畫遮罩，只有手動配方做得到：切過去並選好生成方式 */
function toInpaint() {
  gen.setModel('anima')
  gen.setMode('inpaint')
  genPrefs.way = 'manual'
}

function useIdea(line: string) {
  fill(line)
}

/* ---------- 重現原圖：照帶入的原配方直接排入，不經過助手 ---------- */
const reproduction = gen.reproduction
const reproducing = ref(false)

async function reproduce(reseed: boolean) {
  if (reproducing.value || reproduction.value?.issue) return
  reproducing.value = true
  try {
    await gen.reproduce(reseed)
    clearUnsent(DRAFT_ID)
    notify(it.value.reproduce.queued)
  } catch (error) {
    fail(error)
  } finally {
    reproducing.value = false
  }
}
</script>

<!-- 沒有進行中的對話時：一個輸入框，下面是一份預設提示詞清單 -->
<template>
  <div class="gnew gen-scroll">
    <div class="gnew__inner">
      <h2>{{ t.chat.startTitle }}</h2>

      <GenComposer ref="composer" v-model="draft" v-model:attach="attach" v-model:deep-review="deepReview" large :placeholder="t.chat.placeholder" :submit-label="t.dialog.start" @submit="start()" @delegate="start(true)" @replace-attachment="(original, updated) => remix?.replaced(original, updated)">
        <template #tools>
          <GenAssistantPick v-model="assistant" />
        </template>
      </GenComposer>
      <!-- 換角視窗與改編方向的邏輯沿用這個元件；按鈕改放在下面的預設清單裡 -->
      <GenRemixTools ref="remix" v-model:draft="draft" :attach="attach" :recipe="state.draft.recipe" :swap="false" :discuss="false" @focus="composer?.focus()" @intent="(intent, detail) => gen.setIntent(intent, detail)" />

      <!-- 這場新對話會用的設定；從別的功能帶入的內容也顯示在這裡 -->
      <div class="gnew__setup">
        <small>{{ t.newChat.setup }}</small>
        <GenSetupChips :recipe="state.draft.recipe" @open="openTask('new', 'text', $event)" />
        <p v-if="carried" class="gnew__carried"><small>{{ t.newChat.carriedParams }}</small>{{ carried }}</p>
      </div>

      <!-- 重現原圖：不經過助手 -->
      <section v-if="reproduction" class="gnew__repro" :aria-label="it.reproduce.title">
        <div>
          <strong>{{ it.reproduce.title }}</strong>
          <p>{{ reproduction.exact ? it.reproduce.exact : it.reproduce.approx }}</p>
          <p v-if="reproduction.issue" class="gnew__reproissue" role="status">{{ issueText(reproduction.issue) }}</p>
        </div>
        <div class="gnew__reproactions">
          <button class="btn btn--solid" type="button" :disabled="reproducing || !!reproduction.issue" :aria-busy="reproducing" @click="reproduce(false)"><span>{{ it.reproduce.run }}</span></button>
          <button class="btn" type="button" :disabled="reproducing || !!reproduction.issue" @click="reproduce(true)"><span>{{ it.reproduce.reseed }}</span></button>
        </div>
      </section>

      <h3>{{ it.presets.title }}</h3>
      <p class="gnew__hint">{{ it.presets.hint }}</p>

      <!-- 帶入參考作品：拿這張圖做什麼 -->
      <div v-if="hasArtwork" class="gnew__group">
        <small>{{ it.presets.reference }}</small>
        <button class="chip" type="button" :class="{ 'is-default': state.draft.recipe.intent === 'style' }" @click="fromArtwork('style')">{{ it.presets.styleFrom }}<em>{{ it.presets.defaultTag }}</em></button>
        <button class="chip gthread__swap" type="button" @click="remix?.openSwap()">{{ t.swap.title }}</button>
        <template v-if="workstation">
          <button v-for="key in ['light', 'style', 'camera'] as const" :key="key" class="chip" type="button" @click="remix?.prepareDiscussion(key)">{{ t.referencePresets[key] }}</button>
        </template>
        <button class="chip" type="button" @click="fromArtwork('pose')">{{ it.presets.poseFrom }}</button>
      </div>

      <!-- 一般的起頭方式 -->
      <div class="gnew__presets" :aria-label="it.presets.general">
        <button v-for="kind in kinds" :key="kind" type="button" @click="pickKind(kind, $event.currentTarget as HTMLElement)">
          <span>
            <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path :d="TASK_ICON[kind]" /></svg>
            <strong>{{ t.tasks[kind].title }}</strong>
            <small>{{ t.tasks[kind].desc }}</small>
          </span>
        </button>
        <button type="button" @click="toInpaint">
          <span>
            <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5 9 7l2 2-6.500 6.500H2.500zM10 6l1.500-1.500 2 2L12 8M3 3.500h3M4.500 2v3" /></svg>
            <strong>{{ it.presets.inpaint }}</strong>
            <small>{{ t.manual.modes.inpaint }}・{{ t.ways.manual }}</small>
          </span>
        </button>
      </div>

      <div class="gnew__group">
        <small>{{ it.presets.ideas }}</small>
        <button v-for="line in t.chat.starters" :key="line" class="chip" type="button" @click="useIdea(line)">{{ line }}</button>
      </div>
    </div>
  </div>
</template>

<style>
.gnew {
  display: flex;
  height: 100%;
  min-height: 0;
  padding: 28px 28px 40px;
  overflow-y: auto;
}

/* 內容夠矮時垂直置中；比畫面高就從頂端開始捲 */
.gnew__inner {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  margin: auto;
}

.gnew h2 {
  align-self: flex-start;
  margin-bottom: 18px;
  font-size: clamp(28px, 2.8vw, 40px);
  font-weight: 900;
  line-height: 1.2;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gnew__setup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 12px;
}

.gnew__setup > small,
.gnew__group > small {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
}

.gnew__carried {
  flex: 1 1 100%;
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gnew__carried small {
  font-family: var(--font-sans);
  font-size: 12px;
  color: var(--accent);
}

.gnew h3 {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 34px 0 12px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-2);
}

.gnew h3::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line-strong);
}

/* 預設的工作內容：斜向的卡片 */
.gnew__presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  padding: 0 10px;
}

.gnew__presets button {
  min-height: 118px;
  padding: 14px 16px 14px 18px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  text-align: left;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s,
    translate 0.3s var(--ease-out),
    box-shadow 0.3s;
}

.gnew__presets button > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
  height: 100%;
  transform: skewX(10deg);
}

.gnew__presets svg {
  margin-bottom: auto;
  color: var(--accent);
  transition: color 0.2s;
}

.gnew__presets strong {
  margin-top: 12px;
  font-size: 15px;
  font-weight: 900;
  line-height: 1.3;
  color: var(--text);
  transition: color 0.2s;
}

.gnew__presets small {
  font-size: 12px;
  line-height: 1.5;
}

.gnew__presets button:hover,
.gnew__presets button:focus-visible {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  translate: 0 -4px;
  box-shadow: var(--lift);
}

.gnew__presets button:hover svg,
.gnew__presets button:hover strong,
.gnew__presets button:focus-visible svg,
.gnew__presets button:focus-visible strong {
  color: var(--on-accent);
}

.gnew__hint {
  margin: -4px 0 12px;
  font-size: 12px;
  color: var(--text-3);
}

/* 一組預設：左邊小標，右邊一排可選的提示詞 */
.gnew__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 14px;
}

.gnew__presets + .gnew__group {
  margin-top: 22px;
  margin-bottom: 0;
}

.gnew__group > small {
  margin-right: 5px;
}

.gnew__group .chip em {
  margin-left: 8px;
  font-size: 10.5px;
  font-style: normal;
  color: var(--text-3);
}

/* 目前採用的用途：帶入參考作品時預設是借風格 */
.gnew__group .chip.is-default {
  border-color: var(--accent);
  color: var(--accent);
}

.gnew__group .chip.is-default em {
  color: var(--accent);
}

.gnew__group .chip:not(.is-default) em {
  display: none;
}

/* 重現原圖：不經過助手，直接照原配方排入 */
.gnew__repro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 18px;
  margin-top: 16px;
  padding: 12px 16px;
  border: 1px solid var(--line-strong);
  border-left: 3px solid var(--accent);
  background: var(--card);
}

.gnew__repro > div:first-child {
  flex: 1 1 320px;
  min-width: 0;
}

.gnew__repro strong {
  font-size: 14px;
  font-weight: 900;
}

.gnew__repro p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-2);
}

.gnew__repro .gnew__reproissue {
  color: var(--warn);
}

.gnew__reproactions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

@media (max-width: 900px) {
  .gnew {
    height: auto;
    padding: 24px var(--gutter) 32px;
  }
}
</style>
