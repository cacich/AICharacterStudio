<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { LOCALES, messages } from '../i18n'
import {
  ACCENTS,
  CUSTOM_ACCENT,
  reducedMotion,
  resetSettings,
  resolvedTheme,
  settings,
  type MotionMode,
  type ThemeMode,
} from '../composables/useSettings'
import AccentPicker from './AccentPicker.vue'
import LobbyBackgroundSettings from './LobbyBackgroundSettings.vue'
import CivitaiSettings from './CivitaiSettings.vue'
import MemorySettings from './MemorySettings.vue'
import { text as memoryText } from '../i18n/sections/memorySettings'
import { live } from '../data/workstation'
import { DURATION } from '../composables/motion'
import { album, currentImage, resetBackground, trial } from '../composables/lobbyBackground'
import BackgroundPhoto from './BackgroundPhoto.vue'
import { text as bg } from '../i18n/sections/lobbyBackground'
import { defineSection } from '../i18n/section'
import { text as notifyText } from '../i18n/sections/notify'

const props = defineProps<{ open: boolean }>()
type Tab = 'appearance' | 'background' | 'notifications' | 'memory' | 'civitai'
/**
 * 左側目錄分兩群：個人化（存在這台電腦的瀏覽器、只影響自己的畫面）與
 * 工作站（存在 Studio、影響後端，只在正式介面顯示）。
 */
const groups: { key: 'personal' | 'station'; tabs: Tab[] }[] = [
  { key: 'personal', tabs: ['appearance', 'background', 'notifications'] },
  ...(live ? [{ key: 'station' as const, tabs: ['memory', 'civitai'] as Tab[] }] : []),
]
const tabs: Tab[] = groups.flatMap((group) => group.tabs)
const tab = ref<Tab>('appearance')
defineExpose({ selectCivitai: () => { tab.value = 'civitai' } })
const captions = defineSection({
  'zh-TW': { appearance: '介面外觀', notifications: '通知', reset: '重設全部', done: '完成', personal: '個人化', station: '工作站' },
  'zh-CN': { appearance: '界面外观', notifications: '通知', reset: '重置全部', done: '完成', personal: '个性化', station: '工作站' },
  en: { appearance: 'Appearance', notifications: 'Notifications', reset: 'Reset all', done: 'Done', personal: 'Personal', station: 'Workstation' },
  ja: { appearance: '表示設定', notifications: '通知', reset: 'すべてリセット', done: '完了', personal: '個人設定', station: 'ワークステーション' },
})
function tabLabel(item: Tab) {
  return item === 'background' ? bg.value.title : item === 'civitai' ? 'Civitai' : item === 'memory' ? memoryText.value.tab : captions.value[item]
}

/** 換頁時新內容沿斜邊擦入：往目錄下方走從左擦向右，往上走從右擦回左 */
const wipe = ref<'fwd' | 'back'>('fwd')
watch(tab, (next, prev) => { wipe.value = tabs.indexOf(next) >= tabs.indexOf(prev) ? 'fwd' : 'back' }, { flush: 'sync' })
const wipeMs = computed(() => ({ enter: reducedMotion.value ? 0 : DURATION.slide, leave: 0 }))
const summary = computed(() => {
  const { mode, single, slides, seconds } = album.value
  if (mode === 'single') return single?.name ?? bg.value.empty
  if (mode === 'slides') return [bg.value.slides, bg.value.count(slides.length), bg.value.duration(seconds)].join(' · ')
  return bg.value.default
})

function focusTab(next: Tab) {
  tab.value = next
  document.getElementById('settings-tab-' + next)?.focus()
}
function navigateTabs(event: KeyboardEvent) {
  const index = tabs.indexOf(tab.value)
  const prev = tabs[(index + tabs.length - 1) % tabs.length]
  const next = tabs[(index + 1) % tabs.length]
  // 目錄直排時用上下鍵，窄視窗改成橫排時用左右鍵；兩組都接受
  const targets: Record<string, Tab> = {
    Home: tabs[0], End: tabs[tabs.length - 1],
    ArrowUp: prev, ArrowLeft: prev, ArrowDown: next, ArrowRight: next,
  }
  if (targets[event.key]) {
    event.preventDefault()
    focusTab(targets[event.key])
  }
}

