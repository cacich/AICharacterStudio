<script setup lang="ts">
import { computed } from 'vue'
import { useCharactersStore } from '../../data/charactersStore'
import { diffTags, joinTags, useGenerateStore, type ParamChange, type PromptVersion } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { notify } from './genUi'
import AssistantMarkdown from './AssistantMarkdown.vue'

const props = defineProps<{ version: PromptVersion }>()
const emit = defineEmits<{
  /** 套用這一版並切到手動配方 */
  manual: [id: number]
}>()

const t = text
const gen = useGenerateStore()

const base = computed(() => gen.versionOf(props.version.base))
const characters = useCharactersStore()
const plan = computed(() => props.version.plan)
const imageSlots = computed(() => plan.value ? gen.generationSlots(plan.value.recipe).filter(k=>plan.value!.recipe.images[k]) : [])
const busy = computed(() => gen.ws.value.thinking || gen.submitting.has(gen.ws.value.id))
const isCurrent = computed(() => gen.ws.value.current === props.version.id)

/** 標籤加上和上一版相比的狀態：新增的留在原位標色，移除的排在最後劃掉 */
function marked(next: string[], before: string[] | undefined) {
  if (!before) return { tags: next.map((tag) => ({ tag, state: 'same' })), added: 0, removed: 0 }
  const diff = diffTags(before, next)
  return {
    tags: [...next.map((tag) => ({ tag, state: diff.added.has(tag.toLowerCase()) ? 'added' : 'same' })), ...diff.removed.map((tag) => ({ tag, state: 'removed' }))],
    added: diff.added.size,
    removed: diff.removed.length,
  }
}

const positive = computed(() => marked(props.version.positive, base.value?.positive))
const negative = computed(() => marked(props.version.negative, base.value?.negative))

const CHANGE_LABEL: Record<ParamChange['key'], string> = { model: 'Model', size: 'Size', steps: 'Steps', cfg: 'CFG', sampler: 'Sampler', seed: 'Seed', lora: 'LoRA' }
const changeLabel = (change: ParamChange) => (change.key === 'lora' ? `LoRA ${change.name}` : CHANGE_LABEL[change.key])
const changeValue = (change: ParamChange, value: string | number) => (change.key === 'seed' && value === -1 ? t.value.common.random : String(value))

async function copy() {
  const v = props.version
  try {
    const pos = v.plan?.recipe.positive ?? joinTags(v.positive)
    const neg = v.plan?.recipe.negative ?? joinTags(v.negative)
    await navigator.clipboard.writeText(v.usesNegative ? `${pos}\n\nNegative: ${neg}` : pos)
  } catch {
    /* 原型：剪貼簿不可用時仍顯示回饋 */
  }
  notify(t.value.common.copied)
}

function adopt() {
  gen.restore(props.version.id)
  notify(t.value.toast.restored(props.version.id))
}
</script>

