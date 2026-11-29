<script setup lang="ts">
import MaskEditor from "./MaskEditor.vue"
import GenProgress from './GenProgress.vue'
import GenFailure from './GenFailure.vue'
import {live} from "../../data/workstation"
import { computed, ref, watch } from 'vue'
import { motionMs } from '../../composables/motion'
import { castOf, MODELS, MODEL_IDS, RATIOS, SAMPLERS, SCHEDULERS, joinTags, recipeLoraInfo, modelOfWorkflow, splitTags, useGenerateStore, type RecipeLora, type SlotKey } from '../../data/generateStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { artwork } from '../refs/art'
import { useCharactersStore } from '../../data/charactersStore'
import GenBuilder from './GenBuilder.vue'
import GenLoraPicker from './GenLoraPicker.vue'
import GenSelect from './GenSelect.vue'
import GenSlider from './GenSlider.vue'
import GenSlot from './GenSlot.vue'
import { genUi, notify, openCharacters, openPicker, type DrawerKind } from './genUi'

const emit = defineEmits<{
  /** 回 AI 協作 */
  ai: []
}>()

const t = text
const m = messages
const gen = useGenerateStore()
const { recipe, ws } = gen
const characters = useCharactersStore()

/* ---------- 左欄：模型、模式、角色、工作流 ---------- */
const workflow = computed({ get: () => recipe.value.workflow, set: (value) => gen.setWorkflow(value) })
/** 出場角色：多人場景時彼此沒有主次，第一位只是資料上的排序 */
const cast = computed(() => castOf(recipe.value).flatMap((id) => characters.find(id) ?? []))
function setCast(ids: string[]) {
  const unique = [...new Set(ids)]
  recipe.value.characterId = unique[0] ?? null
  if (unique.length > 1) recipe.value.castIds = unique.slice(1)
  else delete recipe.value.castIds
}
const addMember = () => openCharacters(null, (id) => id && setCast([...castOf(recipe.value), id]))
/** 點角色卡換人；在選擇面板按「不指定」等於移除 */
function changeMember(index: number) {
  const ids = castOf(recipe.value)
  openCharacters(ids[index], (id) => {
    if (id) ids[index] = id
    else ids.splice(index, 1)
    setCast(ids)
  })
}
const workflowOptions = computed(() => gen.workflows.value.map((label) => ({ value: label, label:label||'內建配方', hint: MODELS[modelOfWorkflow(label, recipe.value).model].name.split(' ')[0] })))

/* ---------- 提示詞 ---------- */
const negativeOpen = ref(true)

function toggleDrawer(kind: DrawerKind) {
  genUi.drawer = genUi.drawer === kind ? null : kind
}

/* ---------- 圖片素材 ---------- */
function pickSlot(key: SlotKey, origin: HTMLElement) {
  openPicker(key, origin, (image) => (recipe.value.images[key] = image))
}

/** 姿勢圖有接上、而且這個模式用得到，才出現姿勢重繪幅度 */
const poseActive = computed(() => gen.slots.value.includes('pose') && !!recipe.value.images.pose)

/* ---------- LoRA ---------- */
const infoOf = (lora: RecipeLora) => recipeLoraInfo(lora.name)

/** 還沒寫進提示詞的觸發詞 */
function missingTriggers(lora: RecipeLora) {
  const have = splitTags(recipe.value.positive).map((tag) => tag.toLowerCase())
  return (infoOf(lora)?.triggers ?? []).filter((trigger) => !have.includes(trigger.toLowerCase()))
}

function insertTrigger(trigger: string) {
  recipe.value.positive = joinTags([trigger, ...splitTags(recipe.value.positive)])
}

function applyPreset() {
  gen.applyKreaPreset()
  notify(t.value.manual.kreaPresetDone)
}

/* ---------- 採樣與尺寸 ---------- */
const s = gen.settings
const samplerOptions = computed(() => [...new Set([...SAMPLERS, s.value.sampler])].map((value) => ({ value, label: value })))
const schedulerOptions = computed(() => [...new Set([...SCHEDULERS, s.value.scheduler])].map((value) => ({ value, label: value })))
const usesDenoise = computed(() => s.value.mode === 'img2img' || s.value.mode === 'inpaint')