/** 調色盤是否展開 */
const pickerOpen = ref(false)

function choosePreset(id: string) {
  settings.accent = id
  pickerOpen.value = false
}

function toggleCustom() {
  // 第一次點是切到自訂色並展開，已選取時再點則收合
  pickerOpen.value = settings.accent === CUSTOM_ACCENT ? !pickerOpen.value : true
  settings.accent = CUSTOM_ACCENT
}

function reset() {
  resetSettings()
  void resetBackground()
  pickerOpen.value = false
}
defineEmits<{ close: [] }>()

const m = messages
const n = notifyText
/** 完成通知的任務類別 */
const KINDS = ['generate', 'train', 'tag', 'ai'] as const
const MODES: ThemeMode[] = ['dark', 'light', 'system']
const MOTIONS: MotionMode[] = ['full', 'reduced', 'system']
/** 故障特效逐格跳動，時間由 duration 控制；精簡動態時直接開關 */
const glitchMs = computed(() => (reducedMotion.value ? 0 : { enter: 1050, leave: 280 }))

const accentName = computed(() =>
  settings.accent === CUSTOM_ACCENT
    ? m.value.settings.custom(settings.customAccent.toUpperCase())
    : (m.value.accents[settings.accent] ?? ''),
)

const panel = ref<HTMLElement>()

watch(
  () => props.open,
  async (open) => {
    if (!open) { trial.value = false; return }
    await nextTick()
    panel.value?.focus({ preventScroll: true })
  },
)
</script>

