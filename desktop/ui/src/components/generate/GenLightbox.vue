<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { motionMs } from '../../composables/motion'
import { useGenerateStore } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { artwork } from '../refs/art'
import { genUi } from './genUi'

import OutputViewer from '../OutputViewer.vue'
import ImageZoomStage from '../../shared/components/ImageZoomStage.vue'
import { photo, row } from '../../data/production'

const props = defineProps<{ saveAnnotation?: (file: File) => Promise<void> }>()
const t = text
const gen = useGenerateStore()

/** 這次工作階段已經完成的圖，依產出順序 */
const done = computed(() => gen.allImages.value.filter((x) => x.image.done))
const index = computed(() => done.value.findIndex((x) => x.image.id === genUi.lightbox))
const current = computed(() => done.value[index.value] ?? null)

const originals = computed(() => done.value.flatMap(({ image, round, index }) => {
  const originalUrl = photo(image.art)
  if (!originalUrl) return []
  const title = t.value.round.title(round.no) + ' #' + (index + 1)
  const version = round.version ? 'v' + round.version : t.value.round.manual
  return [{ id: image.id, originalUrl, file: row(image.id)?.data.name || title + '.png',
    caption: title + ' · ' + version + ' · seed ' + image.seed, width: round.width, height: round.height }]
}))
const hasOriginal = computed(() => originals.value.some(image => image.id === genUi.lightbox))

function step(delta: number) {
  const list = done.value
  if (index.value < 0 || list.length < 2) return
  genUi.lightbox = list[(index.value + delta + list.length) % list.length].image.id
}

function onKeydown(e: KeyboardEvent) {
  if (hasOriginal.value || !genUi.lightbox || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  step(e.key === 'ArrowLeft' ? -1 : 1)
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const duration = computed(() => motionMs('base'))
</script>

<!-- 放大檢視：左右鍵換張 -->
<template>
  <Teleport to="body">
    <OutputViewer v-if="hasOriginal && genUi.lightbox" dim-background :images="originals" :id="genUi.lightbox"
      :save-annotation="props.saveAnnotation" :save-label="props.saveAnnotation ? extraText.attachments.saveToDraft : undefined"
      @close="genUi.lightbox = null" @select="genUi.lightbox = $event" />
  </Teleport>
  <Transition name="glight" :duration="duration">
    <div v-if="current && !hasOriginal" class="glight" role="dialog" aria-modal="true" :aria-label="t.round.zoom" @click.self="genUi.lightbox = null">
      <ImageZoomStage :key="current.image.id" class="glight__stage" :alt="t.round.zoom"
        :placeholder="{ background: artwork(current.image.hue, current.image.art), ratio: current.image.ratio }"
        @backdrop="genUi.lightbox = null" />

      <p class="glight__meta">
        <b>{{ t.round.title(current.round.no) }} #{{ current.index + 1 }}</b>
        <span v-if="current.round.version">v{{ current.round.version }}</span>
        <span v-else>{{ t.round.manual }}</span>
        <span>{{ current.round.width }} × {{ current.round.height }}</span>
        <span>seed {{ current.image.seed }}</span>
        <em>{{ index + 1 }} / {{ done.length }}</em>
      </p>

      <button v-if="done.length > 1" class="glight__nav is-prev" type="button" :aria-label="t.lightbox.prev" :title="t.lightbox.prev" @click="step(-1)">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 3 5 8l5 5" /></svg>
      </button>
      <button v-if="done.length > 1" class="glight__nav is-next" type="button" :aria-label="t.lightbox.next" :title="t.lightbox.next" @click="step(1)">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 3l5 5-5 5" /></svg>
      </button>
      <button class="glight__close" type="button" :aria-label="t.common.close" :title="t.common.close" @click="genUi.lightbox = null">
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </div>
  </Transition>
</template>

<style>
.glight {
  position: absolute;
  inset: 0;
  z-index: 13;
  display: flex;
  flex-direction: column;
  padding: 26px 84px 14px;
  background: rgba(8, 8, 12, 0.86);
  backdrop-filter: blur(4px);
}

.glight__stage {
  flex: 1;
  min-height: 0;
}

.glight__meta {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 4px 16px;
  padding-top: 12px;
  font-family: var(--font-display);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.7);
}

.glight__meta b {
  font-family: var(--font-sans);
  font-size: 14.5px;
  color: #fff;
}

.glight__meta em {
  font-style: normal;
  color: rgba(255, 255, 255, 0.45);
}

.glight__nav,
.glight__close {
  position: absolute;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: #fff;
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.glight__nav svg,
.glight__close svg {
  transform: skewX(10deg);
}

.glight__nav {
  top: 50%;
  margin-top: -22px;
}

.glight__nav.is-prev {
  left: 22px;
}

.glight__nav.is-next {
  right: 22px;
}

.glight__close {
  top: 18px;
  right: 22px;
  width: 36px;
  height: 36px;
}

.glight__nav:hover,
.glight__close:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.glight-enter-active,
.glight-leave-active {
  transition: opacity var(--dur-base);
}

.glight-enter-active .glight__stage,
.glight-leave-active .glight__stage {
  transition: scale var(--dur-base) var(--ease-out);
}

.glight-enter-from,
.glight-leave-to {
  opacity: 0;
}

.glight-enter-from .glight__stage,
.glight-leave-to .glight__stage {
  scale: 0.96;
}

@media (max-width: 900px) {
  .glight {
    padding: 60px 12px 12px;
  }

  .glight__nav {
    top: auto;
    bottom: 60px;
  }
}
</style>
