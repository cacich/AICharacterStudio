<script setup lang="ts">
import { computed } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { castOf, type Recipe } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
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
</script>

<!-- 一場對話的設定摘要：角色、工作流、風格參考、動作參考各一個標籤，點了打開設定視窗 -->
<template>
  <div class="gchips">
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
    <button v-for="key in ['style', 'pose', 'outfit'] as const" :key="key" type="button" :class="{ 'is-empty': !recipe.images[key] }" @click="open">
      <span>
        <i v-if="recipe.images[key]" :style="{ background: artwork(recipe.images[key]!.hue, recipe.images[key]!.seed) }" />
        <small>{{ t.slots.names[key] }}</small>
        <b v-if="recipe.images[key]">{{ recipe.images[key]!.label }}</b>
        <b v-else>{{ t.dialog.none }}</b>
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

.gchips button:hover,
.gchips button:focus-visible {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
</style>