<template>
  <!-- 進場／退場都是逐格跳動的故障特效，時間由 duration 控制 -->
  <Transition name="glitch" :duration="glitchMs">
    <div v-if="open" class="settings">
      <div class="settings__veil" @click="$emit('close')">
        <i /><i /><i /><i />
      </div>

      <div class="settings__motion">
      <aside ref="panel" class="settings__panel" role="dialog" aria-modal="true" :aria-label="m.settings.title" tabindex="-1">
        <header class="settings__head">
          <p class="eyebrow">SYSTEM <i /> PREFERENCES</p>
          <h2 class="settings__title" :data-text="m.settings.title">{{ m.settings.title }}</h2>
        </header>

        <div class="settings__main">
        <!-- 左側目錄：整欄沿面板斜邊傾斜，分「個人化」與「工作站」兩群 -->
        <div class="settings__tabs" role="tablist" aria-orientation="vertical" :aria-label="m.settings.title" @keydown="navigateTabs">
          <template v-for="group in groups" :key="group.key">
            <p class="settings__group" role="presentation">{{ captions[group.key] }}</p>
            <button v-for="item in group.tabs" :id="'settings-tab-' + item" :key="item" type="button" role="tab"
              :aria-selected="tab === item" :tabindex="tab === item ? 0 : -1" :aria-controls="'settings-page-' + item"
              @click="tab = item"><span>{{ tabLabel(item) }}</span></button>
          </template>
        </div>
        <Transition :name="'settings-wipe-' + wipe" mode="out-in" :duration="wipeMs">
        <div v-if="tab === 'appearance'" id="settings-page-appearance" class="settings__body" role="tabpanel" aria-labelledby="settings-tab-appearance">
          <section class="set" style="--i: 0">
            <div class="set__label">
              <h3>{{ m.settings.language }}</h3>
              <!-- 固定顯示英文，看不懂目前語言時也找得到這一列 -->
              <p v-if="settings.locale !== 'en'" lang="en">Language</p>
            </div>
            <div class="seg" role="radiogroup" :aria-label="m.settings.language">
              <button
                v-for="locale in LOCALES"
                :key="locale.id"
                class="seg__btn"
                type="button"
                role="radio"
                :lang="locale.lang"
                :aria-checked="settings.locale === locale.id"
                :class="{ 'is-on': settings.locale === locale.id }"
                @click="settings.locale = locale.id"
              >
                <span>{{ locale.name }}</span>
              </button>
            </div>
          </section>

          <section class="set" style="--i: 1">
            <div class="set__label">
              <h3>{{ m.settings.mode }}</h3>
              <p>{{ m.settings.modeHint }}</p>
            </div>
            <div class="seg" role="radiogroup" :aria-label="m.settings.mode">
              <button
                v-for="mode in MODES"
                :key="mode"
                class="seg__btn"
                type="button"
                role="radio"
                :aria-checked="settings.mode === mode"
                :class="{ 'is-on': settings.mode === mode }"
                @click="settings.mode = mode"
              >
                <span>
                  <svg v-if="mode === 'dark'" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
                    <path d="M13.5 9.8A6 6 0 0 1 6.2 2.5a6 6 0 1 0 7.3 7.3z" />
                  </svg>
                  <svg v-else-if="mode === 'light'" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
                    <circle cx="8" cy="8" r="3" />
                    <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.5 1.5M11.5 11.5 13 13M13 3l-1.5 1.5M4.5 11.5 3 13" />
                  </svg>
                  <svg v-else viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="1.5" y="2.5" width="13" height="9" />
                    <path d="M5.5 14.5h5M8 11.5v3" />
                  </svg>
                  {{ m.settings.modes[mode] }}
                </span>
              </button>
            </div>
          </section>

          <section class="set" style="--i: 2">
            <div class="set__label">
              <h3>{{ m.settings.accent }}</h3>
              <p>{{ accentName }}</p>
            </div>
            <div class="swatches" role="radiogroup" :aria-label="m.settings.accent">
              <button
                v-for="accent in ACCENTS"
                :key="accent.id"
                class="swatch"
                type="button"
                role="radio"
                :aria-checked="settings.accent === accent.id"
                :aria-label="m.accents[accent.id]"
                :title="m.accents[accent.id]"
                :class="{ 'is-on': settings.accent === accent.id }"
                :style="{ '--c': accent[resolvedTheme].accent }"
                @click="choosePreset(accent.id)"
              />
              <button
                class="swatch swatch--custom"
                type="button"
                role="radio"
                :aria-label="m.settings.customColor"
                :title="m.settings.customColor"
                :aria-checked="settings.accent === CUSTOM_ACCENT"
                :aria-expanded="pickerOpen"
                :class="{ 'is-on': settings.accent === CUSTOM_ACCENT }"
                @click="toggleCustom"
              >
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="M8 2.5v11M2.5 8h11" />
                </svg>
              </button>
            </div>
            <AccentPicker v-if="pickerOpen" />
          </section>

          <section class="set" style="--i: 3">
            <div class="set__label">
              <h3>{{ m.settings.motion }}</h3>
              <p>{{ m.settings.motionHint }}</p>
            </div>
            <div class="seg" role="radiogroup" :aria-label="m.settings.motion">
              <button
                v-for="motion in MOTIONS"
                :key="motion"
                class="seg__btn"
                type="button"
                role="radio"
                :aria-checked="settings.motion === motion"
                :class="{ 'is-on': settings.motion === motion }"
                @click="settings.motion = motion"
              >
                <span>{{ m.settings.motions[motion] }}</span>
              </button>
            </div>
          </section>

          <section class="set set--inline" style="--i: 4">
            <div class="set__label">
              <h3>{{ m.settings.grid }}</h3>
              <p>{{ m.settings.gridHint }}</p>
            </div>
            <button
              class="switch"
              type="button"
              role="switch"
              :aria-label="m.settings.grid"
              :aria-checked="settings.grid"
              :class="{ 'is-on': settings.grid }"
              @click="settings.grid = !settings.grid"
            >
              <i />
            </button>
          </section>

        </div>
        <div v-else-if="tab === 'background'" id="settings-page-background" class="settings__body" role="tabpanel" aria-labelledby="settings-tab-background">
          <LobbyBackgroundSettings />
        </div>
        <div v-else-if="tab === 'memory'" id="settings-page-memory" class="settings__body" role="tabpanel" aria-labelledby="settings-tab-memory">
          <MemorySettings />
        </div>
        <div v-else-if="tab === 'civitai'" id="settings-page-civitai" class="settings__body" role="tabpanel" aria-labelledby="settings-tab-civitai">
          <CivitaiSettings />
        </div>
        <div v-else id="settings-page-notifications" class="settings__body" role="tabpanel" aria-labelledby="settings-tab-notifications">
          <section class="set">
            <div class="set__label">
              <h3>{{ n.settings.title }}</h3>
              <p>{{ n.settings.hint }}</p>
            </div>
            <div class="notify-set">
              <div class="notify-set__row">
                <div><b>{{ n.settings.app }}</b><small>{{ n.settings.appHint }}</small></div>
                <button class="switch" type="button" role="switch" :aria-label="n.settings.app" :aria-checked="settings.notify.app" :class="{ 'is-on': settings.notify.app }" @click="settings.notify.app = !settings.notify.app"><i /></button>
              </div>
              <div class="notify-set__row">
                <div><b>{{ n.settings.windows }}</b><small>{{ n.settings.windowsHint }}</small></div>
                <button class="switch" type="button" role="switch" :aria-label="n.settings.windows" :aria-checked="settings.notify.windows" :class="{ 'is-on': settings.notify.windows }" @click="settings.notify.windows = !settings.notify.windows"><i /></button>
              </div>
              <label class="notify-set__check" :class="{ 'is-off': !settings.notify.windows }">
                <input v-model="settings.notify.backgroundOnly" type="checkbox" :disabled="!settings.notify.windows" />
                <span>{{ n.settings.backgroundOnly }}</span>
              </label>
              <p class="notify-set__kinds-label">{{ n.settings.kinds }}</p>
              <div class="notify-set__kinds" role="group" :aria-label="n.settings.kinds">
                <button
                  v-for="kind in KINDS"
                  :key="kind"
                  class="seg__btn"
                  type="button"
                  :aria-pressed="settings.notify[kind]"
                  :class="{ 'is-on': settings.notify[kind] }"
                  @click="settings.notify[kind] = !settings.notify[kind]"
                >
                  <span>{{ n.settings.kind[kind] }}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
        </Transition>
        </div>

        <footer class="settings__foot">
          <button class="settings__reset" type="button" @click="reset">{{ captions.reset }}</button>
          <button class="settings__background-link" type="button" :title="bg.title + ' · ' + summary" @click="focusTab('background')">
            <span class="settings__sample" aria-hidden="true"><BackgroundPhoto :image="currentImage" :fade="album.fade" /></span>
            <span class="settings__background-caption"><small>{{ bg.title }}</small><b>{{ summary }}</b></span>
          </button>
          <button class="btn btn--solid settings__done" type="button" @click="$emit('close')"><span>{{ captions.done }}</span></button>
        </footer>
      </aside>
      </div>
    </div>
  </Transition>
