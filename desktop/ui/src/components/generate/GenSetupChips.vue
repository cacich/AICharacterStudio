<script setup lang="ts">
import { computed } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { MODELS, castOf, useGenerateStore, type Recipe, type SlotKey } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { text as roleText } from '../../i18n/sections/generationRoles'
import { text as issueText } from '../../i18n/sections/generationIssues'
import { artwork } from '../refs/art'

const props = defineProps<{ recipe: Recipe }>()

const emit = defineEmits<{
  /** 點了任何一個標籤；帶出被點的元素，設定視窗從它展開 */
  open: [origin: HTMLElement]
}>()

const t = text
const characters = useCharactersStore()
const character = computed(() => (props.recipe.characterId ? characters.find(props.recipe.characterId) : null))
/** 出場的所有角色（多人場景彼此沒有主次） */
const cast = computed(() => castOf(props.recipe).flatMap((id) => characters.find(id) ?? []))
const open = (e: MouseEvent) => emit('open', e.currentTarget as HTMLElement)

/* ---------- 模型與生成方式、每張圖是送進生成還是只給助手看 ---------- */
const gen = useGenerateStore()
const modelMode = computed(() => {
  const mode = props.recipe.settings[props.recipe.model].mode
  return roleText.value.modelMode(MODELS[props.recipe.model].name, issueText.value.modes[mode])
})
/** 這份配方的模型與生成方式會送進採樣器的圖片格 */
const inputs = computed(() => gen.generationSlots(props.recipe))
/** 來源圖：這個生成方式用得到，或已經放了圖才顯示 */
const imageKeys = computed<SlotKey[]>(() => [...(inputs.value.includes('source') || props.recipe.images.source ? ['source' as const] : []), 'style', 'pose', 'outfit'])
/** 生成方式需要、卻還空著（來源圖） */
const missing = (key: SlotKey) => key === 'source' && inputs.value.includes(key) && !props.recipe.images[key]
</script>

<!-- 一場對話的設定摘要：模型與生成方式、角色、工作流、各張參考圖各一個標籤，點了打開設定視窗 -->
<template>
  <div class="gchips">
    <!-- 模型與生成方式由工作流決定，點了一樣打開設定視窗換工作流 -->
    <button type="button" class="gchips__mode" @click="open">
      <span>
        <b :title="modelMode">{{ modelMode }}</b>
      </span>
    </button>
    <button type="button" :class="{ 'is-empty': !character }" @click="open">
      <span>
        <!-- 立繪示意圖；串接後換成 <img> -->
        <i v-if="character" :style="{ background: artwork(character.hue, character.art) }" />
        <small>{{ t.brief.character }}</small>
        <b :title="cast.map((c) => c.name).join('、')">{{ cast.length ? cast.map((c) => c.name).join('、') : t.dialog.none }}</b>
      </span>
    </button>
    <button type="button" :class="{ 'is-empty': !recipe.workflow }" @click="open">
      <span>
        <small>{{ t.brief.workflow }}</small>
        <b :title="recipe.workflow || undefined">{{ recipe.workflow || t.dialog.none }}</b>
      </span>
    </button>
    <button v-for="key in imageKeys" :key="key" type="button" :class="{ 'is-empty': !recipe.images[key], 'is-missing': missing(key) }" @click="open">
      <span>
        <i v-if="recipe.images[key]" :style="{ background: artwork(recipe.images[key]!.hue, recipe.images[key]!.seed) }" />
        <small>{{ t.slots.names[key] }}</small>
        <b v-if="recipe.images[key]" :title="recipe.images[key]!.label">{{ recipe.images[key]!.label }}</b>
        <b v-else>{{ t.dialog.none }}</b>
        <!-- 有圖才標用途：送進採樣器，或只給助手觀察 -->
        <em v-if="recipe.images[key]" class="gchips__role" :class="{ 'is-input': inputs.includes(key) }" :title="inputs.includes(key) ? undefined : roleText.observeHint">{{ inputs.includes(key) ? roleText.inputTag : roleText.observeTag }}</em>
        <em v-else-if="missing(key)" class="gchips__role is-required">{{ roleText.required }}</em>
      </span>
    </button>
  </div>
</template>

<style>
.gchips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
  padding: 0 3px;
}

.gchips button {
  max-width: 100%;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--line-strong);
  font-size: 12.5px;
  color: var(--text);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.gchips button > span {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  transform: skewX(10deg);
}

.gchips i {
  flex: none;
  width: 16px;
  height: 18px;
}

.gchips small {
  flex: none;
  font-size: 11.5px;
  color: var(--text-3);
}

.gchips b {
  max-width: 190px;
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 還沒指定的項目：虛線框，提醒可以補 */
.gchips button.is-empty {
  border-style: dashed;
}

.gchips button.is-empty b {
  color: var(--text-3);
}

/* 生成方式需要卻還空著：警示色框 */
.gchips button.is-missing {
  border-color: var(--warn);
}

/* 模型與生成方式：放最前面，底色略深，和其他設定區分 */
.gchips__mode {
  background: color-mix(in srgb, var(--text) 5%, transparent);
}

/* 生成方式是這顆標籤的重點，不截斷：英文、日文的名稱較長，放不下時整顆換到下一行 */
.gchips .gchips__mode b {
  max-width: none;
  font-weight: 700;
}

/* 圖的用途：送進生成用強調色，只給助手看用淡色 */
.gchips__role {
  flex: none;
  padding: 0 5px;
  border: 1px solid var(--line-strong);
  font-size: 10.5px;
  font-style: normal;
  line-height: 15px;
  white-space: nowrap;
  color: var(--text-3);
}

.gchips__role.is-input {
  border-color: color-mix(in srgb, var(--ok) 55%, transparent);
  color: var(--ok);
}

.gchips__role.is-required {
  border-color: var(--warn);
  color: var(--warn);
}

.gchips button:hover,
.gchips button:focus-visible {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
</style>
