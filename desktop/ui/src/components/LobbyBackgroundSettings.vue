<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BackgroundPhoto from './BackgroundPhoto.vue'
import LobbyView from './LobbyView.vue'
import LobbyBackgroundRange from './LobbyBackgroundRange.vue'
import BackgroundLibraryPicker from './BackgroundLibraryPicker.vue'
import { live } from '../data/workstation'
import {
  addImages, album, backgroundError, configure, currentImage, levels, images,
  moveImage, nextSlide, removeImage, selectedId, setPosition, trial, type BackgroundMode, type Position,
} from '../composables/lobbyBackground'
import { text as t } from '../i18n/sections/lobbyBackground'

const modes: BackgroundMode[] = ['default', 'single', 'slides']
const effects = { tinted: 'tintRatio', frosted: 'frostTransparency' } as const
const orders = ['sequential', 'shuffle'] as const
const positions: Position[] = ['top', 'center', 'bottom']
const importing = ref(false)
const library = ref<'single' | 'slides'>()
const input = ref<HTMLInputElement>()
const aspect = ref(window.innerWidth / window.innerHeight)
const preview = ref<HTMLElement>()
const viewportWidth = ref(window.innerWidth)
const previewWidth = ref(0)
const resize = () => {
  aspect.value = window.innerWidth / window.innerHeight
  viewportWidth.value = window.innerWidth
}
watch(preview, (element, _, onCleanup) => {
  if (!element) return
  const observer = new ResizeObserver(([entry]) => { previewWidth.value = entry.contentRect.width })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})
onMounted(() => window.addEventListener('resize', resize))
onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  trial.value = false
})
const slideMode = computed(() => album.value.mode === 'slides')
const index = computed(() => images.value.findIndex(image => image.id === currentImage.value?.id))
watch([slideMode, () => images.value.length], ([slides, count]) => {
  if (!slides || count < 2) trial.value = false
})
function chooseMode(mode: BackgroundMode) {
  trial.value = false
  void configure({ mode })
}
async function importFiles() {
  const files = Array.from(input.value?.files ?? [])
  const mode = album.value.mode
  if (!input.value || mode === 'default' || !files.length) return
  input.value.value = ''
  trial.value = false
  importing.value = true
  try { await addImages(mode === 'single' ? files.slice(0, 1) : files, mode) }
  finally { importing.value = false }
}
function selectImage(id: string) {
  trial.value = false
  selectedId.value = id
}
function toggleTrial() {
  trial.value = !trial.value
  if (trial.value) nextSlide()
}
</script>

