<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { isReducedMotion } from '../../composables/useSettings'
import type { ChatItem, Intent, SlotImage } from '../../data/generateStore'
import { genPrefs, useGenerateStore } from '../../data/generateStore'
import GenLightbox from './GenLightbox.vue'
import { text } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { text as summaryText } from '../../i18n/sections/generateSummary'
import GenMessageAttachments from './GenMessageAttachments.vue'
import GenAssistantPick from './GenAssistantPick.vue'
import GenComposer from './GenComposer.vue'
import GenRemixTools from './GenRemixTools.vue'
import { maxChatAttachments, uploadChatImage } from '../../data/chatAttachment'
import GenProposal from './GenProposal.vue'
import AssistantMarkdown from './AssistantMarkdown.vue'
import GenRound from './GenRound.vue'
import GenSummaryLine from './GenSummaryLine.vue'
import { genUi, notify, openTask, remixOptions, type ComposeContext } from './genUi'
import { unsentText } from './unsent'

const emit = defineEmits<{
  /** 切到手動配方 */
  manual: []
}>()

const t = text
const gen = useGenerateStore()
const { state, ws } = gen

const title = computed(() => ws.value.title || t.value.tasks[ws.value.kind].title)
const assistantName = (id: string) => (id === 'manual' ? t.value.proposal.manual : (state.assistants.find((a) => a.id === id)?.name ?? id))
const roundOf = (id: number) => ws.value.rounds.find((round) => round.id === id)

/** 對話裡的系統訊息（回復版本、手動修改記成一版、換助手、改設定） */
function noteText(item: Extract<ChatItem, { kind: 'note' }>) {
  const notes = t.value.chat.notes
  if (item.note === 'setup') return notes.setup
  return item.note === 'assistant' ? notes.assistant(String(item.value)) : notes[item.note](Number(item.value))
}

/* ---------- 標題改名 ---------- */
const renaming = computed(() => genUi.renaming === `head:${ws.value.id}`)
const renameText = ref('')
const renameInput = ref<HTMLInputElement>()

async function startRename() {
  renameText.value = title.value
  genUi.renaming = `head:${ws.value.id}`
  await nextTick()
  renameInput.value?.select()
}

function commitRename() {
  if (!renaming.value) return
  gen.renameSession(ws.value.id, renameText.value)
  genUi.renaming = null
}

/* ---------- 輸入 ---------- */
// 每場對話各記各的未送出文字：切到別場對話或離開圖片生成再回來還在
const draft = unsentText(() => ws.value.id)
const composer = ref<InstanceType<typeof GenComposer>>()
const remix = ref<InstanceType<typeof GenRemixTools>>()
const attach = ref<SlotImage[]>([])
const deepReview = ref(false)
async function appendAnnotation(file: File) {
  if (attach.value.length >= maxChatAttachments) throw Error(extraText.value.attachments.full)
  const image = await uploadChatImage(file, file.name)
  if (attach.value.length >= maxChatAttachments) throw Error(extraText.value.attachments.full)
  attach.value.push({ ...image, annotated: true })
}
const scroller = ref<HTMLElement>()
/** 進來時已經有的訊息不要一則一則浮上來，之後新增的才有進場動畫 */
const live = ref(false)

/** 打字輸入的快速指令：「再試一次」「批量 8 張」這類不用重寫提示詞的要求 */
function parseIntent(message: string): { intent?: Intent; batch?: number } {
  const batch = message.match(/(?:批量|批次|batch|まとめて|一括)\D{0,12}(\d+)/i)
  if (batch) return { intent: 'batch', batch: Math.min(8, Math.max(1, Number(batch[1]))) }
  if (/^(再試一次|再试一次|再來一張|再来一张|try again|retry|もう一度)[。.!！]?$/i.test(message)) return { intent: 'retry' }
  return {}
}

function ready() {
  if (gen.activeAssistant.value.connected) return true
  notify(t.value.toast.needAssistant)
  return false
}