<!-- 提示詞提案：一版提示詞、和上一版的差異、調了哪些參數、為什麼 -->
<template>
  <article class="gprop" :class="{ 'is-current': isCurrent }">
    <header class="gprop__head">
      <b class="gprop__v"><span>v{{ version.id }}</span></b>
      <h4>{{ plan ? '生成方案' : t.proposal.title }}</h4>
      <small>{{ base ? t.proposal.versus(base.id) : t.proposal.first }}</small>
      <em v-if="isCurrent">{{ t.proposal.current }}</em>
    </header>
    <dl v-if="plan?.direction" class="gprop__direction">
      <dt>沿用的風格</dt><dd><AssistantMarkdown :text="plan.direction.preserved" /></dd>
      <dt>依你要求改動</dt><dd><AssistantMarkdown :text="plan.direction.changed" /></dd>
      <dt>AI 自主補足</dt><dd><AssistantMarkdown :text="plan.direction.expanded" /></dd>
    </dl>
    <div class="gprop__actions" aria-label="生成張數">
      <button class="btn btn--solid" type="button" :disabled="busy || version.loraReview?.status === 'pending'" @click="$event.detail < 2 && gen.generate(version.id, 1)">
        <span>{{ t.proposal.one }}</span>
      </button>
      <div class="gprop__batch" role="group" :aria-label="t.proposal.batch">
        <em>{{ t.proposal.batch }}</em>
        <button v-for="n in [4, 8]" :key="n" class="btn" type="button" :aria-label="`${t.proposal.batch} ${t.round.images(n)}`" :disabled="busy || version.loraReview?.status === 'pending'" @click="$event.detail < 2 && gen.generate(version.id, n)">
          <span>{{ n }}</span>
        </button>
      </div>
    </div>

    <section v-if="plan" class="gprop__summary">
      <button v-if="plan.recipe.images.style?.url" class="gprop__reference" type="button" data-image-zoom
        :aria-label="`放大檢視參考圖 · ${plan.recipe.images.style.label}`">
        <img :src="plan.recipe.images.style.url" :alt="plan.recipe.images.style.label || '本方案參考原圖'" />
      </button>
      <div>
        <b>{{ plan.recipe.workflow || plan.recipe.model }} · {{ version.params.width }} × {{ version.params.height }}</b>
        <p>{{ version.params.steps }} 步 · CFG {{ version.params.cfg }} · {{ version.params.sampler }} / {{ version.params.scheduler }} · Seed {{ version.params.seed === -1 ? t.common.random : version.params.seed }}</p>
        <p v-if="plan.recipe.images.style">助手參考圖 · {{ plan.recipe.images.style.label }}</p>
        <p>生成輸入圖 · {{ imageSlots.map(k=>plan!.recipe.images[k]!.label).join('、') || '未指定' }}</p>
        <p v-for="(input,index) in plan.graph?.inputs" :key="input.node">LoadImage #{{ input.node }} · {{ imageSlots[index] ? plan.recipe.images[imageSlots[index]]?.label : input.image || '工作流預設' }} · {{ input.toSamplers.length ? '連到採樣節點 ' + input.toSamplers.join('、') : '未追蹤到通往成品的採樣節點' }}</p>
        <p v-if="plan.graph?.error">{{ plan.graph.error }}</p>
        <p v-if="version.characterId">角色 · {{ characters.find(version.characterId)?.name || version.characterId }}</p>
        <p v-if="plan.wardrobe">服裝 · {{ t.swap[plan.wardrobe] }}<template v-if="plan.wardrobe === 'gallery'"> · {{ plan.recipe.images.outfit?.label }}</template></p>
        <p v-if="Object.keys(version.params.loras).length">LoRA · {{ Object.entries(version.params.loras).map(([key,value])=>key+' '+value).join('、') }}</p>
      </div>
    </section>
    <component :is="plan?.direction ? 'details' : 'div'" class="gprop__block">
      <template v-if="plan?.direction">
        <summary>查看完整提示詞</summary>
        <h5>Positive</h5><p class="gprop__prompt">{{ plan.recipe.positive }}</p>
        <template v-if="version.usesNegative"><h5>Negative</h5><p class="gprop__prompt">{{ plan.recipe.negative }}</p></template>
      </template>
    <section v-if="!plan?.direction || base" class="gprop__block">
      <h5>
        Positive
        <span v-if="positive.added" class="is-added">+{{ positive.added }}</span>
        <span v-if="positive.removed" class="is-removed">−{{ positive.removed }}</span>
      </h5>
      <p class="gprop__tags">
        <span v-for="item in positive.tags" :key="item.state + item.tag" class="gen-tag" :class="`is-${item.state}`" :title="item.state === 'added' ? t.proposal.added : item.state === 'removed' ? t.proposal.removed : undefined">{{ item.tag }}</span>
      </p>
    </section>

    <section v-if="version.usesNegative && (!plan?.direction || base)" class="gprop__block">
      <h5>
        Negative
        <span v-if="negative.added" class="is-added">+{{ negative.added }}</span>
        <span v-if="negative.removed" class="is-removed">−{{ negative.removed }}</span>
      </h5>
      <p class="gprop__tags is-neg">
        <span v-for="item in negative.tags" :key="item.state + item.tag" class="gen-tag" :class="`is-${item.state}`" :title="item.state === 'added' ? t.proposal.added : item.state === 'removed' ? t.proposal.removed : undefined">{{ item.tag }}</span>
      </p>
    </section>
    </component>

    <section v-if="version.changes.length" class="gprop__block">
      <h5>{{ t.proposal.params }}</h5>
      <ul class="gprop__params">
        <li v-for="change in version.changes" :key="change.key + (change.name ?? '')">
          <b>{{ changeLabel(change) }}</b>
          <s>{{ changeValue(change, change.from) }}</s>
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
          <strong>{{ changeValue(change, change.to) }}</strong>
        </li>
      </ul>
    </section>

    <section v-if="version.loraReview" class="gprop__block" aria-label="LoRA 調整建議">
      <h5>LoRA 調整建議 · {{ {pending:'待確認', accepted:'已套用', dismissed:'已略過'}[version.loraReview.status] }}</h5>
      <div v-for="item in version.loraReview.items" :key="item.file" class="gprop__lora">
        <strong>{{ item.file }}</strong>
        <span>{{ item.previous ? (item.previous.on ? '調整' : '啟用') : '新增' }} · 模型強度
          <template v-if="item.previous">{{ item.previous.strength }} → </template>{{ item.strength }}
          <template v-if="version.params.model === 'krea'"> · CLIP <template v-if="item.previous">{{ item.previous.clip }} → </template>{{ item.clip }}</template>
        </span>
        <p>{{ item.reason }}</p>
      </div>
      <div v-if="version.loraReview.status === 'pending'" class="gprop__actions">
        <button class="btn btn--solid" type="button" :disabled="busy || (!plan && !isCurrent)" @click="gen.confirmLoras(version)"><span>確認套用 LoRA</span></button>
        <button class="btn" type="button" @click="gen.dismissLoras(version)"><span>略過建議</span></button>
      </div>
    </section>
    <AssistantMarkdown v-if="version.note" class="gprop__note" :text="version.note" />

    <footer class="gprop__actions">
      <button class="btn" type="button" @click="emit('manual', version.id)"><span>{{ t.proposal.toManual }}</span></button>
      <button v-if="!isCurrent" class="btn" type="button" @click="adopt"><span>{{ t.proposal.adopt }}</span></button>
      <button class="btn gprop__copy" type="button" :aria-label="t.common.copy" :title="t.common.copy" @click="copy">
        <span>
          <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 5h7v7H5zM9 5V2H2v7h3" /></svg>
        </span>
      </button>
    </footer>
  </article>
