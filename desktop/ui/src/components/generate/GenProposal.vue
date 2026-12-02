<script setup lang="ts">
import { computed, ref } from 'vue'
import { imageUrl, row } from '../../data/production'
import { inputParam } from '../../shared/generationCapabilities'
import { useCharactersStore } from '../../data/charactersStore'
import { diffTags, joinTags, modelDefOf, useGenerateStore, type FixId, type ParamChange, type PromptVersion, type SlotKey } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { text as roleText } from '../../i18n/sections/generationRoles'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { text as characterText } from '../../i18n/sections/characters'
import { text as intentText } from '../../i18n/sections/generationIntents'
import { issueText, text as issueLabels } from '../../i18n/sections/generationIssues'
import type { Issue } from '../../shared/generationCheck'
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

/* ---------- 這次怎麼生成、還不能生成的原因 ---------- */
/** 這一版實際會用來生成的配方（複本；沒有方案的版本用目前的配方加上這一版的參數） */
const recipe = computed(() => gen.planRecipe(props.version))
/** 套用助手回覆時工作站調整或略過的事 */
const planNotes = computed(() => (props.version.plan?.notes ?? []).map((note) => {
  const t = intentText.value.planNotes
  if (note.code === 'workflow-switched') return t.workflowSwitched
  if (note.code === 'reissued') return t.reissued
  if (note.code === 'loras-dropped') return t.lorasDropped(Number(note.value))
  return t.modeFallback(issueLabels.value.modes[note.value as 'text'] ?? String(note.value))
}))
/** 用途與對原圖的保真度；舊方案沒有記用途就不顯示 */
const purpose = computed(() => {
  const r = recipe.value
  const fidelity = gen.fidelityOf(r)
  return { intent: r.intent, fidelity, approxWhy: fidelity === 'approx' && modelDefOf(r).modes.length === 1 ? intentText.value.approxWhy(modelDefOf(r).name) : '' }
})
const SLOT_ORDER: SlotKey[] = ['source', 'character', 'outfit', 'pose', 'style']
const failedUrls = ref(new Set<string>())
function savedInputUrl(key: SlotKey) {
  if (key === 'style' || !plan.value) return ''
  const field = inputParam(key)
  for (const round of gen.ws.value.rounds) {
    if (round.version !== props.version.id || round.source !== 'ai') continue
    for (const image of round.images) {
      const id = row(image.jobId || image.id)?.data[field]
      if (typeof id === 'string' && !failedUrls.value.has(imageUrl(id))) return imageUrl(id)
    }
  }
  return ''
}
const how = computed(() => {
  const r = recipe.value
  const s = r.settings[r.model]
  const fed = gen.generationSlots(r)
  const filled = (keys: SlotKey[]) => keys.filter((key) => r.images[key]).map((key) => {
    const image = r.images[key]!
    const url = image.url && !failedUrls.value.has(image.url) ? image.url : fed.includes(key) ? savedInputUrl(key) : ''
    return { key, image, url }
  })
  return {
    model: modelDefOf(r).name,
    mode: s.mode,
    denoise: s.mode === 'img2img' || s.mode === 'inpaint' ? Number(s.denoise.toFixed(2)) : null,
    imageGroups: [
      { role: 'inputs' as const, items: filled(fed) },
      { role: 'observes' as const, items: filled(SLOT_ORDER.filter((key) => !fed.includes(key))) },
    ].filter(group => group.role === 'inputs' || group.items.length),
  }
})
const issues = computed(() => gen.planIssues(props.version))
const blocks = computed(() => issues.value.filter((issue) => issue.level === 'block'))
const warns = computed(() => issues.value.filter((issue) => issue.level !== 'block'))
const issueGroups = computed(() => [
  { kind: 'block', title: roleText.value.blocked, list: blocks.value },
  { kind: 'warn', title: roleText.value.notice, list: warns.value },
].filter((group) => group.list.length))
const issuesId = computed(() => `gprop-issues-${props.version.id}`)
/** 每個問題可以一鍵套用的修正；沒有方案的版本不能就地修正 */
const fixes = computed(() => {
  const map = new Map<Issue, FixId[]>()
  if (props.version.plan) for (const issue of issues.value) map.set(issue, gen.fixesFor(issue, props.version))
  return map
})
const fixedNote = computed(() => {
  const applied = props.version.plan?.fixes
  if (!applied?.length) return ''
  return roleText.value.fixed([...new Set(applied)].map((id) => roleText.value.fixes[id]).join(issueLabels.value.separator))
})
const cannotGenerate = computed(() => busy.value || props.version.loraReview?.status === 'pending' || blocks.value.length > 0)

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
      <h4>{{ plan ? extraText.plan.title : t.proposal.title }}</h4>
      <small>{{ base ? t.proposal.versus(base.id) : t.proposal.first }}</small>
      <em v-if="isCurrent">{{ t.proposal.current }}</em>
    </header>
    <dl v-if="plan?.direction" class="gprop__direction">
      <dt>{{ extraText.plan.direction.preserved }}</dt><dd><AssistantMarkdown :text="plan.direction.preserved" /></dd>
      <dt>{{ extraText.plan.direction.changed }}</dt><dd><AssistantMarkdown :text="plan.direction.changed" /></dd>
      <dt>{{ extraText.plan.direction.expanded }}</dt><dd><AssistantMarkdown :text="plan.direction.expanded" /></dd>
    </dl>
    <div v-if="issues.length" :id="issuesId" class="gprop__issues" role="status">
      <section v-for="group in issueGroups" :key="group.kind" class="gprop__issue-group" :class="`is-${group.kind}`">
        <h5>{{ group.title }}</h5>
        <div v-for="(issue, index) in group.list" :key="issue.code + index" class="gprop__issue">
          <p>{{ issueText(issue) }}</p>
          <div v-if="fixes.get(issue)?.length" class="gprop__fixes">
            <button v-for="fix in fixes.get(issue)" :key="fix" class="btn" type="button" :disabled="busy" @click="$event.detail < 2 && gen.fixPlan(version, fix, issue)">
              <span>{{ roleText.fixes[fix] }}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
    <p v-if="fixedNote" class="gprop__fixed">{{ fixedNote }}</p>
    <div class="gprop__actions" :aria-label="extraText.plan.count">
      <button class="btn btn--solid" type="button" :disabled="cannotGenerate" :aria-describedby="blocks.length ? issuesId : undefined" @click="$event.detail < 2 && gen.generate(version.id, 1)">
        <span>{{ t.proposal.one }}</span>
      </button>
      <div class="gprop__batch" role="group" :aria-label="t.proposal.batch">
        <em>{{ t.proposal.batch }}</em>
        <button v-for="n in [4, 8]" :key="n" class="btn" type="button" :aria-label="`${t.proposal.batch} ${t.round.images(n)}`" :disabled="cannotGenerate" :aria-describedby="blocks.length ? issuesId : undefined" @click="$event.detail < 2 && gen.generate(version.id, n)">
          <span>{{ n }}</span>
        </button>
      </div>
    </div>

    <section class="gprop__summary">
      <button v-if="plan?.recipe.images.style?.url" class="gprop__reference" type="button" data-image-zoom
        :aria-label="extraText.plan.zoomReference(plan.recipe.images.style.label)">
        <img :src="plan.recipe.images.style.url" :alt="plan.recipe.images.style.label || extraText.plan.referenceAlt" />
      </button>
      <div>
        <template v-if="plan">
          <b>{{ plan.recipe.workflow || plan.recipe.model }} · {{ version.params.width }} × {{ version.params.height }}</b>
          <p>{{ version.params.steps }} {{ extraText.plan.steps }} · CFG {{ version.params.cfg }} · {{ version.params.sampler }} / {{ version.params.scheduler }} · Seed {{ version.params.seed === -1 ? t.common.random : version.params.seed }}</p>
        </template>
        <div class="gprop__how">
          <h5>{{ roleText.how }}</h5>
          <dl>
            <template v-if="purpose.intent">
              <dt>{{ intentText.intent }}</dt>
              <dd>{{ intentText.intents[purpose.intent] }}</dd>
            </template>
            <dt>{{ roleText.mode }}</dt>
            <dd>
              {{ roleText.modelMode(how.model, issueLabels.modes[how.mode]) }}<template v-if="how.denoise !== null"> · {{ issueLabels.fields.denoise }} {{ how.denoise }}</template>
            </dd>
            <template v-for="group in how.imageGroups" :key="group.role">
              <dt>{{ roleText[group.role] }}</dt>
              <dd>
                <ul v-if="group.items.length" class="gprop__images" :class="{ 'is-observe': group.role === 'observes' }">
                  <li v-for="item in group.items" :key="item.key" :title="group.role === 'observes' ? roleText.observeHint : undefined">
                    <button v-if="item.url" type="button" data-image-zoom
                      :aria-label="extraText.plan.zoomReference(item.image.label || roleText.slots[item.key])">
                      <img :src="item.url" :alt="item.image.label || roleText.slots[item.key]" @error="failedUrls.add(item.url)" />
                      <b>{{ roleText.slots[item.key] }}</b>
                      <span>{{ item.image.label }}</span>
                    </button>
                    <template v-else><b>{{ roleText.slots[item.key] }}</b><span>{{ item.image.label }}</span></template>
                  </li>
                </ul>
                <template v-else>{{ roleText.none }}</template>
              </dd>
            </template>
          <template v-if="purpose.fidelity">
              <dt>{{ intentText.fidelity }}</dt>
              <dd class="gprop__fidelity" :class="`is-${purpose.fidelity}`">
                <b>{{ intentText.fidelities[purpose.fidelity].label }}</b>
                <span>{{ purpose.approxWhy || intentText.fidelities[purpose.fidelity].hint }}</span>
              </dd>
            </template>
          </dl>
          <ul v-if="planNotes.length" class="gprop__notes">
            <li v-for="line in planNotes" :key="line">{{ line }}</li>
          </ul>
        </div>
        <template v-if="plan">
        <p v-for="(input,index) in plan.graph?.inputs" :key="input.node">LoadImage #{{ input.node }} · {{ imageSlots[index] ? plan.recipe.images[imageSlots[index]]?.label : input.image || extraText.plan.workflowDefault }} · {{ input.toSamplers.length ? extraText.plan.toSamplers(input.toSamplers) : extraText.plan.noSampler }}</p>
        <p v-if="plan.graph?.error">{{ plan.graph.error }}</p>
        <p v-if="version.characterId">{{ t.brief.character }} · {{ characters.find(version.characterId)?.name || version.characterId }}</p>
        <p v-if="plan.wardrobe">{{ t.swap.outfit }} · {{ t.swap[plan.wardrobe] }}<template v-if="plan.wardrobe === 'gallery'"> · {{ plan.recipe.images.outfit?.label }}</template></p>
        <p v-if="Object.keys(version.params.loras).length">LoRA · {{ Object.entries(version.params.loras).map(([key,value])=>key+' '+value).join(issueLabels.separator) }}</p>
        </template>
      </div>
    </section>
    <component :is="plan?.direction ? 'details' : 'div'" class="gprop__block">
      <template v-if="plan?.direction">
        <summary>{{ extraText.plan.fullPrompt }}</summary>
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

    <section v-if="version.loraReview" class="gprop__block" :aria-label="extraText.loraReview.title">
      <h5>{{ extraText.loraReview.title }} · {{ extraText.loraReview.status[version.loraReview.status] }}</h5>
      <div v-for="item in version.loraReview.items" :key="item.file" class="gprop__lora">
        <strong>{{ item.file }}</strong>
        <span>{{ item.previous ? (item.previous.on ? extraText.loraReview.adjust : extraText.loraReview.enable) : extraText.loraReview.add }} · {{ characterText.file.lora.strength }}
          <template v-if="item.previous">{{ item.previous.strength }} → </template>{{ item.strength }}
          <template v-if="version.params.model === 'krea'"> · CLIP <template v-if="item.previous">{{ item.previous.clip }} → </template>{{ item.clip }}</template>
        </span>
        <p>{{ item.reason }}</p>
      </div>
      <div v-if="version.loraReview.status === 'pending'" class="gprop__actions">
        <button class="btn btn--solid" type="button" :disabled="busy || (!plan && !isCurrent)" @click="gen.confirmLoras(version)"><span>{{ extraText.loraReview.confirm }}</span></button>
        <button class="btn" type="button" @click="gen.dismissLoras(version)"><span>{{ extraText.loraReview.dismiss }}</span></button>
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
.gprop__summary > div { flex:1; min-width:0 }

