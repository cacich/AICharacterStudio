<script setup lang="ts">
import {live} from '../../data/workstation'
import {setOutputState, useAssetsStore} from '../../data/assetsStore'
import { computed, ref } from 'vue'
import { motionMs } from '../../composables/motion'
import { REASONS, useGenerateStore, type Round, type RoundImage } from '../../data/generateStore'
import { fail } from '../../data/production'
import { text as intentText } from '../../i18n/sections/generationIntents'
import { text, type ReasonKey } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { artwork } from '../refs/art'
import { genUi, notify } from './genUi'
import GenProgress from './GenProgress.vue'
import GenFailure from './GenFailure.vue'
import { errorText } from '../../data/errorDetails'
import { messages } from '../../i18n'

const props = defineProps<{ round: Round }>()

const t = text
const gen = useGenerateStore()

const doneCount = computed(() => props.round.images.filter((image) => image.done).length)
const allDone = computed(() => doneCount.value === props.round.images.length)
const failures = computed(() => props.round.images.filter(image => !image.done && image.failure))
const failedCount = computed(() => failures.value.filter(image => !image.jobStatus || image.jobStatus === 'failed').length)
const stoppedCount = computed(() => failures.value.filter(image => ['stopped','interrupted'].includes(image.jobStatus || '')).length)
const cancelledCount = computed(() => failures.value.filter(image => image.jobStatus === 'cancelled').length)
const disliked = computed(() => props.round.images.map((image, i) => (image.verdict === 'dislike' ? i + 1 : 0)).filter(Boolean))
const canSend = computed(() => props.round.feedback.reasons.length > 0 || props.round.feedback.note.trim().length > 0)

function judge(image: RoundImage, verdict: 'like' | 'dislike') {
  image.verdict = image.verdict === verdict ? null : verdict
  // 標了不滿意就把回饋列打開，接著選原因
  if (image.verdict === 'dislike' && !props.round.feedback.sent) props.round.feedback.open = true
}

/** 示意：只做記號。串接後是把這張圖在「我的產出」標成保留。 */
async function keep(image: RoundImage) {
  if(live) await setOutputState(image.id, 'keep')
  else image.kept = true
  notify(t.value.round.kept)
}

const keptIds = computed(() => new Set(useAssetsStore().allOutputs().filter(im => im.state === 'keep').map(im => im.id)))
const kept = (image: RoundImage) => live ? keptIds.value.has(image.id) : image.kept

function toggleReason(reason: ReasonKey) {
  const list = props.round.feedback.reasons
  const i = list.indexOf(reason)
  if (i < 0) list.push(reason)
  else list.splice(i, 1)
}

/** 「填入對話框」：勾選的原因與補充說明填進輸入框，附帶這一輪；按送出才請 AI 調整 */
function sendFeedback() {
  if (!canSend.value) return
  const feedback = props.round.feedback
  const reasons = feedback.reasons.map((reason) => t.value.round.reasons[reason]).join('、')
  const target = disliked.value.length ? t.value.round.target.images(disliked.value.join('、')) : t.value.round.target.round
  genUi.compose = {
    text: [target + (reasons ? '：' + reasons : ''), feedback.note.trim()].filter(Boolean).join('\n'),
    context: { label: t.value.compose.feedback(props.round.no), options: { feedback: { round: props.round, reasons: [...feedback.reasons], note: '' } } },
  }
  feedback.open = false
}

/** 「一起檢視這一輪」：檢視要求填進輸入框，附帶這一輪；按送出才請 AI 檢視 */
function reviewRound() {
  genUi.compose = {
    text: extraText.value.round.reviewRequest,
    context: { label: t.value.compose.review(props.round.no), options: { reviewOnly: true, feedback: { round: props.round, reasons: [], note: '' } } },
  }
}

const duration = computed(() => motionMs('base'))

/* ---------- 快速調整：以來源圖為底的輪次，可以直接要一張更像或更不像原圖的 ---------- */
const canTune = computed(() => gen.canTune(props.round))
const tuning = ref(false)

async function tune(closer: boolean) {
  if (tuning.value) return
  tuning.value = true
  try {
    const denoise = await gen.tuneFidelity(props.round, closer)
    if (denoise !== null) notify(intentText.value.tune.queued(denoise))
  } catch (error) {
    fail(error)
  } finally {
    tuning.value = false
  }
}
</script>

