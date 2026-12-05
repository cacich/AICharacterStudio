<script setup lang="ts">
import GenProgress from './GenProgress.vue'
import { computed, ref, watch } from 'vue'
import { diffTags, useGenerateStore, type PromptVersion } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { text as characterText } from '../../i18n/sections/characters'
import { tileArt } from '../refs/art'
import { genUi, notify } from './genUi'
import { errorText, showError } from '../../data/errorDetails'
import { messages } from '../../i18n'

const emit = defineEmits<{
  /** 切到手動配方 */
  manual: []
  collapse: []
}>()

const t = text
const gen = useGenerateStore()
const { state, ws, recipe } = gen

const assistantName = (id: string) => (id === 'manual' ? t.value.proposal.manual : (state.assistants.find((a) => a.id === id)?.name ?? id))

/** 從版本紀錄點回去看的那一版；null 表示看目前的配方 */
const viewing = ref<number | null>(null)
const viewed = computed(() => gen.versionOf(viewing.value))
watch(
  () => ws.value.current,
  () => (viewing.value = null),
)

const shown = computed(() => {
  const v = viewed.value
  return v ? { positive: v.positive.join(', '), negative: v.negative.join(', '), usesNegative: v.usesNegative } : { positive: recipe.value.positive, negative: recipe.value.negative, usesNegative: gen.usesNegative.value }
})

const history = computed(() =>
  [...ws.value.versions].reverse().map((version) => {
    const base = gen.versionOf(version.base)
    const pos = base ? diffTags(base.positive, version.positive) : null
    const neg = base ? diffTags(base.negative, version.negative) : null
    return { version, added: (pos?.added.size ?? 0) + (neg?.added.size ?? 0), removed: (pos?.removed.length ?? 0) + (neg?.removed.length ?? 0) }
  }),
)

function view(version: PromptVersion) {
  viewing.value = version.id === ws.value.current && !gen.edited.value ? null : viewing.value === version.id ? null : version.id
}

function restore(id: number) {
  gen.restore(id)
  viewing.value = null
  notify(t.value.toast.restored(id))
}