function submit(delegate = false) {
  const message = draft.value.trim()
  // 只貼圖、不打字也可以送出
  if ((!delegate && !message && !attach.value.length) || ws.value.thinking || !ready()) return
  // 改寫過的草稿不會送出已經放棄的討論方向或換角設定
  const taken = remix.value?.take(message)
  if (taken?.touched) ws.value.referencePreset = taken.referencePreset
  const swap = taken?.touched ? taken.swap : {}
  // 快速指令：草稿仍保留那句話才帶上對應的指令
  const intent = !delegate && pendingIntent.value && message.includes(pendingIntent.value.text) ? { intent: pendingIntent.value.intent, batch: 8 } : {}
  pendingIntent.value = null
  // 附帶的整輪檢視或調整回饋：回饋的說明就是送出的這段文字
  const context = pendingContext.value
  pendingContext.value = null
  const extra = context
    ? { ...context.options, feedback: context.options.feedback ? { ...context.options.feedback, note: message } : undefined }
    : {}
  gen.send(message, { ...(delegate ? { delegatePlan: true } : parseIntent(message)), ...intent, ...swap, ...extra, attach: attach.value, deepReview: deepReview.value })
  if (context?.options.feedback && !context.options.reviewOnly) {
    context.options.feedback.round.feedback.sent = true
    context.options.feedback.round.feedback.open = false
  }
  deepReview.value = false
  draft.value = ''
  attach.value = []
}

/** 快速指令只把那句話填進輸入框，按送出才送 */
const pendingIntent = ref<{ intent: Intent; text: string } | null>(null)
const pendingContext = ref<ComposeContext | null>(null)
function fill(text: string) {
  draft.value = draft.value.trim() ? `${draft.value.trimEnd()}\n${text}` : text
  void nextTick(() => composer.value?.focus())
}
function quick(intent: Intent) {
  const line = t.value.chat.quick[intent]
  pendingIntent.value = { intent, text: line }
  fill(line)
}
// 這一場的整輪檢視、調整回饋按鈕要填進來的內容
watch(
  () => genUi.compose,
  (compose) => {
    if (!compose || !gen.active.value) return
    genUi.compose = null
    if (compose.context) pendingContext.value = compose.context
    if (compose.attach?.length) attach.value.push(...compose.attach)
    fill(compose.text)
  },
)

/* ---------- 改編方向：換角與三個討論方向收成一顆，打開「這次要做什麼」視窗選 ---------- */
const remixable = computed(() => {
  const can = remixOptions(ws.value)
  return can.swap || can.discuss
})
// 視窗按套用後交過來的改編方向
watch(
  () => genUi.purpose,
  (purpose) => {
    if (!purpose || !gen.active.value) return
    genUi.purpose = null
    if (purpose === 'remix:swap') remix.value?.openSwap()
    else if (purpose.startsWith('remix:')) remix.value?.prepareDiscussion(purpose.slice(6) as 'style' | 'camera' | 'light')
  },
)

function toManual(id: number) {
  gen.adopt(id)
  notify(t.value.toast.applied(id))
  emit('manual')
}

// 有新訊息、AI 開始或結束思考、一輪跑完時捲到最底
const pending = computed(() => gen.queue.value.running + gen.queue.value.waiting)
watch([() => ws.value.items.length, () => ws.value.thinking, () => pending.value === 0], async () => {
  await nextTick()
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: isReducedMotion() ? 'auto' : 'smooth' })
})

onMounted(async () => {
  // 切到這一場時直接停在最新的地方
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
  await nextTick()
  live.value = true
})
</script>