function setRatio(ratio: (typeof RATIOS)[number]) {
  s.value.width = ratio.width
  s.value.height = ratio.height
}

function swapSize() {
  const { width, height } = s.value
  s.value.width = height
  s.value.height = width
}

function onSeed(e: Event) {
  const input = e.target as HTMLInputElement
  const value = Math.round(Number(input.value))
  recipe.value.seed = input.value === '' || Number.isNaN(value) ? -1 : Math.min(4_294_967_295, Math.max(-1, value))
  input.value = String(recipe.value.seed)
}

/* ---------- 批次變體 ---------- */
const variantsOpen = ref(recipe.value.variants.length > 0)

const maskOpen=ref(false)
function addVariant() {
  variantsOpen.value = true
  gen.addVariant()
}

/* ---------- 右欄：成果 ---------- */
/** 使用者點選的那張；null 表示跟著最新的一輪 */
const selectedId = ref<string | null>(null)
const newestFirst = computed(() => [...gen.allImages.value].reverse())
const shown = computed(() => {
  const all = gen.allImages.value
  const latest = gen.ws.value.rounds[gen.ws.value.rounds.length - 1]
  return all.find((x) => x.image.id === selectedId.value) ?? all.find((x) => x.round.id === latest?.id) ?? null
})

// 送出新的一輪就回到最新
watch(
  () => [ws.value.id, ws.value.rounds.length],
  () => (selectedId.value = null),
)

async function submit() {
  notify(t.value.manual.submitted(await gen.submitManual()))
}

const drawerMs = computed(() => motionMs('slide'))
</script>