</template>

<style>
.settings {
  position: fixed;
  inset: 0;
  z-index: 50;
}

/* ---------- 遮罩：掃描線＋雜訊橫條 ---------- */
.settings__veil {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.16) 0 1px, transparent 1px 3px);
}

.settings__veil i {
  position: absolute;
  left: 0;
  width: 100%;
  opacity: 0;
  background: var(--accent);
  mix-blend-mode: screen;
}

.settings__veil i:nth-child(1) {
  top: 18%;
  height: 3px;
}
.settings__veil i:nth-child(2) {
  top: 41%;
  height: 22px;
  background: var(--glitch-a);
}
.settings__veil i:nth-child(3) {
  top: 63%;
  height: 2px;
  background: var(--glitch-b);
}
.settings__veil i:nth-child(4) {
  top: 82%;
  height: 9px;
}

/* ---------- 面板 ---------- */
.settings__motion {
  position: absolute;
  inset: 0;
  overflow: clip;
  pointer-events: none;
}
.settings__panel {
  --straighten: calc(0deg - var(--studio-slant));
  --lean: calc(100dvh * tan(var(--straighten)));
  --cut: min(var(--lean), max(7vw, calc(100vw - 540px)));
  --pad: clamp(16px, 2.5vw, 36px);
  --head-h: clamp(100px, 15dvh, 154px);
  /* 左側目錄的寬度；面板跟著加寬，右側內容區維持原本約 664px */
  --nav-w: 156px;
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(100%, calc(664px + var(--nav-w) + var(--cut)));
  container: settings-panel / inline-size;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
  isolation: isolate;
  clip-path: polygon(var(--cut) 0, 100% 0, 100% 100%, calc(var(--cut) - var(--lean)) 100%);
  outline: none;
}
.settings__panel::before {
  content: '';
  position: absolute;
  inset: 0 calc(-1 * var(--lean)) 0 var(--cut);
  transform: skewX(var(--studio-slant));
  transform-origin: left top;
  border-left: 1px solid var(--accent);
  background: var(--bg-raise);
  z-index: -1;
}

