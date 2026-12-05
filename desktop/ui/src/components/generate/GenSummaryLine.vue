<script setup lang="ts">
import { computed } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { castOf, modelDefOf, useGenerateStore, type Recipe, type SlotKey } from '../../data/generateStore'
import { live as workstation } from '../../data/workstation'
import { text, type TaskKind } from '../../i18n/sections/generate'
import { text as summaryText } from '../../i18n/sections/generateSummary'
import { text as intentText } from '../../i18n/sections/generationIntents'
import { text as issueWords } from '../../i18n/sections/generationIssues'
import { text as roleText } from '../../i18n/sections/generationRoles'
import { tileArt } from '../refs/art'

const props = defineProps<{
  recipe: Recipe
  /** 這場對話（或草稿）的工作內容：沒有用途時拿來說明這次要做什麼 */
  kind?: TaskKind
  /** 對話頂部用的矮版 */
  compact?: boolean
}>()

const emit = defineEmits<{
  /** 點了摘要；帶出被點的元素，「這次要做什麼」視窗從它展開 */
  open: [origin: HTMLElement]
}>()

const t = text
const s = summaryText
const gen = useGenerateStore()
const characters = useCharactersStore()

const settings = computed(() => props.recipe.settings[props.recipe.model])

/** 用途；沒有用途時退回工作內容。預設的「只用文字描述」只在真的是純文字生成時才寫出來 */
const purpose = computed(() => {
  const { intent } = props.recipe
  if (intent) return intentText.value.intents[intent]
  if (!props.kind) return ''
  if (props.kind !== 'text') return t.value.tasks[props.kind].title
  return settings.value.mode === 'text' && !images.value.length ? t.value.tasks.text.title : ''
})

const modelMode = computed(() => roleText.value.modelMode(modelDefOf(props.recipe).name, issueWords.value.modes[settings.value.mode]))
const cast = computed(() => castOf(props.recipe).flatMap((id) => characters.find(id) ?? []))
const castNames = computed(() => cast.value.map((c) => c.name).join(issueWords.value.separator))

/** 使用者選了已存的工作流才列出；工作站版本的內建配方（沒有工作流 ID）不算 */
const workflow = computed(() => (workstation ? (props.recipe.workflowId ? props.recipe.workflow : '') : props.recipe.workflow))

/** 放了圖的格子，各自標出送進生成或只給助手看 */
const IMAGE_KEYS: SlotKey[] = ['source', 'style', 'pose', 'outfit']
const inputs = computed(() => gen.generationSlots(props.recipe))
const images = computed(() => IMAGE_KEYS.flatMap((key) => {
  const image = props.recipe.images[key]
  return image ? [{ key, image, input: inputs.value.includes(key) }] : []
}))

/** LoRA：全部啟用時寫數量，有停用的寫成「啟用數/總數」 */
const loras = computed(() => {
  const list = settings.value.loras
  const on = list.filter((lora) => lora.on).length
  if (!list.length) return ''
  return on === list.length ? String(on) : `${on}/${list.length}`
})

/** 會擋下生成的問題數；提示詞由助手寫，空著不算 */
const blocking = computed(() => gen.issuesOf(props.recipe).filter((issue) => issue.level === 'block' && issue.code !== 'prompt-empty').length)
</script>