<!-- 一輪生成結果：一排圖，每張可以標記滿意／不滿意；下面是給 AI 的回饋 -->
<template>
  <section class="ground" :class="{ 'is-many': round.images.length > 2 }">
    <header class="ground__head">
      <h4>{{ t.round.title(round.no) }}</h4>
      <b v-if="round.version" class="ground__ver">v{{ round.version }}</b>
      <b v-else class="ground__ver is-manual">{{ t.round.manual }}</b>
      <span>{{ t.round.images(round.images.length) }}</span>
      <span>{{ round.width }} × {{ round.height }}</span>
      <button v-if="live && (doneCount || failures.length)" class="btn" type="button" @click="reviewRound"><span>{{ extraText.round.review }}</span></button>
      <span v-if="canTune && doneCount" class="ground__tune" role="group" :aria-label="intentText.tune.hint" :title="intentText.tune.hint">
        <button class="btn" type="button" :disabled="tuning" @click="tune(true)"><span>{{ intentText.tune.closer }}</span></button>
        <button class="btn" type="button" :disabled="tuning" @click="tune(false)"><span>{{ intentText.tune.further }}</span></button>
      </span>
      <span v-if="failedCount" class="ground__failed-count" role="status">{{ errorText.failed }} {{ failedCount }} / {{ round.images.length }}</span>
      <span v-if="stoppedCount">{{ messages.jobs.status.stopped }} {{ stoppedCount }}</span>
      <span v-if="cancelledCount">{{ messages.jobs.status.cancelled }} {{ cancelledCount }}</span>
      <span v-if="doneCount + failures.length < round.images.length" class="badge is-running" role="status"><i />{{ t.round.progress(doneCount + failures.length, round.images.length) }}</span>
      <span v-else-if="round.feedback.sent" class="ground__sent">{{ t.round.sent }}</span>
      <button v-else-if="allDone && !round.feedback.open" class="gen-link" type="button" @click="round.feedback.open = true">{{ t.round.feedback }}</button>
    </header>

    <div class="ground__images">
      <figure v-for="(image, i) in round.images" :key="image.id" :class="[image.verdict ? `is-${image.verdict}` : '', { 'is-done': image.done, 'has-error': image.failure && !image.done }]" :style="{ '--ar': image.ratio }">
        <template v-if="image.done">
          <button class="ground__shot" type="button" :aria-label="`${t.round.zoom} #${i + 1}`" @click="genUi.lightbox = image.id">
            <!-- 示意圖；串接後換成 <img> -->
            <i :style="{ background: artwork(image.hue, image.art) }" />
          </button>
          <figcaption>#{{ i + 1 }}</figcaption>
          <div class="ground__tools">
            <button type="button" :class="{ 'is-on': image.verdict === 'like' }" :aria-pressed="image.verdict === 'like'" :aria-label="`${t.round.like} #${i + 1}`" :title="t.round.like" @click="judge(image, 'like')">
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 7.5 5.5 10.500 11.500 3.500" /></svg>
            </button>
            <button type="button" class="is-bad" :class="{ 'is-on': image.verdict === 'dislike' }" :aria-pressed="image.verdict === 'dislike'" :aria-label="`${t.round.dislike} #${i + 1}`" :title="t.round.dislike" @click="judge(image, 'dislike')">
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3.500 3.500l7 7M10.500 3.500l-7 7" /></svg>
            </button>
          </div>
          <!-- 滿意的圖：順手收進我的產出 -->
          <button v-if="image.verdict === 'like' && !kept(image)" class="ground__keep" type="button" @click="keep(image)">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 2v8M2 6h8" /></svg>
            {{ t.round.keep }}
          </button>
          <span v-else-if="kept(image)" class="ground__keep is-kept">{{ t.round.kept }}</span>
        </template>

        <GenFailure v-else-if="image.failure" :message="image.failure" :status="image.jobStatus" :context="t.round.title(round.no) + ' · #' + (i + 1) + ' · ' + round.model" />
        <GenProgress v-else :image="image" />
      </figure>
    </div>

    <Transition name="gfb" :duration="duration">
      <div v-if="round.feedback.open && allDone" class="ground__fb">
        <p class="ground__fbhead">
          <b>{{ t.round.feedback }}</b>
          <em>{{ disliked.length ? t.round.target.images(disliked.join('、')) : t.round.target.round }}</em>
          <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="round.feedback.open = false">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
        </p>
        <div class="tchips">
          <button v-for="reason in REASONS" :key="reason" class="tchip" type="button" :class="{ 'is-on': round.feedback.reasons.includes(reason) }" :aria-pressed="round.feedback.reasons.includes(reason)" @click="toggleReason(reason)">
            <span>{{ t.round.reasons[reason] }}</span>
          </button>
        </div>
        <form class="ground__fbrow" @submit.prevent="sendFeedback">
          <input v-model="round.feedback.note" class="gen-input" type="text" maxlength="200" :placeholder="t.round.note" :aria-label="t.round.note" />
          <button class="btn btn--solid" type="submit" :disabled="!canSend"><span>{{ t.compose.fill }}</span></button>
        </form>
      </div>
    </Transition>
  </section>