.settings__head {
  flex: none;
  height: var(--head-h);
  display: grid;
  align-content: end;
  justify-items: start;
  padding: 0 var(--pad) 12px calc(var(--cut) + var(--pad));
}

/* 標題：兩層色偏分身不定時錯位 */
.settings__title {
  position: relative;
  display: inline-block;
  margin-top: 6px;
  font-size: 48px;
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.06em;
  transform: skewX(var(--studio-slant));
  transform-origin: left bottom;
}

.settings__title::before,
.settings__title::after {
  content: attr(data-text);
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
}

.settings__title::before {
  color: var(--glitch-a);
  animation: title-split-a 4.2s steps(1) infinite;
}

.settings__title::after {
  color: var(--glitch-b);
  animation: title-split-b 4.2s steps(1) infinite;
}

/* 標題下方：左側目錄＋右側內容 */
.settings__main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: var(--nav-w) minmax(0, 1fr);
  /* 目錄從面板斜邊在這個高度的位置往內留 pad */
  padding-left: calc(var(--pad) + max(0px, var(--cut) - var(--head-h) * tan(var(--straighten))));
  border-top: 1px solid var(--line);
}

/* 整欄跟面板左緣同一個斜度：越往下越靠左，項目沿斜邊排成一列 */
.settings__tabs {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 18px 14px 18px 0;
  overflow-y: auto;
  scrollbar-width: none;
  border-right: 1px solid var(--line);
  transform: skewX(var(--studio-slant));
  transform-origin: left top;
}
.settings__group {
  margin: 12px 0 4px 10px;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--text-3);
  transform: skewX(var(--straighten));
  transform-origin: left center;
}
.settings__group:first-child { margin-top: 0; }
.settings__tabs button {
  position: relative;
  min-height: 38px;
  padding: 0 12px 0 14px;
  text-align: start;
  font-size: 13.5px;
  color: var(--text-2);
  border: 1px solid transparent;
  transition: color 0.15s, background-color 0.15s, border-color 0.15s;
}
.settings__tabs button::before {
  content: '';
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: 0;
  width: 3px;
  background: var(--accent);
  scale: 1 0;
  transition: scale var(--dur-base) var(--ease-out);
}
.settings__tabs button:hover { color: var(--text); border-color: var(--line-strong); }
.settings__tabs span { display: block; transform: skewX(var(--straighten)); transform-origin: left center; }
.settings__tabs [aria-selected='true'] { color: var(--on-accent); background: var(--accent); border-color: var(--accent); font-weight: 700; }
.settings__tabs [aria-selected='true']::before { scale: 1 1; background: var(--on-accent); }