/** 版本的時間：今天只顯示幾點幾分，之前的補上日期 */
const clock = (ms: number) => {
  const d = new Date(ms)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return ms >= new Date().setHours(0, 0, 0, 0) ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

const params = computed<[string, string][]>(() => {
  const s = gen.settings.value
  const list: [string, string][] = [
    ['Model', gen.model.value.name],
    ['Size', `${s.width} × ${s.height}`],
    ['Steps', String(s.steps)],
    ['CFG', String(s.cfg)],
    ['Sampler', `${s.sampler} / ${s.scheduler}`],
    ['Seed', recipe.value.seed === -1 ? t.value.common.random : String(recipe.value.seed)],
  ]
  const on = s.loras.filter((l) => l.on)
  if (on.length) list.push(['LoRA', on.map((l) => `${l.name} ${l.weight}${l.fromCharacter ? ' · CLIP ' + l.clip : ''}`).join('\n')])
  return list
})

const rounds = computed(() => [...ws.value.rounds].reverse())
const pending = computed(() => gen.queue.value.running + gen.queue.value.waiting)
const latestFailed = computed(() => rounds.value[0]?.images.filter(image =>
  image.jobStatus === 'failed' || (!image.jobStatus && image.failure)).length ?? 0)
</script>

<!-- 目前的配方與成果：採用的是第幾版、版本紀錄、主要參數、這一場產出的圖 -->
<template>
  <div class="gside">
    <div class="gai__sidescroll gen-scroll">
      <section class="gen-sec">
        <h3 class="gen-h">
          {{ t.side.recipe }}
          <b v-if="ws.current" class="gside__v">v{{ ws.current }}</b>
          <em v-if="gen.edited.value && ws.current" class="gside__edited">{{ t.side.edited }}</em>
          <button class="gen-ibtn gside__collapse" type="button" :aria-label="`${t.common.collapse} ${t.side.recipe}`" :title="t.common.collapse" @click="emit('collapse')">
            <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5.5 3l4 4-4 4M2 3v8" /></svg>
          </button>
        </h3>

        <p v-if="viewed" class="gside__viewing">
          <b>{{ t.side.viewing(viewed.id) }}</b>
          <button v-if="viewed.id !== ws.current || gen.edited.value" class="gen-link" type="button" @click="restore(viewed.id)">{{ t.side.restore }}</button>
          <button class="gen-link" type="button" @click="viewing = null">{{ t.side.backToCurrent }}</button>
        </p>

        <div class="gside__prompt" :class="{ 'is-empty': !shown.positive }">
          <p v-if="!viewed && gen.character.value?.bodyPromptPosition === 'front' && gen.character.value.appearance.body"><small>{{ characterText.file.appearance.body }} · {{ extraText.recipe.bodyFront }}</small>{{ gen.character.value.appearance.body }}</p>
          <p>{{ shown.positive || t.side.empty }}</p>
          <p v-if="!viewed && gen.character.value?.bodyPromptPosition !== 'front' && gen.character.value?.appearance.body"><small>{{ characterText.file.appearance.body }}</small>{{ gen.character.value.appearance.body }}</p>
          <p v-if="shown.usesNegative && shown.negative" class="is-neg"><small>Negative</small>{{ shown.negative }}</p>
        </div>
      </section>

      <section v-if="history.length" class="gen-sec">
        <h3 class="gen-h">{{ t.side.history }}</h3>
        <ol class="gside__history">
          <li v-for="row in history" :key="row.version.id" :class="{ 'is-current': row.version.id === ws.current, 'is-viewing': row.version.id === viewing }">
            <button type="button" :aria-pressed="row.version.id === viewing" @click="view(row.version)">
              <b>v{{ row.version.id }}</b>
              <span>{{ assistantName(row.version.author) }}</span>
              <em v-if="row.added" class="is-added">+{{ row.added }}</em>
              <em v-if="row.removed" class="is-removed">−{{ row.removed }}</em>
              <time>{{ clock(row.version.createdAt) }}</time>
            </button>
            <button v-if="row.version.id !== ws.current" class="gen-link" type="button" :aria-label="`${t.side.restore} v${row.version.id}`" @click="restore(row.version.id)">{{ t.side.restore }}</button>
            <i v-else class="gside__now">{{ t.proposal.current }}</i>
          </li>
        </ol>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.side.params }}</h3>
        <dl class="gside__params">
          <div v-for="[name, value] in params" :key="name" :class="{ 'is-wide': name === 'Model' || name === 'Sampler' || name === 'LoRA' }">
            <dt>{{ name }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
        <button class="btn gside__manual" type="button" @click="emit('manual')">
          <span>
            {{ t.side.toManual }}
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
          </span>
        </button>
      </section>

      <section v-if="rounds.length" class="gen-sec">
        <h3 class="gen-h">{{ t.side.outputs }}</h3>
        <div v-for="round in rounds" :key="round.id" class="gside__round">
          <p>
            <b>{{ t.round.title(round.no) }}</b>
            <span v-if="round.version">v{{ round.version }}</span>
            <span v-else>{{ t.round.manual }}</span>
          </p>
          <div class="gside__thumbs">
            <template v-for="(image, i) in round.images" :key="image.id">
              <button v-if="image.done" type="button" :class="image.verdict ? `is-${image.verdict}` : ''" :aria-label="`${t.round.zoom} ${t.round.title(round.no)} #${i + 1}`" @click="genUi.lightbox = image.id">
                <!-- 示意圖；串接後換成 <img> -->
                <i :style="{ background: tileArt(image.hue, image.art) }" />
              </button>
              <button v-else-if="image.failure" type="button" class="gside__failed" :aria-label="errorText.view + ' #' + (i + 1)" @click="showError(image.failure, t.round.title(round.no) + ' · #' + (i + 1))">!</button>
              <span v-else><GenProgress :image="image" thumbnail /></span>
            </template>
          </div>
        </div>
      </section>
    </div>

    <!-- 佇列狀態 -->
    <footer class="gside__queue">
      <span v-if="pending" class="badge is-running" role="status"><i />{{ t.side.queue.busy(gen.queue.value.running, gen.queue.value.waiting) }}</span>
      <span v-else class="badge"><i />{{ t.side.queue.idle }}</span>
      <span v-if="latestFailed" class="gside__failure-count" role="status">{{ t.round.title(rounds[0].no) }} · {{ messages.jobs.status.failed }} {{ latestFailed }}</span>
      <a class="gen-link" :href="`#/jobs/from-generate/${encodeURIComponent(ws.id)}`">{{ t.side.queue.link }}</a>
    </footer>
  </div>
</template>

<style>
.gside__failure-count, .gside__thumbs .gside__failed { color: var(--bad); font-weight: 700 }
.gside__queue { flex-wrap: wrap }
.gside {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.gai__sidescroll {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-height: 0;
  padding: 16px var(--gai-edge) 24px 18px;
  overflow-y: auto;
}

.gai__sidescroll > * {
  flex: none;
}

.gside__collapse {
  margin: -3px 4px -3px auto;
}

.gside__v {
  padding: 0 8px;
  font-family: var(--font-display);
  font-size: 13px;
  line-height: 20px;
  color: var(--on-accent);
  background: var(--accent);
}

.gside__edited {
  font-size: 11.5px;
  font-style: normal;
  font-weight: 400;
  color: var(--warn);
}

.gside__viewing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-bottom: 7px;
  padding: 5px 10px;
  font-size: 12.5px;
  background: color-mix(in srgb, var(--warn) 14%, transparent);
}

.gside__viewing b {
  margin-right: auto;
  color: var(--warn);
}

.gside__prompt {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 232px;
  padding: 10px 12px;
  overflow-y: auto;
  border-left: 2px solid var(--accent);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
  background: var(--card-hover);
  overflow-wrap: anywhere;
}

.gside__prompt.is-empty {
  border-left-color: var(--line-strong);
  font-family: inherit;
  font-size: 13px;
  color: var(--text-3);
}

.gside__prompt .is-neg {
  padding-top: 7px;
  border-top: 1px dashed var(--line-strong);
  color: var(--text-2);
}

.gside__prompt small {
  display: block;
  font-family: var(--font-display);
  font-size: 10.5px;
  letter-spacing: 0.1em;
  color: var(--text-3);
}

/* 版本紀錄 */
.gside__history {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}

.gside__history li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 4px;
  border-bottom: 1px solid var(--line);
  border-left: 3px solid transparent;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.gside__history li.is-current {
  border-left-color: var(--accent);
}

.gside__history li.is-viewing {
  background: color-mix(in srgb, var(--warn) 12%, transparent);
}

.gside__history li > button:first-child {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 7px 0 7px 9px;
  font-size: 12.5px;
  text-align: left;
  color: var(--text-2);
}

.gside__history li > button:first-child:hover {
  color: var(--text);
}

.gside__history li > button:first-child:focus-visible {
  outline-offset: -2px;
}

.gside__history b {
  min-width: 26px;
  font-family: var(--font-display);
  font-size: 14.5px;
  color: var(--text);
}

.gside__history span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gside__history em,
.gside__history time {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
}

.gside__history .is-added {
  color: var(--ok);
}

.gside__history .is-removed {
  color: var(--bad);
}

.gside__history time {
  margin-left: auto;
  white-space: nowrap;
  color: var(--text-3);
}

.gside__now {
  font-size: 11.5px;
  font-style: normal;
  white-space: nowrap;
  color: var(--accent);
}

/* 主要參數 */
.gside__params {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 1px;
  margin: 0;
  padding: 1px;
}

.gside__params > div {
  min-width: 0;
  padding: 6px 10px 7px;
  background: var(--card-hover);
  box-shadow: 0 0 0 1px var(--line);
}

.gside__params > div.is-wide {
  grid-column: 1 / -1;
}

.gside__params dt {
  font-family: var(--font-display);
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.gside__params dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.gside__manual {
  width: calc(100% - 12px);
  margin: 12px 6px 0;
}

.gside__manual span {
  justify-content: center;
}

/* 成果：依輪次分組 */
.gside__round + .gside__round {
  margin-top: 10px;
}

.gside__round p {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 5px;
  font-size: 12.5px;
}

.gside__round p span {
  font-family: var(--font-display);
  font-size: 12px;
  color: var(--text-3);
}

.gside__thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(54px, 1fr));
  gap: 4px;
}

.gside__thumbs > * {
  position: relative;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  background: var(--bg-raise);
}

.gside__thumbs button {
  outline: 0 solid var(--ok);
  outline-offset: -2px;
  cursor: zoom-in;
}

.gside__thumbs button.is-like {
  outline-width: 2px;
}

.gside__thumbs i {
  position: absolute;
  inset: 0;
  transition:
    scale 0.4s var(--ease-out),
    filter 0.3s;
}

.gside__thumbs button:hover i {
  scale: 1.08;
}

.gside__thumbs button.is-dislike i {
  filter: grayscale(0.8) brightness(0.6);
}

.gside__thumbs button:focus-visible {
  outline: 2px solid var(--accent);
}


.gside__queue {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px var(--gai-edge) 12px 18px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

@media (max-width: 900px) {
  .gside {
    height: auto;
  }

  .gai__sidescroll {
    padding: 18px var(--gutter);
    overflow: visible;
  }

  .gside__queue {
    padding: 10px var(--gutter) 14px;
  }

  .gside__collapse {
    display: none;
  }
}
</style>
