<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DRAFT_ID, MODELS, TASK_KINDS, useGenerateStore, type SlotImage } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import GenAssistantPick from './GenAssistantPick.vue'
import GenComposer from './GenComposer.vue'
import GenRemixTools from './GenRemixTools.vue'
import { live as workstation } from '../../data/workstation'
import GenSetupChips from './GenSetupChips.vue'
import { genUi, notify, openTask } from './genUi'
import { TASK_ICON } from './taskIcons'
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

/** 從參考資源帶入原圖時，和進行中的對話一樣提供換角與三個改編方向 */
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

function useIdea(line: string) {
  draft.value = line
  composer.value?.focus()
}
</script>

<!-- 沒有進行中的對話時：一個輸入框，下面是幾種預設的工作內容 -->
<template>
  <div class="gnew gen-scroll">
    <div class="gnew__inner">
      <h2>{{ t.chat.startTitle }}</h2>

      <GenComposer ref="composer" v-model="draft" v-model:attach="attach" v-model:deep-review="deepReview" large :placeholder="t.chat.placeholder" :submit-label="t.dialog.start" @submit="start()" @delegate="start(true)" @replace-attachment="(original, updated) => remix?.replaced(original, updated)">
        <template #tools>
          <GenAssistantPick v-model="assistant" />
        </template>
        <!-- 從參考資源帶入原圖時：換角與三個改編方向排成一橫列，放在工具列下方 -->
        <template v-if="hasArtwork" #below>
          <GenRemixTools ref="remix" v-model:draft="draft" :attach="attach" :recipe="state.draft.recipe" swap :discuss="workstation" @focus="composer?.focus()" />
        </template>
      </GenComposer>

      <!-- 這場新對話會用的設定；從別的功能帶入的內容也顯示在這裡 -->
      <div class="gnew__setup">
        <small>{{ t.newChat.setup }}</small>
        <GenSetupChips :recipe="state.draft.recipe" @open="openTask('new', 'text', $event)" />
        <p v-if="carried" class="gnew__carried"><small>{{ t.newChat.carriedParams }}</small>{{ carried }}</p>
      </div>

      <h3>{{ t.newChat.presets }}</h3>
      <div class="gnew__presets">
        <button v-for="kind in TASK_KINDS" :key="kind" type="button" @click="openTask('new', kind, $event.currentTarget as HTMLElement)">
          <span>
            <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path :d="TASK_ICON[kind]" /></svg>
            <strong>{{ t.tasks[kind].title }}</strong>
            <small>{{ t.tasks[kind].desc }}</small>
          </span>
        </button>
      </div>

      <div class="gnew__ideas">
        <small>{{ t.newChat.ideas }}</small>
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
.gnew__ideas > small {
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

.gnew__ideas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 22px;
}

.gnew__ideas > small {
  margin-right: 5px;
}

@media (max-width: 900px) {
  .gnew {
    height: auto;
    padding: 24px var(--gutter) 32px;
  }
}
</style>