.settings__body {
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding-inline: 26px var(--pad);
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

/* 換頁：新內容的左緣是一條 −10° 的斜線，從一側擦到另一側 */
.settings-wipe-fwd-enter-active { animation: settings-wipe-fwd var(--dur-slide) var(--ease-out) both; }
.settings-wipe-back-enter-active { animation: settings-wipe-back var(--dur-slide) var(--ease-out) both; }
@keyframes settings-wipe-fwd {
  from { clip-path: polygon(0 0, 0 0, -18% 100%, 0 100%); translate: -14px 0; }
  to { clip-path: polygon(0 0, 118% 0, 100% 100%, 0 100%); translate: 0 0; }
}
@keyframes settings-wipe-back {
  from { clip-path: polygon(118% 0, 100% 0, 100% 100%, 100% 100%); translate: 14px 0; }
  to { clip-path: polygon(0 0, 100% 0, 100% 100%, -18% 100%); translate: 0 0; }
}

/* 面板窄的時候（小視窗、手機寬度）目錄改回標題下的一排橫向頁籤 */
@container settings-panel (max-width: 720px) {
  .settings__main {
    display: flex;
    flex-direction: column;
    padding-left: 0;
  }
  .settings__tabs {
    flex: none;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    padding: 4px var(--pad) 8px calc(var(--pad) + max(0px, var(--cut) - var(--head-h) * tan(var(--straighten))));
    overflow: visible;
    border-right: 0;
    border-bottom: 1px solid var(--line);
    transform: none;
  }
  .settings__group { display: none; }
  .settings__tabs button {
    min-height: 36px;
    padding: 3px 5px;
    text-align: center;
    font-size: 13px;
    overflow-wrap: anywhere;
    border-color: var(--line-strong);
    transform: skewX(var(--studio-slant));
  }
  .settings__tabs button::before { display: none; }
  .settings__tabs span { transform-origin: center; }
  .settings__body {
    flex: 1;
    padding-inline: calc(var(--pad) + max(0px, var(--cut) - (var(--head-h) + 54px) * tan(var(--straighten)))) var(--pad);
  }
}

/* ---------- 選項列 ---------- */
.set {
  padding: 22px 0;
  border-bottom: 1px solid var(--line);
}

.set--inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.set__label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.set--inline .set__label {
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  margin-bottom: 0;
}

.set__label h3 {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.set__label p {
  font-size: 12px;
  color: var(--text-3);
}

/* 分段按鈕 */
.seg {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 8px;
}

.seg__btn {
  flex: 1;
  height: 42px;
  border: 1px solid var(--line-strong);
  font-size: 13px;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.seg__btn span {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  white-space: nowrap;
  transform: skewX(10deg);
}

.seg__btn:hover {
  border-color: var(--text-2);
  color: var(--text);
}

.seg__btn.is-on {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
  font-weight: 700;
}

/* 色票 */
.swatches {
  display: flex;
  gap: 9px;
  padding: 0 8px;
}

.swatch {
  position: relative;
  flex: 1;
  height: 42px;
  background: var(--c);
  transform: skewX(-10deg);
  transition: transform 0.3s var(--ease-out);
}

.swatch::after {
  content: '';
  position: absolute;
  inset: -5px;
  border: 1px solid var(--text);
  opacity: 0;
  transition: opacity 0.2s;
}

.swatch:hover {
  transform: skewX(-10deg) translateY(-3px);
}

.swatch.is-on::after {
  opacity: 1;
}

/* 自訂顏色：彩虹底＋加號，點擊展開調色盤 */
.swatch--custom {
  display: grid;
  place-items: center;
  color: #fff;
  background: conic-gradient(from 210deg, #ff4d4d, #ffd84d, #5dff6a, #4de1ff, #5a6bff, #ff5ad6, #ff4d4d);
}

.swatch--custom svg {
  transform: skewX(10deg);
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.7));
  transition: rotate 0.35s var(--ease-out);
}

.swatch--custom[aria-expanded='true'] svg {
  rotate: 45deg;
}

/* 開關 */
.switch {
  flex: none;
  position: relative;
  width: 54px;
  height: 28px;
  margin-right: 8px;
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
  transition:
    background-color 0.25s,
    border-color 0.25s;
}

.switch i {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  background: var(--text-3);
  transition:
    translate 0.35s var(--ease-out),
    background-color 0.25s;
}

.switch.is-on {
  background: var(--accent);
  border-color: var(--accent);
}

.switch.is-on i {
  translate: 26px 0;
  background: var(--on-accent);
}
@media (max-width: 600px) {
  .settings__head .eyebrow { max-width: calc(100% - 64px); }
  .settings__head .settings__title { font-size: 34px; }
  .settings__body .set__label { flex-wrap: wrap; gap: 4px; }
  .settings__body .seg__btn span { white-space: normal; }
  .settings__body .swatches { flex-wrap: wrap; gap: 6px; }
  .settings__body .swatch { flex: 1 1 20px; }
}

/* 完成通知 */
.notify-set {
  display: grid;
  gap: 12px;
}

.notify-set__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.notify-set__row b {
  display: block;
  font-size: 13.5px;
  font-weight: 650;
}

.notify-set__row small {
  font-size: 12px;
  color: var(--text-3);
}

.notify-set__check {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 14px;
  font-size: 12.5px;
  color: var(--text-2);
  cursor: pointer;
}

.notify-set__check input {
  accent-color: var(--accent);
}

.notify-set__check.is-off {
  opacity: 0.5;
  cursor: default;
}

.notify-set__kinds-label {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--text-2);
}

.notify-set__kinds {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 0 8px;
}

.notify-set__kinds .seg__btn {
  height: 36px;
}

/* ---------- 底部 ---------- */
.settings__foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(8px, 2vw, 24px);
  padding: 12px var(--pad) 12px calc(var(--pad) + 12px);
  min-height: 66px;
  border-top: 1px solid var(--line);
  background: var(--bg-raise);
}
.settings__reset, .settings__done { flex: none; }
.settings__background-link { min-width: 0; display: flex; align-items: center; gap: 10px; margin-inline-start: auto; text-align: start; }
.settings__sample { position: relative; flex: none; width: 48px; height: 32px; overflow: hidden; transform: skewX(var(--studio-slant)); border: 1px solid var(--line-strong); background-color: var(--bg); }
:root[data-grid='on'] .settings__sample { background-image: linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px); background-size: 8px 8px; }
.settings__sample .bg-photo { width: auto; inset-inline: -3px; transform: skewX(var(--straighten)); }
.settings__background-caption { min-width: 0; }
.settings__background-caption small { display: block; color: var(--text-3); font-size: 11px; }
.settings__background-caption b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
@media (max-width: 450px) {
  .settings__sample { display: none; }
  .settings__foot { gap: 10px; padding-inline: var(--pad); }
}