<template>
  <section class="set bg-set">
    <div class="bg-set__editor">
      <div class="seg bg-set__modes" role="group" :aria-label="t.title">
        <button v-for="mode in modes" :key="mode" class="seg__btn" :aria-pressed="album.mode === mode"
          :class="{ 'is-on': album.mode === mode }" :disabled="importing" @click="chooseMode(mode)"><span>{{ t[mode] }}</span></button>
      </div>
      <div class="bg-set__preview" :style="{ '--aspect': aspect }" role="img" :aria-label="t.preview">
        <div class="bg-set__rim"></div>
        <div class="bg-set__canvas">
          <BackgroundPhoto v-if="currentImage" class="bg-set__bleed" :image="currentImage" :fade="levels.fade" />
          <div ref="preview" class="bg-set__viewport" inert>
            <div class="bg-set__mini shell" :style="{ width: viewportWidth + 'px', aspectRatio: aspect, scale: previewWidth / viewportWidth }">
              <LobbyView preview locked :launching-id="null" />
            </div>
          </div>
        </div>
      </div>
      <template v-if="album.mode !== 'default'">
        <section class="bg-set__group">
          <h3>{{ t.material }}</h3>
          <template v-for="(field, effect) in effects" :key="effect">
            <div class="bg-set__row">
              <span>{{ t[effect] }}</span>
              <button class="switch" type="button" role="switch" :aria-label="t[effect]" :aria-checked="album[effect]"
                :class="{ 'is-on': album[effect] }" @click="configure({ [effect]: !album[effect] })"><i /></button>
            </div>
            <LobbyBackgroundRange v-if="album[effect]" :field="field" :label="t[field]" />
          </template>
        </section>

        <section class="bg-set__group">
          <header><h3>{{ slideMode ? t.list : t.single }}</h3><small>{{ images.length ? t.count(images.length) : t.empty }}</small></header>
          <div v-if="images.length" class="bg-set__strip">
            <button v-for="(image, i) in images" :key="image.id" type="button" :aria-label="image.name" :title="image.name"
              :aria-pressed="image.id === currentImage?.id" @click="selectImage(image.id)">
              <BackgroundPhoto :image="image" /><span>{{ i + 1 }}</span>
            </button>
          </div>
          <div class="bg-set__actions">
            <input ref="input" type="file" accept="image/jpeg,image/png,image/webp" :multiple="slideMode" hidden @change="importFiles" />
            <button class="btn btn--solid" :disabled="importing" :aria-busy="importing" @click="live ? library = slideMode ? 'slides' : 'single' : input?.click()"><span>{{ slideMode ? t.add : currentImage ? t.replace : t.choose }}</span></button>
            <button v-if="live" class="btn" :disabled="importing" @click="input?.click()"><span>{{ t.computer }}</span></button>
          </div>
          <div v-if="currentImage" class="bg-set__selection">
            <span class="bg-set__filename" :title="currentImage.name">{{ currentImage.name }}</span>
            <div class="bg-set__actions">
              <template v-if="slideMode">
                <button class="btn" :disabled="index < 1" @click="trial = false; moveImage(currentImage.id, -1)"><span>{{ t.earlier }}</span></button>
                <button class="btn" :disabled="index === images.length - 1" @click="trial = false; moveImage(currentImage.id, 1)"><span>{{ t.later }}</span></button>
              </template>
              <button class="btn" @click="trial = false; removeImage(currentImage.id)"><span>{{ t.remove }}</span></button>
            </div>
          </div>
        </section>

        <section class="bg-set__group">
          <h3>{{ t.display }}</h3>
          <div v-if="currentImage" class="bg-set__field" role="group" :aria-label="t.position">
            <b>{{ t.position }}</b>
            <div class="seg">
              <button v-for="position in positions" :key="position" class="seg__btn" :aria-pressed="currentImage.position === position"
                :class="{ 'is-on': currentImage.position === position }" @click="trial = false; setPosition(currentImage.id, position)"><span>{{ t[position] }}</span></button>
            </div>
          </div>
          <LobbyBackgroundRange field="fade" :label="t.fade" :max="90" />
        </section>

        <section v-if="slideMode" class="bg-set__group">
          <header><h3>{{ t.playback }}</h3>
            <button class="btn" :disabled="images.length < 2" :aria-pressed="trial" @click="toggleTrial"><span>{{ trial ? t.stop : t.play }}</span></button>
          </header>
          <div class="bg-set__field" role="group" :aria-label="t.interval">
            <b>{{ t.interval }}</b>
            <div class="seg">
              <button v-for="n in [10, 30, 60, 300]" :key="n" class="seg__btn" :aria-pressed="album.seconds === n"
                :class="{ 'is-on': album.seconds === n }" @click="configure({ seconds: n })"><span>{{ t.duration(n) }}</span></button>
            </div>
          </div>
          <div class="bg-set__field" role="group" :aria-label="t.order">
            <b>{{ t.order }}</b>
            <div class="seg">
              <button v-for="order in orders" :key="order" class="seg__btn" :aria-pressed="album.shuffle === (order === 'shuffle')"
                :class="{ 'is-on': album.shuffle === (order === 'shuffle') }" @click="configure({ shuffle: order === 'shuffle' })"><span>{{ t[order] }}</span></button>
            </div>
          </div>
        </section>
      </template>
    </div>
    <p v-if="backgroundError" class="bg-set__error" role="alert">{{ t[backgroundError] }}</p>
    <BackgroundLibraryPicker v-if="library" :mode="library" @close="library = undefined" />
  </section>