<!-- 這次要做什麼的一行摘要：只列出有設定的項目，點了打開「這次要做什麼」視窗 -->
<template>
  <button type="button" class="gsum" :class="{ 'gsum--compact': compact }" @click="emit('open', $event.currentTarget as HTMLElement)">
    <em class="gsum__tag"><span>{{ s.line.tag }}</span></em>
    <span class="gsum__body">
      <template v-if="purpose">
        <b class="gsum__intent" :title="purpose">{{ purpose }}</b>
        <i class="gsum__sep" />
      </template>
      <span class="gsum__item gsum__mode"><b :title="modelMode">{{ modelMode }}</b></span>
      <template v-if="cast.length">
        <i class="gsum__sep" />
        <span class="gsum__item is-shrink">
          <i class="gsum__thumb" :style="{ background: tileArt(cast[0].hue, cast[0].art, 'cover') }" />
          <small>{{ t.brief.character }}</small>
          <b :title="castNames">{{ castNames }}</b>
        </span>
      </template>
      <template v-if="workflow">
        <i class="gsum__sep" />
        <span class="gsum__item is-shrink">
          <small>{{ t.brief.workflow }}</small>
          <b :title="workflow">{{ workflow }}</b>
        </span>
      </template>
      <template v-for="entry in images" :key="entry.key">
        <i class="gsum__sep" />
        <span class="gsum__item is-shrink">
          <i class="gsum__thumb" :style="{ background: tileArt(entry.image.hue, entry.image.seed, 'cover') }" />
          <small>{{ t.slots.names[entry.key] }}</small>
          <b :title="entry.image.label">{{ entry.image.label }}</b>
          <em class="gsum__role" :class="{ 'is-input': entry.input }" :title="entry.input ? undefined : roleText.observeHint">{{ entry.input ? roleText.inputTag : roleText.observeTag }}</em>
        </span>
      </template>
      <template v-if="loras">
        <i class="gsum__sep" />
        <span class="gsum__item gsum__loras"><small>LoRA</small><b>{{ loras }}</b></span>
      </template>
      <em v-if="blocking" class="gsum__warn">{{ s.line.issues(blocking) }}</em>
      <span class="gsum__go">
        {{ s.line.change }}
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
      </span>
    </span>
  </button>
</template>

<style>
/* 一行摘要：斜切的整列按鈕，永遠只有一行，放不下時由長的值先省略。左右各留 4px 給斜切出去的角，外框不會撐出容器 */
.gsum {
  display: flex;
  align-items: stretch;
  width: calc(100% - 8px);
  height: 36px;
  margin: 10px 4px 0;
  padding: 0;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  color: var(--text);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.gsum:hover,
.gsum:focus-visible {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--card));
}

/* 最前面的實心標：跟著外框一起斜切 */
.gsum__tag {
  flex: none;
  display: grid;
  place-items: center;
  padding: 0 14px;
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.gsum__tag > span,
.gsum__body {
  transform: skewX(10deg);
}

.gsum__body {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  /* 右邊留空間給反向斜切後突出的角 */
  margin-right: 4px;
  padding: 0 8px 0 12px;
  overflow: hidden;
}

/* 用途：最重要，比其他值晚省略 */
.gsum__intent {
  flex: 0 0.2 auto;
  min-width: 3em;
  overflow: hidden;
  font-weight: 900;
  text-overflow: ellipsis;
}

.gsum__sep {
  flex: none;
  width: 1px;
  height: 16px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.gsum__item {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  color: var(--text-2);
}

.gsum__item small {
  flex: none;
  font-size: 11.5px;
  color: var(--text-3);
}

.gsum__item b {
  min-width: 0;
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  color: var(--text);
}

/* 模型與生成方式：英文、日文較長，必要時才省略 */
.gsum__item.gsum__mode {
  flex: 0 0.4 auto;
  min-width: 4em;
}

/* 角色、工作流、圖片：名稱可能很長，先省略這些 */
.gsum__item.is-shrink {
  flex: 0 1 auto;
}

.gsum__thumb {
  flex: none;
  width: 14px;
  height: 18px;
  background: var(--card-hover);
}

/* 圖的用途：送進生成用強調色，只給助手看用淡色 */
.gsum__role {
  flex: none;
  padding: 0 5px;
  border: 1px solid var(--line-strong);
  font-size: 10.5px;
  font-style: normal;
  line-height: 15px;
  color: var(--text-3);
}

.gsum__role.is-input {
  border-color: color-mix(in srgb, var(--ok) 55%, transparent);
  color: var(--ok);
}

.gsum__warn {
  flex: none;
  padding: 0 6px;
  border: 1px solid var(--warn);
  font-size: 11px;
  font-style: normal;
  line-height: 16px;
  color: var(--warn);
}

.gsum__go {
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--accent);
}

/* 對話頂部的矮版 */
.gsum.gsum--compact {
  height: 30px;
  margin-top: 2px;
  font-size: 12.5px;
}
</style>