.settings__reset {
  font-family: var(--font-sans);
  font-size: 13px;
  letter-spacing: 0.04em;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.settings__reset:hover {
  color: var(--accent);
  border-color: var(--accent);
}

/* ---------- 故障進場 ---------- */
.glitch-enter-active .settings__veil {
  animation: veil-in 0.4s steps(1) both;
}

.glitch-enter-active .settings__veil i {
  animation: bar-flash 0.55s steps(1) both;
}

.glitch-enter-active .settings__veil i:nth-child(2) {
  animation-delay: 0.06s;
}
.glitch-enter-active .settings__veil i:nth-child(3) {
  animation-delay: 0.14s;
}
.glitch-enter-active .settings__veil i:nth-child(4) {
  animation-delay: 0.2s;
}

.glitch-enter-active .settings__motion {
  animation: panel-in 0.62s steps(1) both;
}

.glitch-enter-active .settings__head,
.glitch-enter-active .set,
.glitch-enter-active .settings__foot {
  animation: row-in 0.4s steps(1) both;
  animation-delay: calc(0.3s + var(--i, -1) * 70ms);
}

.glitch-leave-active .settings__motion {
  animation: panel-out 0.26s steps(1) both;
}

.glitch-leave-active .settings__veil {
  animation: veil-in 0.26s steps(1) reverse both;
}

@keyframes veil-in {
  0% {
    opacity: 0;
  }
  30% {
    opacity: 1;
  }
  45% {
    opacity: 0.3;
  }
  60%,
  100% {
    opacity: 1;
  }
}

@keyframes bar-flash {
  0% {
    opacity: 0;
    translate: -40% 0;
  }
  15% {
    opacity: 0.7;
    translate: 12% 0;
  }
  35% {
    opacity: 0.25;
    translate: -6% 18px;
  }
  55% {
    opacity: 0.6;
    translate: 3% -30px;
  }
  75%,
  100% {
    opacity: 0;
    translate: 0 0;
  }
}

@keyframes panel-in {
  0% {
    opacity: 0;
    clip-path: inset(0 0 100% 0);
    transform: translateX(48px);
    filter: none;
  }
  8% {
    opacity: 1;
    clip-path: inset(12% 0 76% 0);
    transform: translateX(-34px) skewX(-16deg);
    filter: drop-shadow(-10px 0 var(--glitch-a)) drop-shadow(10px 0 var(--glitch-b));
  }
  17% {
    clip-path: inset(56% 0 28% 0);
    transform: translateX(26px) skewX(9deg);
  }
  26% {
    clip-path: inset(30% 0 52% 0);
    transform: translateX(-14px);
  }
  34% {
    opacity: 0.65;
    clip-path: inset(0 0 64% 0);
    transform: translateX(12px);
  }
  42% {
    opacity: 1;
    clip-path: inset(70% 0 4% 0);
    transform: translateX(-20px) skewX(-7deg);
  }
  52% {
    clip-path: inset(0 0 0 0);
    transform: translateX(8px);
    filter: drop-shadow(-6px 0 var(--glitch-a)) drop-shadow(6px 0 var(--glitch-b));
  }
  60% {
    clip-path: inset(40% 0 42% 0);
    transform: translateX(-8px);
  }
  68% {
    opacity: 0.8;
    clip-path: inset(0 0 0 0);
    transform: translateX(4px);
    filter: drop-shadow(-3px 0 var(--glitch-a)) drop-shadow(3px 0 var(--glitch-b));
  }
  80% {
    opacity: 1;
    transform: translateX(-2px);
  }
  90% {
    transform: none;
    filter: drop-shadow(-1px 0 var(--glitch-a)) drop-shadow(1px 0 var(--glitch-b));
  }
  100% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
    transform: none;
    filter: none;
  }
}