</template>

<style scoped>
.bg-set__row { display: flex; align-items: center; gap: 10px; justify-content: space-between; }
.bg-set small { color: var(--text-3); font-size: 12px; }
.bg-set__editor { display: grid; gap: 16px; min-width: 0; container-type: inline-size; }
.bg-set__preview {
  --slope: tan(0deg - var(--studio-slant));
  --frame-aspect: calc(var(--aspect) + 2 * var(--slope));
  position: relative; container-type: size; width: 100%; justify-self: center;
  aspect-ratio: var(--frame-aspect); max-width: calc(260px * var(--frame-aspect));
}
.bg-set__rim, .bg-set__canvas {
  --rake: calc(100cqh * tan(0deg - var(--studio-slant)));
  position: absolute; inset: 0;
  clip-path: polygon(var(--rake) 0, 100% 0, calc(100% - var(--rake)) 100%, 0 100%);
}
.bg-set__rim { background: var(--line-strong); }
.bg-set__canvas { inset: 1px; background: var(--bg); }
.bg-set__canvas { background: repeating-linear-gradient(100deg, var(--bg) 0 5px, var(--grid) 6px); }
.bg-set__bleed { filter: blur(5px); scale: 1.04; }
.bg-set__viewport { position: absolute; inset-block: 0; left: 50%; translate: -50% 0; aspect-ratio: var(--aspect); overflow: clip; }
.bg-set__mini { position: absolute; inset: 0 auto auto 0; transform-origin: top left; pointer-events: none; }
.bg-set__strip, .bg-set__actions { display: flex; flex-wrap: wrap; gap: 7px; padding: 2px 5px; }
.bg-set__strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(92px, 100%), 1fr)); gap: 10px; padding: 4px 8px; }
.bg-set__strip button { position: relative; aspect-ratio: 3 / 2; overflow: hidden; border: 1px solid var(--line-strong); transform: skewX(var(--studio-slant)); }
.bg-set__strip .bg-photo { inset-inline: -8%; width: auto; transform: skewX(calc(0deg - var(--studio-slant))); }
.bg-set__strip button[aria-pressed='true'] { outline: 2px solid var(--accent); outline-offset: 1px; }
.bg-set__strip span { position: absolute; left: 0; bottom: 0; padding: 2px 7px; font: 700 12px var(--font-display); background: var(--card); }
.bg-set__strip [aria-pressed='true'] span { color: var(--on-accent); background: var(--accent); }
.bg-set__actions .btn { padding: 0 10px; }
.bg-set__row { flex-wrap: wrap; font-size: 13px; }
.bg-set__group { display: grid; gap: 14px; min-width: 0; padding-block: 16px 4px; border-top: 1px solid var(--line); }
.bg-set__group h3 { display: flex; align-items: center; gap: 9px; margin: 0; font-size: 16px; }
.bg-set__group h3::before { content: ''; width: 4px; height: 14px; background: var(--accent); transform: skewX(var(--studio-slant)); }
.bg-set__group header, .bg-set__selection { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.bg-set__selection { border-top: 1px solid var(--line); padding-top: 8px; }
.bg-set__filename { min-width: 0; flex: 1 1 10em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.bg-set__field { display: grid; gap: 8px; min-width: 0; font-size: 13px; }
.bg-set__field .seg { flex-wrap: wrap; }
.bg-set__field .seg__btn { flex: 1 1 4.5em; min-width: 0; }
@container (min-width: 420px) {
  .bg-set__field:not(.bg-set__fade) { grid-template-columns: minmax(7em, 1fr) minmax(0, 3fr); align-items: center; }
}
.bg-set__error { color: var(--bad); margin-top: 10px; }
</style>
