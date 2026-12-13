<script setup lang="ts">
import { ref } from 'vue'
import { characterPrompt } from '../../data/charactersStore'
import { BUILDER_KEYS, joinTags, splitTags, useGenerateStore, type Template } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { genUi, notify } from './genUi'

const t = text
const gen = useGenerateStore()
const { recipe, state } = gen

/** 欄位名稱維持英文（和提示詞的慣用說法一致），旁邊附一個翻譯 */
const TITLES = { quality: 'Quality', identity: 'Identity', appearance: 'Appearance', outfit: 'Outfit', expression: 'Expression', action: 'Action', environment: 'Environment', camera: 'Camera', shot: 'Shot', lighting: 'Lighting', style: 'Style', negative: 'Negative' } as const

/** 把角色的核心 Prompt 填入 Identity、Negative 填入 Negative */
function applyCore() {
  const character = gen.character.value
  if (!character) return notify(t.value.builder.needCharacter)
  recipe.value.builder.identity = characterPrompt(character, recipe.value.castOutfits)
  if (gen.usesNegative.value) recipe.value.builder.negative = character.negative
  notify(t.value.builder.coreApplied)
}

/** 依欄位順序組成一串，覆寫主提示詞 */
function compose() {
  const b = recipe.value.builder
  recipe.value.positive = joinTags(BUILDER_KEYS.filter((key) => key !== 'negative').flatMap((key) => splitTags(b[key])))
  if (gen.usesNegative.value && b.negative.trim()) recipe.value.negative = joinTags(splitTags(b.negative))
  notify(t.value.builder.composed)
}

const templateName = ref('')

function saveTemplate() {
  const name = templateName.value.trim()
  if (!name) return
  gen.saveTemplate(name)
  templateName.value = ''
  notify(t.value.builder.templateSaved(name))
}

function loadTemplate(template: Template) {
  // 模板不帶角色：Identity 留著現在的內容
  Object.assign(recipe.value.builder, { ...template.fields, identity: recipe.value.builder.identity || template.fields.identity })
  notify(t.value.builder.templateLoaded(template.name))
}
</script>

<!-- Prompt Builder：十二個欄位分開寫，再組成主提示詞 -->
<template>
  <section class="gdrawer gbuild" role="dialog" aria-label="Prompt Builder">
    <header class="gdrawer__head">
      <h2>Prompt Builder</h2>
      <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="genUi.drawer = null">
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </header>

    <div class="gdrawer__body gen-scroll">
      <div class="gbuild__templates">
        <h3 class="gen-h">{{ t.builder.templates }}</h3>
        <p>
          <button v-for="template in state.templates" :key="template.id" class="chip" type="button" @click="loadTemplate(template)">{{ template.name }}</button>
        </p>
        <form @submit.prevent="saveTemplate">
          <input v-model="templateName" class="gen-input" type="text" maxlength="30" :placeholder="t.builder.templateName" :aria-label="t.builder.templateName" />
          <button class="btn" type="submit" :disabled="!templateName.trim()"><span>{{ t.builder.saveTemplate }}</span></button>
        </form>
      </div>

      <div class="gbuild__fields">
        <label v-for="key in BUILDER_KEYS.filter(k => k !== 'negative' || gen.usesNegative.value)" :key="key" class="gen-field" :class="{ 'is-wide': key === 'quality' || key === 'identity' || key === 'negative', 'is-neg': key === 'negative' }">
          <span>{{ TITLES[key] }}<small>{{ t.builder.fields[key] }}</small></span>
          <textarea v-model="recipe.builder[key]" class="gen-area" rows="2" spellcheck="false" />
        </label>
      </div>
    </div>

    <footer class="gdrawer__foot">
      <button class="btn" type="button" @click="applyCore"><span>{{ t.builder.applyCore }}</span></button>
      <button class="btn" type="button" @click="gen.resetBuilder()"><span>{{ t.common.clear }}</span></button>
      <button class="btn btn--solid" type="button" @click="compose"><span>{{ t.builder.compose }}</span></button>
    </footer>
  </section>
</template>

<style>
.gbuild__templates {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}

.gbuild__templates p {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gbuild__templates form {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-right: 4px;
}

.gbuild__templates .gen-input {
  flex: 1;
  min-width: 0;
}

.gbuild__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 14px;
}

.gbuild__fields .is-wide {
  grid-column: 1 / -1;
}

.gbuild__fields .is-neg > span {
  color: var(--bad);
}

.gbuild__fields .gen-area {
  min-height: 52px;
}

@media (max-width: 1280px) {
  .gbuild__fields {
    grid-template-columns: 1fr;
  }
}
</style>