@keyframes panel-out {
  0% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
    transform: none;
    filter: none;
  }
  20% {
    transform: translateX(-10px);
    filter: drop-shadow(-6px 0 var(--glitch-a)) drop-shadow(6px 0 var(--glitch-b));
  }
  40% {
    clip-path: inset(22% 0 36% 0);
    transform: translateX(18px) skewX(8deg);
  }
  60% {
    opacity: 0.7;
    clip-path: inset(60% 0 12% 0);
    transform: translateX(-26px) skewX(-12deg);
  }
  80% {
    clip-path: inset(8% 0 84% 0);
    transform: translateX(40px);
  }
  100% {
    opacity: 0;
    clip-path: inset(0 0 100% 0);
    transform: translateX(60px);
    filter: none;
  }
}

@keyframes row-in {
  0% {
    opacity: 0;
    translate: 26px 0;
    text-shadow: none;
  }
  20% {
    opacity: 1;
    translate: -8px 0;
    text-shadow:
      -4px 0 var(--glitch-a),
      4px 0 var(--glitch-b);
  }
  40% {
    opacity: 0.3;
    translate: 5px 0;
  }
  60% {
    opacity: 1;
    translate: -2px 0;
    text-shadow:
      -2px 0 var(--glitch-a),
      2px 0 var(--glitch-b);
  }
  80% {
    opacity: 0.75;
    translate: 0 0;
  }
  100% {
    opacity: 1;
    translate: 0 0;
    text-shadow: none;
  }
}

@keyframes title-split-a {
  0%,
  100% {
    opacity: 0;
  }
  3% {
    opacity: 0.9;
    translate: -5px 2px;
    clip-path: inset(10% 0 55% 0);
  }
  6% {
    opacity: 0.9;
    translate: 4px -1px;
    clip-path: inset(60% 0 8% 0);
  }
  9% {
    opacity: 0;
  }
  52% {
    opacity: 0.8;
    translate: -3px 0;
    clip-path: inset(35% 0 40% 0);
  }
  55% {
    opacity: 0;
  }
}

@keyframes title-split-b {
  0%,
  100% {
    opacity: 0;
  }
  4% {
    opacity: 0.9;
    translate: 5px -2px;
    clip-path: inset(48% 0 20% 0);
  }
  7% {
    opacity: 0.9;
    translate: -4px 1px;
    clip-path: inset(5% 0 70% 0);
  }
  10% {
    opacity: 0;
  }
  53% {
    opacity: 0.8;
    translate: 3px 0;
    clip-path: inset(62% 0 14% 0);
  }
  56% {
    opacity: 0;
  }
}
</style>