<!-- 手動配方：左邊選模型與模式，中間是配方，右邊是成果與送出 -->
<template>
  <div class="gman">
    <!-- 左欄 -->
    <aside class="gman__left gen-scroll">
      <p class="gman__ws" :class="{ 'is-draft': !gen.active.value }">
        <i />
        <span>{{ gen.active.value ? gen.active.value.title || t.tasks[gen.active.value.kind].title : t.manual.draft }}</span>
      </p>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.model }}</h3>
        <div class="gman__models" role="radiogroup" :aria-label="t.manual.model">
          <button v-for="id in MODEL_IDS" :key="id" type="button" role="radio" :aria-checked="recipe.model === id" :class="{ 'is-on': recipe.model === id }" @click="gen.setModel(id)">
            <span>
              <strong>{{ MODELS[id].name }}</strong>
              <small>{{ MODELS[id].defaults.steps }} steps・CFG {{ MODELS[id].defaults.cfg }}</small>
            </span>
          </button>
        </div>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.mode }}</h3>
        <div class="gman__modes" role="radiogroup" :aria-label="t.manual.mode">
          <button v-for="mode in gen.model.value.modes" :key="mode" class="tchip" type="button" role="radio" :aria-checked="s.mode === mode" :class="{ 'is-on': s.mode === mode }" @click="gen.setMode(mode)">
            <span>{{ t.manual.modes[mode] }}</span>
          </button>
        </div>
        <!-- Krea：啟用第二階段才有負向提示詞 -->
        <label v-if="recipe.model === 'krea'" class="lform__check gman__stage2">
          <input v-model="s.stage2" type="checkbox" />
          <i />
          <span>{{ t.manual.stage2 }}</span>
        </label>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.brief.character }}</h3>
        <!-- 出場角色：多人場景時排成一列列，彼此沒有主次 -->
        <div v-for="(member, index) in cast" :key="member.id" class="gman__member">
          <button class="gman__char" type="button" :title="t.dialog.change" @click="changeMember(index)">
            <i :style="{ background: artwork(member.hue, member.art) }" />
            <span>
              <strong>{{ member.name }}</strong>
              <code>{{ member.trigger }}</code>
            </span>
          </button>
          <button v-if="cast.length > 1" class="gman__x" type="button" :aria-label="`${t.common.remove} ${member.name}`" :title="t.common.remove" @click="setCast(castOf(recipe).filter((_, i) => i !== index))">
            <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
        </div>
        <button v-if="!cast.length" class="gman__char is-empty" type="button" @click="addMember">
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3v14M3 10h14" /></svg>
          <strong>{{ t.brief.pickCharacter }}</strong>
        </button>
        <button v-else-if="cast.length < 6" class="gman__cast-add" type="button" @click="addMember">+ {{ t.dialog.addCharacter }}</button>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.brief.workflow }}</h3>
        <div class="gman__pad">
          <GenSelect v-model="workflow" :options="workflowOptions" :label="t.brief.workflow" />
        </div>
      </section>
    </aside>

    <!-- 中欄：配方 -->
    <section class="gman__recipe gen-scroll">
      <!-- 提示詞 -->
      <section class="gen-sec">
        <h3 class="gen-h">
          {{ t.manual.prompt }}
          <b v-if="ws.current" class="gside__v">{{ t.manual.version(ws.current) }}</b>
          <em v-if="ws.current && gen.edited.value" class="gside__edited">{{ t.side.edited }}</em>
          <button class="btn gman__builderbtn" type="button" :aria-pressed="genUi.drawer === 'builder'" :class="{ 'btn--solid': genUi.drawer === 'builder' }" @click="toggleDrawer('builder')">
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 3h10M2 7h10M2 11h6" /></svg>
              Prompt Builder
            </span>
          </button>
        </h3>

        <label class="gen-field">
          <span>Positive</span>
          <textarea v-model="recipe.positive" class="gen-area gman__positive" rows="6" spellcheck="false" />
        </label>
        <p v-if="cast.length === 1 && gen.character.value?.appearance.body" class="gen-field"><span>{{ gen.character.value.bodyPromptPosition === 'front' ? '身材比例 · 生成時放在提示詞前段' : '身材比例 · 生成時套用' }}</span>{{ gen.character.value.appearance.body }}</p>

        <div v-if="gen.usesNegative.value" class="gman__neg" :class="{ 'is-open': negativeOpen }">
          <button class="gman__fold" type="button" :aria-expanded="negativeOpen" @click="negativeOpen = !negativeOpen">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
            Negative
            <small v-if="!negativeOpen">{{ recipe.negative }}</small>
          </button>
          <textarea v-if="negativeOpen" v-model="recipe.negative" class="gen-area" rows="3" spellcheck="false" aria-label="Negative" />
        </div>
        <p v-else class="gman__negoff">{{ t.manual.negativeOff }}</p>
      </section>

      <!-- 圖片素材：依模型與模式出現 -->
      <section v-if="gen.slots.value.length" class="gen-sec">
        <h3 class="gen-h">{{ t.manual.images }}</h3>
        <button v-if="live && s.mode==='inpaint' && recipe.images.source?.url" type="button" class="btn" @click="maskOpen=true">繪製遮罩</button>
        <Teleport to="body"><MaskEditor v-if="maskOpen && recipe.images.source" :image="recipe.images.source" @close="maskOpen=false" @save="image=>{recipe.images.source=image;maskOpen=false}" /></Teleport>
        <div class="gman__slots">
          <GenSlot v-for="key in gen.slots.value" :key="key" :name="key" :image="recipe.images[key]" :mask="s.mode === 'inpaint'" @pick="pickSlot(key, $event)" @clear="recipe.images[key] = null" />
        </div>
      </section>

      <!-- LoRA 組合：MOSS 不能掛 LoRA，整區不顯示 -->
      <section v-if="gen.model.value.loraBase" class="gen-sec">
        <h3 class="gen-h">
          {{ t.manual.loras }}
          <em v-if="s.loras.length" class="gman__count">{{ s.loras.filter((l) => l.on).length }} / {{ s.loras.length }}</em>
        </h3>

        <ul v-if="s.loras.length" class="gman__loras" :class="{ 'has-clip': gen.model.value.clip }">
          <li class="gman__lorahead" aria-hidden="true">
            <span />
            <span />
            <span>{{ m.lora.strength }}</span>
            <span v-if="gen.model.value.clip">CLIP</span>
            <span />
          </li>
          <li v-for="lora in s.loras" :key="lora.uid" :class="{ 'is-off': !lora.on }">
            <label class="lform__check">
              <input v-model="lora.on" type="checkbox" :aria-label="lora.name" />
              <i />
            </label>
            <div class="gman__loraname">
              <strong :title="lora.name">{{ lora.name }}</strong>
              <p>
                <template v-if="infoOf(lora)">
                  <span v-if="infoOf(lora)!.type">{{ m.lora.types[infoOf(lora)!.type!] }}</span>
                  <span v-if="infoOf(lora)!.base !== gen.model.value.loraBase" class="is-warn">{{ t.manual.baseMismatch }}</span>
                </template>
                <button v-for="trigger in missingTriggers(lora)" :key="trigger" class="chip" type="button" :title="t.manual.insertTrigger" @click="insertTrigger(trigger)">
                  <svg viewBox="0 0 12 12" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2v8M2 6h8" /></svg>
                  {{ trigger }}
                </button>
              </p>
            </div>
            <GenSlider v-model="lora.weight" inline :min="infoOf(lora)?.strengthRange?.[0] ?? -3" :max="infoOf(lora)?.strengthRange?.[1] ?? 3" :step="0.05" :label="`${lora.name} ${m.lora.strength}`" />
            <GenSlider v-if="gen.model.value.clip" v-model="lora.clip" inline :min="-3" :max="3" :step="0.05" :label="`${lora.name} CLIP`" />
            <button class="gen-ibtn" type="button" :aria-label="`${t.common.remove} ${lora.name}`" :title="t.common.remove" @click="gen.removeLora(lora.uid)">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </li>
        </ul>

        <div class="gman__btns">
          <button class="btn" type="button" :aria-pressed="genUi.drawer === 'loras'" :class="{ 'btn--solid': genUi.drawer === 'loras' }" @click="toggleDrawer('loras')">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
              {{ t.manual.addLora }}
            </span>
          </button>
          <button v-if="recipe.model === 'krea'" class="btn" type="button" @click="applyPreset"><span>{{ t.manual.kreaPreset }}</span></button>
        </div>
      </section>

      <!-- 採樣與尺寸 -->
      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.sampling }}</h3>

        <div class="gman__ratios" role="group" :aria-label="t.manual.ratio">
          <button v-for="ratio in RATIOS" :key="ratio.label" class="tchip" type="button" :class="{ 'is-on': s.width === ratio.width && s.height === ratio.height }" :aria-pressed="s.width === ratio.width && s.height === ratio.height" @click="setRatio(ratio)">
            <span><i class="gman__ratio" :style="{ aspectRatio: `${ratio.width} / ${ratio.height}` }" />{{ ratio.label }}</span>
          </button>
          <button class="gen-ibtn" type="button" :aria-label="t.manual.swap" :title="t.manual.swap" @click="swapSize">
            <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5h9M8.500 2.500 11 5 8.500 7.500M12 9H3M5.500 6.500 3 9l2.500 2.500" /></svg>
          </button>
        </div>

        <div class="gman__grid">
          <GenSlider v-model="s.width" :min="128" :max="gen.model.value.maxSize" :step="16" :label="t.manual.width" />
          <GenSlider v-model="s.height" :min="128" :max="gen.model.value.maxSize" :step="16" :label="t.manual.height" />
          <GenSlider v-model="s.steps" :min="1" :max="150" :step="1" label="Steps" />
          <GenSlider v-model="s.cfg" :min="0" :max="30" :step="0.1" label="CFG" />
          <GenSlider v-if="usesDenoise" v-model="s.denoise" :min="0" :max="1" :step="0.01" label="Denoise" />
          <template v-if="s.mode === 'reference'">
            <GenSlider v-model="s.guidance" :min="0" :max="20" :step="0.1" label="Guidance" />
            <GenSlider v-model="s.referenceStrength" :min="0" :max="3" :step="0.05" label="Reference strength" />
          </template>
          <GenSlider v-if="poseActive" v-model="recipe.images.pose!.strength" :min="0" :max="1" :step="0.01" :label="t.manual.poseDenoise" />
          <GenSlider v-model="recipe.batch" :min="1" :max="8" :step="1" :label="t.manual.batch" />

          <div class="gen-field">
            <span>Seed</span>
            <div class="gman__seed">
              <input class="gsl__num" type="number" min="-1" max="4294967295" step="1" :value="recipe.seed" aria-label="Seed" @change="onSeed" />
              <button class="tchip" type="button" :class="{ 'is-on': recipe.seed === -1 }" :aria-pressed="recipe.seed === -1" @click="recipe.seed = -1">
                <span>{{ t.common.random }}</span>
              </button>
            </div>
          </div>

          <div class="gen-field">
            <span>Sampler</span>
            <div class="gman__pad"><GenSelect v-model="s.sampler" :options="samplerOptions" label="Sampler" /></div>
          </div>
          <div class="gen-field">
            <span>Scheduler</span>
            <div class="gman__pad"><GenSelect v-model="s.scheduler" :options="schedulerOptions" label="Scheduler" /></div>
          </div>
        </div>
      </section>

      <!-- 批次變體：平常收著 -->
      <section class="gen-sec gman__variants" :class="{ 'is-open': variantsOpen }">
        <button class="gman__fold gman__fold--sec" type="button" :aria-expanded="variantsOpen" @click="variantsOpen = !variantsOpen">
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
          {{ t.manual.variants }}
          <em v-if="recipe.variants.length">{{ recipe.variants.length }}</em>
        </button>
        <template v-if="variantsOpen">
          <ul v-if="recipe.variants.length" class="gman__varlist">
            <li v-for="(variant, i) in recipe.variants" :key="variant.uid">
              <input v-model="variant.text" class="gen-input gen-input--mono" type="text" maxlength="300" spellcheck="false" :placeholder="t.manual.variantPlaceholder" :aria-label="`${t.manual.variants} ${i + 1}`" />
              <label>
                <span>{{ t.manual.tasks }}</span>
                <input v-model.number="variant.count" class="gsl__num" type="number" min="1" max="20" step="1" @change="variant.count = Math.min(20, Math.max(1, Math.round(Number(variant.count)) || 1))" />
              </label>
              <button class="gen-ibtn" type="button" :aria-label="`${t.common.remove} ${i + 1}`" :title="t.common.remove" @click="recipe.variants.splice(i, 1)">
                <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
              </button>
            </li>
          </ul>
          <div class="gman__btns">
            <button class="btn" type="button" @click="addVariant">
              <span>
                <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
                {{ t.manual.addVariant }}
              </span>
            </button>
          </div>
        </template>
      </section>
    </section>

    <!-- 右欄：成果 -->
    <section class="gman__result">
      <div class="gman__stage gen-fit">
        <template v-if="shown">
          <button v-if="shown.image.done" :key="shown.image.id" class="gman__big gen-fit__img" type="button" :style="{ '--ar': shown.image.ratio }" :aria-label="t.round.zoom" @click="genUi.lightbox = shown.image.id">
            <!-- 示意圖；串接後換成 <img> -->
            <i :style="{ background: artwork(shown.image.hue, shown.image.art) }" />
          </button>
          <div v-else-if="shown.image.failure" class="gman__failure">
            <GenFailure :message="shown.image.failure" :status="shown.image.jobStatus" :context="t.round.title(shown.round.no) + ' · ' + shown.round.model" />
          </div>
          <div v-else class="gman__big gen-fit__img" :style="{ '--ar': shown.image.ratio }" role="status">
            <GenProgress :image="shown.image" />
          </div>
        </template>
        <!-- 還沒有成果：先看這個尺寸的畫布比例 -->
        <div v-else class="gman__canvas gen-fit__img" :style="{ '--ar': s.width / s.height }">
          <b>{{ s.width }} × {{ s.height }}</b>
        </div>
      </div>

      <p v-if="shown" class="gman__meta">
        <b>{{ t.round.title(shown.round.no) }} #{{ shown.index + 1 }}</b>
        <span v-if="shown.round.version">v{{ shown.round.version }}</span>
        <span>{{ shown.round.width }} × {{ shown.round.height }}</span>
        <span>seed {{ shown.image.seed }}</span>
        <button v-if="gen.active.value" class="gen-link" type="button" @click="emit('ai')">{{ t.manual.askAi }}</button>
      </p>

      <div v-if="newestFirst.length" class="gman__strip gen-scroll" role="group" :aria-label="t.manual.results">
        <button
          v-for="x in newestFirst"
          :key="x.image.id"
          type="button"
          :aria-pressed="x.image.id === shown?.image.id"
          :class="{ 'is-on': x.image.id === shown?.image.id, 'is-wait': !x.image.done && !x.image.failure }"
          :aria-label="`${t.round.title(x.round.no)} #${x.index + 1}`"
          :title="`${t.round.title(x.round.no)} #${x.index + 1}`"
          @click="selectedId = x.image.id"
        >
          <i v-if="x.image.done" :style="{ background: artwork(x.image.hue, x.image.art) }" />
          <b v-else-if="x.image.failure" class="gman__error-mark">!</b>
          <GenProgress v-else :image="x.image" thumbnail />
        </button>
      </div>

      <!-- 固定在底部的送出列 -->
      <footer class="gman__submit">
        <p>
          <b>{{ gen.model.value.name }}</b>
          <span>{{ s.width }} × {{ s.height }}<i />{{ t.manual.summary(gen.totals.value.images, gen.totals.value.tasks) }}</span>
        </p>
        <button class="btn btn--solid" type="button" @click="submit">
          <span>
            {{ t.manual.submit }}
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.500M6.500 2.500 10 6 6.500 9.500" /></svg>
          </span>
        </button>
      </footer>
    </section>

    <!-- 抽屜：從配方欄的右緣滑出來，蓋在成果欄上 -->
    <div class="gman__drawers">
      <Transition name="gdrawer" :duration="drawerMs">
        <GenBuilder v-if="genUi.drawer === 'builder'" key="builder" />
        <GenLoraPicker v-else-if="genUi.drawer === 'loras'" key="loras" />
      </Transition>
    </div>
  </div>
