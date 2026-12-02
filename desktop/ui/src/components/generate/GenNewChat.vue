<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { DRAFT_ID, genPrefs, useGenerateStore, type IntentId, type SlotImage } from '../../data/generateStore'
import { text, type TaskKind } from '../../i18n/sections/generate'
import { text as summaryText } from '../../i18n/sections/generateSummary'
import GenAssistantPick from './GenAssistantPick.vue'
import GenComposer from './GenComposer.vue'
import GenRemixTools from './GenRemixTools.vue'
import GenSummaryLine from './GenSummaryLine.vue'
import { genUi, notify, openCharacters, openPicker, openTask, type PurposeKey } from './genUi'
import { clearUnsent, unsentText } from './unsent'

const t = text
const gen = useGenerateStore()
const { state } = gen

// 打到一半的描述放在共用的地方：離開圖片生成再回來還在
const draft = unsentText(() => DRAFT_ID)
const attach = ref<SlotImage[]>([])
const deepReview = ref(false)
const composer = ref<InstanceType<typeof GenComposer>>()
const remix = ref<InstanceType<typeof GenRemixTools>>()

/** 新對話要找哪個助手（記在草稿上，設定視窗也會帶過去） */
const assistant = computed({ get: () => gen.assistantOf(state.draft).id, set: (id) => gen.switchAssistant(id) })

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

/** 其他按鈕要填進來的文字：接在已經打的內容後面，不會送出 */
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

/* ---------- 用途：在「這次要做什麼」視窗選好、按套用之後才做，缺什麼才問什麼 ---------- */
/** 上一次由用途填進去的文字：還沒被改掉時，換一個用途會把它換掉 */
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

function pickKind(kind: TaskKind, origin: HTMLElement | null) {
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

/** 參考這張圖：借風格（預設）、借姿勢 */
function fromArtwork(intent: 'style' | 'pose') {
  gen.setIntent(intent)
  fill(t.value.tasks[intent].opener)
}

/** 局部重繪要畫遮罩，只有手動配方做得到：切過去並選好生成方式 */
function toInpaint() {
  gen.setModel('anima', false)
  gen.setMode('inpaint')
  genPrefs.way = 'manual'
}

const summary = ref<InstanceType<typeof GenSummaryLine>>()

function run(purpose: PurposeKey) {
  if (purpose === 'ref:style' || purpose === 'ref:pose') return fromArtwork(purpose === 'ref:style' ? 'style' : 'pose')
  if (purpose === 'ref:swap') return remix.value?.openSwap()
  if (purpose === 'ref:light' || purpose === 'ref:camera') return remix.value?.prepareDiscussion(purpose === 'ref:light' ? 'light' : 'camera')
  if (purpose === 'inpaint') return toInpaint()
  if (purpose.startsWith('kind:')) pickKind(purpose.slice(5) as TaskKind, (summary.value?.$el as HTMLElement | undefined) ?? null)
}

watch(
  () => genUi.purpose,
  (purpose) => {
    if (!purpose || state.activeId) return
    genUi.purpose = null
    run(purpose)
  },
  { immediate: true },
)

/* ---------- 輸入框空著時輪流顯示例句 ---------- */
const example = ref(-1)
const timer = window.setInterval(() => {
  if (draft.value) return
  const count = t.value.chat.starters.length
  example.value = example.value + 1 >= count ? -1 : example.value + 1
}, 4000)
onBeforeUnmount(() => window.clearInterval(timer))
const placeholder = computed(() => {
  const line = t.value.chat.starters[example.value]
  return line ? summaryText.value.example(line) : t.value.chat.placeholder
})
</script>

<!-- 沒有進行中的對話時：一個輸入框，下面一行「這次要做」的摘要，點了打開「這次要做什麼」視窗 -->
<template>
  <div class="gnew gen-scroll">
    <div class="gnew__inner">
      <h2>{{ t.chat.startTitle }}</h2>

      <GenComposer ref="composer" v-model="draft" v-model:attach="attach" v-model:deep-review="deepReview" large :placeholder="placeholder" :label="t.chat.placeholder" :submit-label="t.dialog.start" @submit="start()" @delegate="start(true)" @replace-attachment="(original, updated) => remix?.replaced(original, updated)">
        <template #tools>
          <GenAssistantPick v-model="assistant" />
        </template>
      </GenComposer>
      <!-- 換角視窗與改編方向的邏輯沿用這個元件；入口在「這次要做什麼」視窗 -->
      <GenRemixTools ref="remix" v-model:draft="draft" :attach="attach" :recipe="state.draft.recipe" @focus="composer?.focus()" @intent="(intent, detail) => gen.setIntent(intent, detail)" />

      <GenSummaryLine ref="summary" :recipe="state.draft.recipe" :kind="state.draft.kind" @open="openTask('new', state.draft.kind, $event)" />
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

@media (max-width: 900px) {
  .gnew {
    height: auto;
    padding: 24px var(--gutter) 32px;
  }
}
</style>
