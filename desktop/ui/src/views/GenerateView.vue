<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import GenAiStudio from '../components/generate/GenAiStudio.vue'
import GenAssistantSetup from '../components/generate/GenAssistantSetup.vue'
import GenCharacterPicker from '../components/generate/GenCharacterPicker.vue'
import GenImagePicker from '../components/generate/GenImagePicker.vue'
import GenLightbox from '../components/generate/GenLightbox.vue'
import GenManual from '../components/generate/GenManual.vue'
import GenTaskDialog from '../components/generate/GenTaskDialog.vue'
import { dismissTop, genUi, notify, resetGenUi } from '../components/generate/genUi'
import { motionMs } from '../composables/motion'
import { handoff } from '../data/handoff'
import { genPrefs, useGenerateStore } from '../data/generateStore'
import { text } from '../i18n/sections/generate'

const t = text
const gen = useGenerateStore()
const { state } = gen

/* ---------- 兩種製作方式：共用同一份配方，隨時切換 ---------- */
const WAYS = ['ai', 'manual'] as const

function setWay(way: (typeof WAYS)[number]) {
  if (genPrefs.way === way) return
  // 另一邊的抽屜與選單不要留著，不然 Esc 會先去關看不到的東西
  Object.assign(genUi, { drawer: null, menu: null, task: null, renaming: null, removing: null })
  genPrefs.way = way
}

const wayMs = computed(() => motionMs('move'))
const bannerMs = computed(() => motionMs('base'))

/* ---------- 其他功能帶過來的資料：進到這頁就消化掉 ---------- */
watch(
  () => [handoff.generate, handoff.generateLora, handoff.generateCharacter, handoff.generateWorkflow, handoff.generateInpaint],
  () => gen.consumeHandoff(),
  { immediate: true },
)

function undoCarried() {
  gen.undoCarried()
  notify(t.value.carried.undone)
}

/* ---------- Esc：由內而外逐層收起；沒有東西要收就不攔截，讓 App 回功能大廳 ---------- */
function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  if (e.key !== 'Escape') return
  if (document.querySelector('.shell.is-muted')) return
  // 輸入法選字中的 Esc 是取消選字，不是要離開這一頁
  if (e.isComposing) return e.stopImmediatePropagation()
  if (dismissTop()) e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  resetGenUi()
})
</script>