</template>

<style>
.gman {
  display: grid;
  grid-template-columns: clamp(240px, 17vw, 290px) minmax(0, 1fr) minmax(340px, 34%);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}

/* ---------- 左欄 ---------- */
.gman__left {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-height: 0;
  padding: 18px 14px 32px var(--gutter);
  overflow-y: auto;
  border-right: 1px solid var(--line-strong);
  background: var(--card);
}

/* 正在編輯哪一份：某一場對話的配方，或還沒開對話的草稿 */
.gman__ws {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: -8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.gman__ws i {
  flex: none;
  width: 7px;
  height: 7px;
  background: var(--accent);
  transform: skewX(-10deg);
}

.gman__ws.is-draft i {
  background: none;
  box-shadow: inset 0 0 0 1.5px var(--text-3);
}

.gman__ws span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__models {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 5px;
}

.gman__models button {
  padding: 8px 12px 9px;
  border: 1px solid var(--line-strong);
  text-align: left;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.gman__models button > span {
  display: flex;
  flex-direction: column;
  transform: skewX(10deg);
}

.gman__models strong {
  font-family: var(--font-display);
  font-size: 14.5px;
  line-height: 1.3;
  color: var(--text);
}

.gman__models small {
  font-family: var(--font-display);
  font-size: 11.5px;
  color: var(--text-3);
}

.gman__models button:hover {
  border-color: var(--accent);
}

.gman__models button.is-on {
  border-color: var(--accent);
  background: var(--accent);
}

.gman__models button.is-on strong,
.gman__models button.is-on small {
  color: var(--on-accent);
}

.gman__modes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.gman__stage2 {
  margin-top: 11px;
  padding-left: 4px;
}

.gman__char {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  text-align: left;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.gman__char:hover,
.gman__char:focus-visible {
  border-color: var(--accent);
}

.gman__char.is-empty {
  justify-content: center;
  border-style: dashed;
  background: color-mix(in srgb, var(--text) 4%, transparent);
  font-size: 13px;
  color: var(--text-2);
}

.gman__char.is-empty:hover {
  color: var(--accent);
}

.gman__char i {
  flex: none;
  align-self: stretch;
  width: 44px;
  clip-path: polygon(0 0, 100% 0, 74% 100%, 0 100%);
}

.gman__char span {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 6px 8px 6px 0;
}

.gman__char strong {
  overflow: hidden;
  font-size: 13.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__char code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

/* 出場角色：每位一列，可移除 */
.gman__member {
  position: relative;
}

.gman__member:has(.gman__x) .gman__char {
  padding-right: 36px;
}

.gman__member + .gman__member {
  margin-top: 6px;
}

.gman__x {
  position: absolute;
  top: 50%;
  right: 8px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--text-3);
  translate: 0 -50%;
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}

.gman__x:hover {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}

.gman__cast-add {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 30px;
  margin-top: 6px;
  border: 1px dashed var(--line-strong);
  font-size: 12.5px;
  color: var(--text-2);
}

.gman__cast-add:hover {
  border-color: var(--accent);
  color: var(--accent);
}

/* 斜向的控制項左右各留一點空間 */
.gman__pad {
  padding: 0 4px;
}

/* ---------- 中欄：配方 ---------- */
.gman__recipe {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 26px;
  min-width: 0;
  min-height: 0;
  padding: 18px 18px 56px 26px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  border-right: 1px solid var(--line-strong);
  background: var(--bg);
}

.gman__recipe > * {
  flex: none;
}

.gman__builderbtn {
  height: 30px;
  margin: -4px 4px -4px auto;
  font-family: var(--font-display);
  font-weight: 600;
}

.gen-area.gman__positive {
  min-height: 132px;
  max-height: 340px;
}

.gman__neg {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 10px;
}

/* 可收合區塊的標題列 */
.gman__fold {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12.5px;
  text-align: left;
  color: var(--text-2);
  transition: color 0.15s;
}

.gman__fold:hover {
  color: var(--accent);
}

.gman__fold svg {
  flex: none;
  transition: rotate 0.25s var(--ease-out);
}

.gman__fold[aria-expanded='true'] svg {
  rotate: 90deg;
}

.gman__fold small {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.gman__fold--sec {
  font-size: 14px;
  font-weight: 900;
  color: var(--text);
}

.gman__fold--sec em {
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  line-height: 18px;
  color: var(--on-accent);
  background: var(--accent);
}

.gman__negoff {
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-3);
}

.gman__slots {
  --gslot-h: 150px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 150px));
  gap: 10px;
}

.gman__count {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

/* LoRA 組合 */
.gman__loras {
  --cols: 20px minmax(110px, 1.1fr) minmax(150px, 1fr) 28px;
  display: flex;
  flex-direction: column;
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}

.gman__loras.has-clip {
  --cols: 20px minmax(110px, 1.1fr) minmax(140px, 1fr) minmax(140px, 1fr) 28px;
}

.gman__loras li {
  display: grid;
  grid-template-columns: var(--cols);
  align-items: center;
  gap: 12px;
  padding: 7px 4px 7px 6px;
  border-bottom: 1px solid var(--line);
  transition: opacity 0.2s;
}

.gman__loras li.gman__lorahead {
  padding-top: 4px;
  padding-bottom: 4px;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.gman__loras li.is-off > :not(.lform__check):not(.gen-ibtn) {
  opacity: 0.4;
}

.gman__loras .lform__check {
  gap: 0;
}

.gman__loraname {
  min-width: 0;
}

.gman__loraname strong {
  display: block;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__loraname p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  font-size: 11.5px;
  color: var(--text-3);
}

.gman__loraname .is-warn {
  color: var(--warn);
}

.gman__loraname .chip {
  gap: 3px;
  padding: 0 6px;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11px;
}

.gman__btns {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  padding-left: 4px;
}

/* 採樣與尺寸 */
.gman__ratios {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 14px;
  padding-left: 3px;
}

/* 比例的小圖示 */
.tchip i.gman__ratio {
  width: auto;
  height: 12px;
  border: 1.5px solid currentColor;
  border-radius: 0;
  background: none;
}

.gman__ratios .gen-ibtn {
  margin-left: 6px;
}

.gman__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 14px 22px;
}

.gman__seed {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 4px;
}

.gman__seed .gsl__num {
  flex: 1;
  min-width: 0;
  height: 32px;
}

/* 批次變體 */
.gman__variants {
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.gman__varlist {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 12px 0 10px;
  padding: 0;
  list-style: none;
}

.gman__varlist li {
  display: flex;
  align-items: center;
  gap: 10px;
}

.gman__varlist .gen-input {
  flex: 1;
  min-width: 0;
}

.gman__varlist label {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--text-3);
}

.gman__varlist .gsl__num {
  width: 58px;
  height: 32px;
}

.gman__variants.is-open > .gman__btns {
  margin-top: 12px;
}

.gman__variants.is-open > .gman__varlist + .gman__btns {
  margin-top: 0;
}

/* ---------- 右欄：成果 ---------- */
.gman__result {
  grid-column: 3;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--card);
}

.gman__stage {
  flex: 1;
  min-height: 0;
  margin: 18px var(--gutter) 0 20px;
}
.gman__failure { width: 100%; max-height: 100%; overflow: auto; }
.gman__error-mark { color: var(--bad) }

.gman__big {
  position: relative;
  overflow: hidden;
  background: var(--bg-raise);
}

button.gman__big {
  cursor: zoom-in;
}

.gman__big > i {
  position: absolute;
  inset: 0;
  animation: ground-reveal 0.45s var(--ease-out);
}

/* 空的畫布：只有這個尺寸的外框 */
.gman__canvas {
  display: grid;
  place-items: center;
  border: 1px dashed var(--line-strong);
  background: repeating-linear-gradient(-45deg, transparent 0 11px, var(--line) 11px 12px);
  transition: aspect-ratio 0.3s;
}

.gman__canvas b {
  padding: 2px 12px;
  font-family: var(--font-display);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
  background: var(--card);
}

.gman__meta {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  padding: 10px var(--gutter) 0 20px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gman__meta b {
  font-family: var(--font-sans);
  font-size: 13.5px;
  color: var(--text);
}

.gman__meta .gen-link {
  margin-left: auto;
  font-family: var(--font-sans);
}

.gman__strip {
  flex: none;
  display: flex;
  gap: 4px;
  margin: 10px var(--gutter) 0 20px;
  padding-bottom: 6px;
  overflow-x: auto;
}

.gman__strip button {
  position: relative;
  flex: none;
  width: 50px;
  height: 66px;
  overflow: hidden;
  outline: 0 solid var(--accent);
  outline-offset: -3px;
  background: var(--bg-raise);
  transition: outline-width 0.12s;
}

.gman__strip button.is-on,
.gman__strip button:focus-visible {
  outline-width: 3px;
}

.gman__strip button.is-wait {
  background: repeating-linear-gradient(-45deg, transparent 0 6px, var(--line) 6px 7px);
  animation: badge-pulse 1.1s ease-in-out infinite;
}

.gman__strip i {
  position: absolute;
  inset: 0;
}

.gman__submit {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 12px;
  padding: 12px calc(var(--gutter) + 4px) 14px 20px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.gman__submit p {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.gman__submit b {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__submit p span {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gman__submit p i {
  width: 1px;
  height: 10px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.gman__submit .btn {
  flex: none;
  height: 40px;
  padding: 0 22px;
  font-size: 14.5px;
}

/* ---------- 抽屜 ---------- */

/* 疊在成果欄上、超出的部分裁掉：抽屜看起來就是從配方欄的右緣後面滑出來 */
.gman__drawers {
  grid-column: 3;
  grid-row: 1;
  position: relative;
  z-index: 2;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  pointer-events: none;
}

.gdrawer {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--line-strong);
  background: var(--bg-raise);
  box-shadow: var(--lift);
  pointer-events: auto;
}

.gdrawer__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px 12px 24px;
}

.gdrawer__head h2 {
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 700;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gdrawer__head em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.gdrawer__head .gen-ibtn {
  margin-left: auto;
}

.gdrawer__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 14px 20px 24px 24px;
  overflow-y: auto;
}

.gdrawer__body > * {
  flex: none;
}

.gdrawer__foot {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px calc(var(--gutter) + 4px) 14px 24px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.gdrawer-enter-active,
.gdrawer-leave-active {
  transition:
    translate var(--dur-slide) var(--ease-out),
    opacity var(--dur-base);
}

.gdrawer-leave-active {
  transition-timing-function: var(--ease-io), linear;
}

.gdrawer-enter-from,
.gdrawer-leave-to {
  translate: -100% 0;
}

/* 兩個抽屜互換時，離開的那個直接淡掉，不要兩片一起滑 */
.gdrawer-leave-active:not(:only-child) {
  opacity: 0;
  translate: 0 0;
}

@media (max-width: 1180px) {
  .gman {
    grid-template-columns: 228px minmax(0, 1fr) minmax(300px, 32%);
  }
}

@media (max-width: 900px) {
  /* 窄畫面：三欄上下排，整頁一起捲；抽屜蓋滿整個畫面 */
  .gman {
    display: block;
    overflow-y: auto;
  }

  .gman__left,
  .gman__recipe {
    overflow: visible;
    padding: 18px var(--gutter);
    border-right: 0;
    border-bottom: 1px solid var(--line-strong);
  }

  .gman__stage {
    height: 420px;
    flex: none;
  }

  .gman__drawers {
    position: fixed;
    inset: var(--bar-h) 0 0;
    z-index: 12;
  }
}
</style>