</template>

<style>
/* 快速調整：兩顆並排的小按鈕 */
.ground__tune { display: inline-flex; flex-wrap: wrap; gap: 4px }
.ground__failed-count { color: var(--bad); border: 1px solid currentColor; padding: 1px 7px }
.ground__images figure.has-error { width: 100%; height: auto; }
.ground {
  --ground-h: 212px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.ground.is-many {
  --ground-h: 158px;
}

.ground__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.ground__head h4 {
  font-family: var(--font-sans);
  font-size: 15px;
  font-weight: 900;
  color: var(--text);
  transform: skewX(-10deg);
}

.ground__ver {
  padding: 0 8px;
  font-size: 12.5px;
  line-height: 20px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.ground__ver.is-manual {
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 400;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 12%, transparent);
}

.ground__head .gen-link,
.ground__sent {
  margin-left: auto;
  font-family: var(--font-sans);
}

.ground__sent {
  font-size: 12px;
  color: var(--ok);
}

.ground__images {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.ground__images figure {
  position: relative;
  flex: none;
  width: calc(var(--ground-h) * var(--ar));
  height: var(--ground-h);
  margin: 0;
  background: var(--bg-raise);
  outline: 0 solid var(--ok);
  outline-offset: -3px;
  transition: outline-width 0.15s;
}

.ground__images figure.is-like {
  outline-width: 3px;
}

.ground__shot {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: zoom-in;
}

.ground__shot:focus-visible {
  outline-offset: -3px;
}

.ground__shot i {
  position: absolute;
  inset: 0;
  animation: ground-reveal 0.5s var(--ease-out);
  transition:
    scale 0.5s var(--ease-out),
    filter 0.3s;
}

@keyframes ground-reveal {
  from {
    opacity: 0;
    scale: 1.08;
  }
}

.ground__shot:hover i {
  scale: 1.04;
}

.ground__images figure.is-dislike .ground__shot i {
  filter: grayscale(0.75) brightness(0.62);
}

.ground__images figcaption {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 0 6px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 18px;
  color: #fff;
  background: rgba(8, 8, 12, 0.55);
  pointer-events: none;
}

/* 滿意／不滿意：滑鼠移上去或已經標記才顯示 */
.ground__tools {
  position: absolute;
  top: 6px;
  right: 8px;
  display: flex;
  gap: 3px;
  opacity: 0;
  transition: opacity 0.2s;
}

.ground__images figure:hover .ground__tools,
.ground__images figure:focus-within .ground__tools,
.ground__images figure.is-like .ground__tools,
.ground__images figure.is-dislike .ground__tools {
  opacity: 1;
}

.ground__tools button {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.ground__tools svg {
  transform: skewX(10deg);
}

.ground__tools button:hover,
.ground__tools button.is-on {
  color: #fff;
  background: var(--ok);
}

.ground__tools button.is-bad:hover,
.ground__tools button.is-bad.is-on {
  background: var(--bad);
}

.ground__keep {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 26px;
  overflow: hidden;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  color: #fff;
  background: color-mix(in srgb, var(--ok) 88%, #000);
  animation: ground-keep 0.3s var(--ease-out);
  transition: filter 0.15s;
}

button.ground__keep:hover {
  filter: brightness(1.12);
}

.ground__keep.is-kept {
  font-weight: 400;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(8, 8, 12, 0.66);
  animation: none;
}

@keyframes ground-keep {
  from {
    opacity: 0;
    translate: 0 8px;
  }
}

/* ---------- 回饋 ---------- */
.ground__fb {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 14px 13px;
  border: 1px solid var(--line-strong);
  border-left: 3px solid var(--warn);
  background: var(--card);
}

.ground__fbhead {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13.5px;
}

.ground__fbhead em {
  padding: 0 8px;
  border: 1px solid var(--line-strong);
  font-size: 12px;
  font-style: normal;
  color: var(--text-2);
}

.ground__fbhead .gen-ibtn {
  margin-left: auto;
}

.ground__fb .tchips {
  padding-left: 3px;
}

.ground__fbrow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-right: 4px;
}

.ground__fbrow .gen-input {
  flex: 1;
  min-width: 0;
}

.gfb-enter-active,
.gfb-leave-active {
  transition:
    opacity var(--dur-base),
    translate var(--dur-base) var(--ease-out);
}

.gfb-enter-from,
.gfb-leave-to {
  opacity: 0;
  translate: 0 -8px;
}

@media (max-width: 900px) {
  .ground {
    --ground-h: 150px;
  }

  .ground__fbrow {
    flex-wrap: wrap;
  }
}
</style>