<!-- 一場進行中的對話：標題與設定摘要、訊息、底部輸入框 -->
<template>
  <div class="gthread">
    <header class="gchat__head">
      <div class="gchat__title">
        <input v-if="renaming" ref="renameInput" v-model="renameText" class="gen-input" type="text" maxlength="60" :aria-label="t.common.rename" @keydown.enter.prevent="commitRename" @blur="commitRename" />
        <button v-else type="button" :title="t.common.rename" @click="startRename">
          <h2>{{ title }}</h2>
          <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M9.5 2.5l2 2L5 11H3V9z" /></svg>
        </button>
      </div>
      <GenAssistantPick :model-value="gen.activeAssistant.value.id" @update:model-value="gen.switchAssistant" />
      <!-- 這一場要做什麼的摘要：點了打開「這次要做什麼」視窗，改完下一版提案就會用新的 -->
      <GenSummaryLine compact :recipe="ws.recipe" :kind="ws.kind" @open="openTask('edit', ws.kind, $event)" />
    </header>

    <div ref="scroller" class="gchat__scroll gen-scroll" :class="{ 'is-live': live }" role="log" aria-live="polite">
      <template v-for="item in ws.items" :key="item.id">
        <div v-if="item.kind === 'user'" class="gmsg gmsg--user">
          <GenMessageAttachments v-if="item.attach?.length" :attachments="item.attach" :annotate="appendAnnotation" :save-label="extraText.attachments.saveToDraft" />
          <div v-if="item.text || item.target || item.chips.length" class="gmsg__bubble">
            <p v-if="item.target" class="gmsg__target">{{ item.target }}</p>
            <p v-if="item.chips.length" class="gmsg__chips"><span v-for="chip in item.chips" :key="chip">{{ chip }}</span></p>
            <p v-if="item.text" class="gmsg__text">{{ item.text }}</p>
          </div>
        </div>

        <div v-else-if="item.kind === 'ai'" class="gmsg gmsg--ai">
          <b class="gen-avatar is-on">{{ assistantName(item.assistant).slice(0, 1) }}</b>
          <div class="gmsg__body">
            <p class="gmsg__who">{{ assistantName(item.assistant) }}</p>
            <AssistantMarkdown class="gmsg__text" :text="item.text" />
            <GenProposal v-if="item.version && gen.versionOf(item.version)" :version="gen.versionOf(item.version)!" @manual="toManual" />
          </div>
        </div>

        <div v-else-if="item.kind === 'round'" class="gmsg gmsg--round">
          <GenRound v-if="roundOf(item.round)" :round="roundOf(item.round)!" />
        </div>

        <p v-else class="gmsg gmsg--note">
          <span>{{ noteText(item) }}</span>
        </p>
      </template>

      <div v-if="ws.thinking" class="gmsg gmsg--ai gmsg--thinking" role="status">
        <b class="gen-avatar is-on">{{ gen.activeAssistant.value.name.slice(0, 1) }}</b>
        <p class="gmsg__dots"><i /><i /><i />{{ t.chat.thinking(gen.activeAssistant.value.name) }}</p>
      </div>
    </div>

    <p v-if="pendingContext" class="gthread__context">
      <small>{{ t.compose.attached }}</small><span>{{ pendingContext.label }}</span>
      <button class="gen-ibtn" type="button" :aria-label="t.compose.remove" :title="t.compose.remove" @click="pendingContext = null">
        <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </p>
    <GenComposer ref="composer" v-model="draft" v-model:attach="attach" v-model:deep-review="deepReview" class="gthread__composer" :placeholder="t.chat.placeholder" :submit-label="t.chat.send" :busy="ws.thinking" @submit="submit()" @delegate="submit(true)" @replace-attachment="(original, updated) => remix?.replaced(original, updated)">
      <template #tools>
        <div class="gchat__quick">
          <GenRemixTools ref="remix" v-model:draft="draft" :attach="attach" :recipe="ws.recipe" @focus="composer?.focus()" @intent="(intent, detail) => gen.setIntent(intent, detail)" />
          <button v-if="remixable" class="chip gthread__remix" type="button" aria-haspopup="dialog" @click="openTask('edit', ws.kind, $event.currentTarget as HTMLElement)">
            {{ summaryText.dialog.remix }}
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4.5 6 7.5l3-3" /></svg>
          </button>
          <template v-if="ws.current && !ws.referencePreset">
          <button v-for="intent in ['retry', 'keep', 'batch'] as const" :key="intent" class="chip" type="button" @click="quick(intent)">{{ t.chat.quick[intent] }}</button>
          </template>
        </div>
      </template>
    </GenComposer>
    <GenLightbox v-if="genPrefs.way === 'ai'" :save-annotation="appendAnnotation" />
  </div>