</template>

<style>
.gprop {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 14px;
  border: 1px solid var(--line-strong);
  border-left: 3px solid var(--line-strong);
  background: var(--card-hover);
  transition: border-color 0.3s;
}

.gprop__summary { display:flex; gap:12px; align-items:start; font-size:13px; overflow-wrap:anywhere }
.gprop__reference { flex:none; padding:0; border:0; background:transparent }
.gprop__reference img { display:block; width:80px; max-height:100px; object-fit:contain }
.gprop__direction { display:grid;grid-template-columns:max-content 1fr;gap:5px 14px;margin:0 }
.gprop__direction dt { font-weight:700 }.gprop__direction dd { margin:0 }
.gprop__prompt { white-space:pre-wrap;overflow-wrap:anywhere }
.gprop__lora { display: grid; gap: 3px; padding: 6px 0; overflow-wrap: anywhere; }
.gprop.is-current {
  border-left-color: var(--accent);
}

.gprop__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.gprop__v {
  padding: 0 11px;
  font-family: var(--font-display);
  font-size: 17px;
  line-height: 26px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 10%, transparent);
  transform: skewX(-10deg);
  transition:
    background-color 0.3s,
    color 0.3s;
}

.gprop__v span {
  display: block;
  transform: skewX(10deg);
}

.gprop.is-current .gprop__v {
  color: var(--on-accent);
  background: var(--accent);
}

.gprop__head h4 {
  font-size: 15px;
  font-weight: 900;
}

.gprop__head small {
  font-size: 12px;
  color: var(--text-3);
}

.gprop__head em {
  margin-left: auto;
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  color: var(--accent);
}

.gprop__block h5 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 6px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--text-3);
}

.gprop__block h5 span {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}

.gprop__block h5 .is-added {
  color: var(--ok);
}

.gprop__block h5 .is-removed {
  color: var(--bad);
}

.gprop__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gprop__tags.is-neg .gen-tag.is-same {
  color: var(--text-3);
}

.gprop__params {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gprop__params li {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 2px 10px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.gprop__params b {
  font-weight: 600;
  color: var(--text-2);
}

.gprop__params s {
  color: var(--text-3);
}

.gprop__params svg {
  color: var(--text-3);
}

.gprop__params strong {
  color: var(--accent);
}

/* 為什麼這樣改 */
.gprop__note {
  padding: 8px 12px;
  border-left: 2px solid var(--accent);
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-line;
  color: var(--text-2);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.gprop__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 2px 0 0 4px;
}

.gprop__batch {
  display: flex;
  align-items: center;
  margin-right: 4px;
  padding-left: 10px;
  border-left: 1px solid var(--line);
}

.gprop__batch em {
  margin-right: 9px;
  font-size: 12.5px;
  font-style: normal;
  color: var(--text-2);
}

.gprop__batch .btn {
  min-width: 40px;
  padding: 0 11px;
  font-family: var(--font-display);
  font-weight: 700;
}

.gprop__batch .btn + .btn {
  margin-left: -1px;
}

.gprop__copy {
  margin-left: auto;
  padding: 0 10px;
}
</style>