<template>
  <!-- 頂列右側：切換製作方式 -->
  <Teleport defer to="#sub-bar-tools">
    <div class="rseg" role="group" :aria-label="t.ways.label">
      <button v-for="way in WAYS" :key="way" type="button" :class="{ 'is-on': genPrefs.way === way }" :aria-pressed="genPrefs.way === way" @click="setWay(way)">
        <span>{{ t.ways[way] }}</span>
      </button>
    </div>
  </Teleport>

  <div class="gen reveal" style="--i: 2">
    <!-- 從別的功能帶入的內容：說明來源，可以一鍵復原 -->
    <Transition name="gen-carried" :duration="bannerMs">
      <div v-if="state.carried && state.carried.target === gen.ws.value.id" class="gen__carried" role="status">
        <b><span>{{ t.carried.label }}</span></b>
        <p>
          <span v-for="part in state.carried.parts" :key="part.kind">
            <small>{{ t.carried.kinds[part.kind] }}</small>
            <strong>{{ part.label }}</strong>
            <em v-if="part.remapped">{{ t.carried.remapped(part.remapped.from, part.remapped.to) }}</em>
          </span>
        </p>
        <button class="btn" type="button" @click="undoCarried">
          <span>
            <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 5.5h6a3 3 0 0 1 0 6H5M5 3 2.5 5.500 5 8" /></svg>
            {{ t.carried.undo }}
          </span>
        </button>
        <button class="gen-ibtn" type="button" :aria-label="t.carried.dismiss" :title="t.carried.dismiss" @click="state.carried = null">
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </div>
    </Transition>

    <!-- 兩種製作方式各佔一整片，切換時左右交叉滑動；都只是藏起來，捲動位置與輸入中的內容都還在 -->
    <!-- 明確指定時間：分頁在背景時瀏覽器不會送出動畫結束事件 -->
    <div class="gen__stage">
      <Transition name="gen-way" :duration="wayMs">
        <div v-show="genPrefs.way === 'ai'" class="gen__pane gen__pane--ai">
          <GenAiStudio @manual="setWay('manual')" />
        </div>
      </Transition>
      <Transition name="gen-way" :duration="wayMs">
        <div v-show="genPrefs.way === 'manual'" class="gen__pane gen__pane--manual">
          <GenManual @ai="setWay('ai')" />
        </div>
      </Transition>
    </div>

    <!-- 浮層：兩種製作方式共用 -->
    <GenTaskDialog />
    <GenLightbox v-if="genPrefs.way !== 'ai' || !gen.active.value" />
    <GenCharacterPicker />
    <GenImagePicker />
    <GenAssistantSetup />

    <!-- 下拉選單掛在這裡，不會被會捲動的欄位裁掉 -->
    <div id="gen-layer" class="gen__layer" />

    <Transition name="rtoast">
      <p v-if="genUi.toast" class="rtoast" role="status"><span>{{ genUi.toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.gen {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

.gen > .rtoast {
  z-index: 22;
}

.gen__layer {
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}

/* ---------- 帶入的提示 ---------- */
.gen__carried {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px calc(var(--gutter) + 4px) 8px var(--gutter);
  border-bottom: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card));
}

.gen__carried > b {
  flex: none;
  margin-left: 4px;
  padding: 0 12px;
  font-size: 12.5px;
  line-height: 24px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.gen__carried > b span {
  display: block;
  transform: skewX(10deg);
}

.gen__carried p {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 20px;
  min-width: 0;
}

.gen__carried p > span {
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
  font-size: 13.5px;
}

.gen__carried small {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
}

.gen__carried strong {
  overflow: hidden;
  font-family: var(--font-display);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gen__carried em {
  flex: none;
  font-size: 12px;
  font-style: normal;
  color: var(--warn);
}

.gen__carried .btn {
  flex: none;
  height: 30px;
}

.gen-carried-enter-active,
.gen-carried-leave-active {
  transition:
    opacity var(--dur-base),
    margin-top var(--dur-base) var(--ease-out);
}

/* 往上收進頂列底下，下面的內容跟著補上來 */
.gen-carried-enter-from,
.gen-carried-leave-to {
  margin-top: -47px;
  opacity: 0;
}

/* ---------- 兩種製作方式 ---------- */
.gen__stage {
  position: relative;
  flex: 1;
  min-height: 0;
}

.gen__pane {
  position: absolute;
  inset: 0;
}

.gen-way-enter-active,
.gen-way-leave-active {
  transition:
    translate var(--dur-move) var(--ease-out),
    opacity var(--dur-base);
}

.gen-way-leave-active {
  pointer-events: none;
}

/* AI 協作在左、手動配方在右：往哪邊切，畫面就往哪邊滑 */
.gen__pane--ai.gen-way-enter-from,
.gen__pane--ai.gen-way-leave-to {
  translate: -7% 0;
  opacity: 0;
}

.gen__pane--manual.gen-way-enter-from,
.gen__pane--manual.gen-way-leave-to {
  translate: 7% 0;
  opacity: 0;
}

/* ---------- 這一頁共用的小元件 ---------- */

/* 區塊與標題 */
.gen-sec {
  min-width: 0;
}

.gen-h {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 22px;
  margin-bottom: 10px;
  font-size: 14px;
  font-weight: 900;
}

.gen-h::before {
  content: '';
  flex: none;
  width: 4px;
  height: 14px;
  background: var(--accent);
  transform: skewX(-10deg);
}

/* 斜向的圖示按鈕 */
.gen-ibtn {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line-strong);
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    color 0.15s;
}

.gen-ibtn svg {
  transform: skewX(10deg);
}

.gen-ibtn:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

/* 文字連結 */
.gen-link {
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--accent);
  border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  transition: border-color 0.15s;
}

.gen-link:hover {
  border-color: var(--accent);
}

/* 助手的頭像：斜切的方塊加名稱第一個字 */
.gen-avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 12%, transparent);
  clip-path: polygon(18% 0, 100% 0, 82% 100%, 0 100%);
  transition:
    background-color 0.2s,
    color 0.2s;
}