/* 這次怎麼生成：生成方式、送進生成的圖、只給助手看的圖 */
.gprop__how { margin:6px 0 4px; padding:7px 0 2px; border-top:1px solid var(--line) }
.gprop__how h5 {
  margin: 0 0 5px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--text-3);
}
.gprop__how dl { display:grid; grid-template-columns:max-content minmax(0, 1fr); gap:5px 12px; margin:0 }
.gprop__how dt { font-size:12.5px; color:var(--text-2) }
.gprop__how dd { margin:0; min-width:0 }
.gprop__images { display:flex; flex-wrap:wrap; gap:5px 12px; margin:0; padding:0; list-style:none }
.gprop__images li, .gprop__images button { display:flex; align-items:center; gap:6px; min-width:0; max-width:100% }
.gprop__images button { padding:0; border:0; background:transparent; color:inherit; font:inherit; text-align:start; cursor:zoom-in }
.gprop__images button:hover span, .gprop__images button:focus-visible span { text-decoration:underline }
.gprop__images img { flex:none; width:32px; height:32px; object-fit:cover; border:1px solid var(--line-strong) }
.gprop__images b { flex:none; font-weight:600 }
.gprop__images span { min-width:0; color:var(--text-2); overflow-wrap:anywhere }
.gprop__images.is-observe li { cursor:help }
.gprop__images.is-observe img { opacity:0.7 }
.gprop__images.is-observe b { color:var(--text-2) }
.gprop__notes { margin:6px 0 0; padding:0; list-style:none; font-size:12.5px; color:var(--text-2) }
.gprop__notes li { padding-left:10px; border-left:2px solid var(--line-strong) }
.gprop__notes li + li { margin-top:3px }
.gprop__fidelity { display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 8px }
.gprop__fidelity b { font-weight:600 }
.gprop__fidelity span { color:var(--text-2); overflow-wrap:anywhere }
.gprop__fidelity.is-approx b { color:var(--warn) }

/* 還不能生成／注意：細的左側色條，文字維持一般語氣 */
.gprop__issues { display:flex; flex-direction:column; gap:8px }
.gprop__issue-group { --tone: var(--line-strong); padding:2px 0 2px 12px; border-left:2px solid var(--tone) }
.gprop__issue-group.is-block { --tone: var(--warn) }
.gprop__issue-group h5 { margin:0 0 3px; font-size:12.5px; font-weight:700; color:var(--text-2) }
.gprop__issue-group.is-block h5 { color:var(--warn) }
.gprop__issue + .gprop__issue { margin-top:6px }
.gprop__issue p { margin:0; font-size:13px; line-height:1.6; color:var(--text-2); overflow-wrap:anywhere }
.gprop__fixes { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; padding-left:4px }
.gprop__fixes .btn { height:28px; padding:0 12px; font-size:12.5px }
.gprop__fixed { margin:0; font-size:12px; color:var(--text-3); overflow-wrap:anywhere }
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