</template>

<style>
/* 隨訊息附帶的整輪檢視或調整回饋 */
.gthread__context {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 20px -8px 24px;
  font-size: 12.5px;
  color: var(--text-2);
}

.gthread__context small {
  padding: 1px 7px;
  color: var(--on-accent);
  background: var(--accent);
}

.gthread {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

/* 標題列：標題、助手、設定摘要；放不下就把設定摘要折到下一行 */
.gchat__head {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-height: 52px;
  padding: 9px 20px 9px 24px;
  border-bottom: 1px solid var(--line);
}

.gchat__title {
  flex: 1 1 200px;
  min-width: 0;
}

.gchat__title button {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  color: var(--text-3);
  transition: color 0.15s;
}

.gchat__title h2 {
  overflow: hidden;
  font-size: 17px;
  font-weight: 900;
  line-height: 32px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gchat__title svg {
  flex: none;
  opacity: 0;
  transition: opacity 0.15s;
}

.gchat__title button:hover,
.gchat__title button:focus-visible {
  color: var(--accent);
}

.gchat__title button:hover svg,
.gchat__title button:focus-visible svg {
  opacity: 1;
}

.gchat__title .gen-input {
  max-width: 420px;
  font-size: 15px;
  font-weight: 700;
}

.gchat__head .gsum {
  flex: 1 1 100%;
}

.gthread__remix svg {
  flex: none;
}

.gchat__scroll {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  padding: 20px 16px 26px 24px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.gchat__scroll > * {
  flex: none;
}

/* 訊息 */
.gchat__scroll.is-live .gmsg {
  animation: gmsg-in 0.35s var(--ease-out);
}

@keyframes gmsg-in {
  from {
    opacity: 0;
    translate: 0 10px;
  }
}

.gmsg--user {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  padding-left: 15%;
}

.gmsg--user .gmsg__bubble {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
  padding: 9px 14px 10px;
  border-right: 3px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--card));
}

.gmsg__target {
  font-size: 12px;
  font-weight: 700;
  color: var(--accent);
}

.gmsg__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gmsg__chips span {
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--warn) 60%, transparent);
  font-size: 12px;
  line-height: 20px;
  color: var(--warn);
}

.gmsg__text {
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.gmsg--ai {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 12px;
}

.gmsg__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.gmsg__who {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-2);
}

.gmsg--ai .gmsg__text {
  margin-top: -6px;
}

.gmsg--round {
  padding-left: 40px;
}

.gmsg--note {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--text-3);
}

.gmsg--note::before,
.gmsg--note::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}

.gmsg__dots {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  font-size: 13px;
  color: var(--text-2);
}

.gmsg__dots i {
  width: 5px;
  height: 14px;
  background: var(--accent);
  transform: skewX(-10deg);
  animation: gmsg-think 0.9s ease-in-out infinite;
}

.gmsg__dots i:nth-child(2) {
  animation-delay: 0.15s;
}

.gmsg__dots i:nth-child(3) {
  margin-right: 8px;
  animation-delay: 0.3s;
}

@keyframes gmsg-think {
  0%,
  100% {
    opacity: 0.25;
    scale: 1 0.6;
  }
  40% {
    opacity: 1;
    scale: 1 1;
  }
}

/* 底部輸入框 */
.gchat__composer.gthread__composer {
  margin: 0 20px 16px 24px;
}

.gchat__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.gchat__quick .chip:disabled {
  opacity: 0.5;
  cursor: default;
}
.gchat__quick:empty { display: none }
.gthread__composer .gchat__bar { flex-wrap: wrap }

/* 對話區比較窄的時候（兩個側欄都開著）：提示文字讓位給快速指令 */
@container gchat (max-width: 700px) {
  .gthread__composer .gchat__hint {
    display: none;
  }

  .gthread__composer .gchat__bar > .btn {
    margin-left: auto;
  }
}

@media (max-width: 900px) {
  .gthread {
    height: 78vh;
    min-height: 600px;
  }

  .gmsg--user {
    padding-left: 6%;
  }

  .gmsg--round {
    padding-left: 0;
  }
}
</style>