.gen-avatar.is-on {
  color: var(--on-accent);
  background: var(--accent);
}

/* 提示詞的標籤；和上一版相比新增的用綠色、移除的用紅色劃掉 */
.gen-tag {
  padding: 1px 7px;
  border: 1px solid var(--line);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text);
  overflow-wrap: anywhere;
}

.gen-tag.is-added {
  border-color: color-mix(in srgb, var(--ok) 60%, transparent);
  font-weight: 700;
  color: var(--ok);
  background: color-mix(in srgb, var(--ok) 13%, transparent);
}

.gen-tag.is-added::before {
  content: '+ ';
}

.gen-tag.is-removed {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--bad) 55%, transparent);
  color: var(--bad);
  text-decoration: line-through;
  background: color-mix(in srgb, var(--bad) 8%, transparent);
}

/* 表單欄位 */
.gen-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.gen-field > span:first-child {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--font-display);
  font-size: 12.5px;
  color: var(--text-2);
}

.gen-field > span:first-child small {
  font-family: var(--font-sans);
  font-size: 11.5px;
  color: var(--text-3);
}

.gen-input,
.gen-area {
  width: 100%;
  min-height: 32px;
  padding: 5px 10px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.gen-input--mono,
.gen-area {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
}

.gen-area {
  padding: 8px 10px;
  resize: vertical;
  line-height: 1.7;
  /* 跟著內容長高 */
  field-sizing: content;
}

.gen-input::placeholder,
.gen-area::placeholder {
  color: var(--text-3);
}

.gen-input:focus,
.gen-area:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

/* 讓圖依比例縮到框內：外框量自己的大小，圖取「寬受限」與「高受限」中較小的那個 */
.gen-fit {
  display: grid;
  place-items: center;
  container-type: size;
}

.gen-fit__img {
  width: min(100cqw, calc(100cqh * var(--ar)));
  aspect-ratio: var(--ar);
}

/* 置中的對話框 */
.gen-modal {
  position: absolute;
  inset: 0;
  z-index: 12;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(8, 8, 12, 0.62);
  backdrop-filter: blur(3px);
}

.gen-modal__box {
  max-height: 100%;
  border: 1px solid var(--line-strong);
  background: var(--card);
  box-shadow: var(--lift);
}

/* 對話框的進場：沿著斜邊掃開 */
.gen-pop-enter-active,
.gen-pop-leave-active {
  transition: opacity var(--dur-base);
}

.gen-pop-enter-active .gen-modal__box {
  animation: gen-wipe var(--dur-slide) var(--ease-out);
}

.gen-pop-leave-active .gen-modal__box {
  transition: translate var(--dur-base) var(--ease-io);
}

.gen-pop-enter-from,
.gen-pop-leave-to {
  opacity: 0;
}

.gen-pop-leave-to .gen-modal__box {
  translate: 0 12px;
}

@keyframes gen-wipe {
  from {
    clip-path: polygon(0 0, 0 0, -14% 100%, -14% 100%);
  }
  to {
    clip-path: polygon(0 0, 114% 0, 100% 100%, -14% 100%);
  }
}

@media (max-width: 900px) {
  .gen__carried {
    flex-wrap: wrap;
  }

  .gen-modal {
    padding: 10px;
  }
}
</style>
