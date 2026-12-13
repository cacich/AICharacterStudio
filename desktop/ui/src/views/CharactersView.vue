<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import CharacterConfirm from '../components/characters/CharacterConfirm.vue'
import CharacterFile from '../components/characters/CharacterFile.vue'
import CharacterRoster from '../components/characters/CharacterRoster.vue'
import { isUnsaved, portraitFit, useCharacterStats, type JumpTarget, type Shape } from '../components/characters/shared'
import { goTo, resetSubBar, route, subBar, travel } from '../composables/subRoute'
import { useToast } from '../composables/useToast'
import { DURATION, motionMs, play, wait } from '../composables/motion'
import { isReducedMotion } from '../composables/useSettings'
import { handoff } from '../data/handoff'
import { useCharactersStore, type Character } from '../data/charactersStore'
import { fail, reload } from '../data/production'
import {live} from '../data/workstation'
import { messages } from '../i18n'
import { text } from '../i18n/sections/characters'

const m = messages
const t = text
const { find, create, remove } = useCharactersStore()
const { statsOf } = useCharacterStats()

/* ---------- 路由：#/characters（陣容）、#/characters/<id>（角色檔案） ---------- */
// 跳去別的功能時網址會先變、畫面晚一點才換掉；這段時間維持原本的那一層，不要閃回陣容
const sub = ref<string[]>([])
watch(
  () => route.parts,
  (parts) => {
    if (parts[0] === 'characters') sub.value = parts.slice(1)
  },
  { immediate: true },
)

const character = computed(() => (sub.value[0] ? find(sub.value[0]) : null))
const mode = computed(() => (character.value ? 'file' : 'roster'))

// 還沒存過的新角色，離開它的檔案時就移除，不留下空白資料
function purge(id: string) {
  const left = find(id)
  if (left && isUnsaved(left)) remove(id)
}

watch(
  () => character.value?.id,
  (_now, old) => {
    if (old) purge(old)
  },
)

/* ---------- 轉場：被點的立繪條繼續展開成角色檔案左側的立繪欄 ---------- */
/**
 * 做法：畫面最上層放一個立繪的「分身」，用裁切範圍從立繪條的平行四邊形補間到立繪欄的形狀，
 * 裡面的圖同步從立繪條裡的位置移到立繪欄的位置；本尊（立繪條、立繪欄）這段時間先藏起來。
 * 同時陣容裡其餘的立繪條往兩邊滑出、工具列與新增長條退到畫面外，右側的表單晚一點浮上來。
 * 返回時整個反過來。
 */
/** 立繪分身飛行；陣容滑出、滑回的 CSS 用同一個 --dur-move */
const FLY_MS = DURATION.move
const SLIDE_MS = DURATION.move

const rootEl = ref<HTMLElement>()
const roster = ref<InstanceType<typeof CharacterRoster>>()
const file = ref<InstanceType<typeof CharacterFile>>()
const heroEl = ref<HTMLElement>()
const heroArt = ref<HTMLElement>()
const heroShade = ref<HTMLElement>()

/** 轉場進行中：in 進角色檔案，out 回陣容。這段時間兩層同時在畫面上。 */
const flight = ref<'in' | 'out' | null>(null)
/** 轉場的主角（角色 id）：它在陣容裡的那一條保持展開 */
const morph = ref<string | null>(null)
/** 分身要畫的立繪；有值的時候本尊藏起來 */
/** 連同立繪的比例與顯示位置，飛行中的分身和兩端的立繪才會擺在同一個位置 */
const hero = ref<Pick<Character, 'hue' | 'art' | 'portraitRatio' | 'portraitFocus'> | null>(null)
const portraitOf = (c: Character) => ({ hue: c.hue, art: c.art, portraitRatio: c.portraitRatio, portraitFocus: c.portraitFocus })
/** 陣容是否處於「滑出去」的狀態 */
const away = ref(false)
let busy = false

// 沒有經過轉場就換層（直接開網址、上一頁、精簡動態）時，陣容的狀態直接對齊
watch(
  mode,
  (now) => {
    if (!flight.value) away.value = now === 'file'
  },
  { immediate: true },
)

// 窄畫面是上下堆疊的版面，沒有並排的立繪欄可以展開
const plain = () => isReducedMotion() || window.innerWidth <= 900

function fly(from: Shape, to: Shape, options: { fade?: 'in' | 'out'; shade: 'in' | 'out' }) {
  const root = rootEl.value!
  const box = root.getBoundingClientRect()
  // 分身是相對於這個畫面定位的，量到的視窗座標要換算回來
  const ox = box.left + root.clientLeft
  const oy = box.top + root.clientTop
  const px = (n: number) => `${n.toFixed(1)}px`
  const outline = (shape: Shape): Keyframe => ({ clipPath: `polygon(${shape.quad.map(([x, y]) => `${px(x - ox)} ${px(y - oy)}`).join(', ')})` })
  const picture = (shape: Shape): Keyframe => ({ left: px(shape.art.left - ox), top: px(shape.art.top - oy), width: px(shape.art.width), height: px(shape.art.height) })
  const timing = { duration: FLY_MS }
  const linear = { duration: FLY_MS, easing: 'linear' }

  const jobs = [
    play(heroEl.value!, [outline(from), outline(to)], timing),
    play(heroArt.value!, [picture(from), picture(to)], timing),
    // 立繪條底部壓著一層暗色（上面有字），展開時淡掉、收回時補回來，兩端才接得起來
    play(heroShade.value!, options.shade === 'out' ? [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], linear),
  ]
  if (options.fade === 'in') jobs.push(play(heroEl.value!, [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], linear))
  if (options.fade === 'out') jobs.push(play(heroEl.value!, [{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], linear))
  return Promise.all(jobs)
}

function endFlight() {
  hero.value = null
  flight.value = null
  morph.value = null
  away.value = mode.value === 'file'
  busy = false
}

/** 進角色檔案。origin 是展開的起點（立繪條或新增長條），沒有就直接切換。 */
async function enterFile(target: Character, origin: Shape | null, fade = false) {
  if (!origin) return goTo('characters', target.id)
  busy = true
  flight.value = 'in'
  morph.value = target.id
  hero.value = portraitOf(target)
  away.value = true
  goTo('characters', target.id)
  await nextTick()

  const to = file.value?.measure() ?? null
  if (to && heroEl.value) await fly(origin, to, { fade: fade ? 'in' : undefined, shade: 'out' })
  endFlight()
}

function openCharacter(target: Character) {
  if (busy) return
  enterFile(target, plain() ? null : (roster.value?.measure(target.id) ?? null))
}

/** 新增角色：先建立空白角色，直接進到它的檔案；從底部那條長條展開 */
function createCharacter() {
  if (busy) return
  const origin = plain() ? null : (roster.value?.measureAdd() ?? null)
  enterFile(create(), origin, true)
}

/**
 * 回陣容。立繪欄收回成陣容裡的那一條；那一條不在畫面上（被篩掉、新角色沒存、已刪除）時，
 * 立繪欄原地淡出，陣容照樣從兩邊滑回來。
 */
async function leaveFile(withHero = true) {
  const leaving = character.value
  if (busy || !leaving) return
  if (plain()) {
    return goTo('characters')
  }

  busy = true
  const from = withHero ? (file.value?.measure() ?? null) : null
  flight.value = 'out'
  morph.value = leaving.id
  hero.value = from ? portraitOf(leaving) : null
  goTo('characters')
  await nextTick()

  // 陣容這時是以「滑出去」的樣子出現的。先把主角捲進畫面、量好位置（順便讓瀏覽器算好起點），再讓其餘的滑回來
  roster.value?.reveal(leaving.id)
  await nextTick()
  const to = from ? (roster.value?.measure(leaving.id) ?? null) : null
  roster.value?.settle()
  away.value = false

  if (from && heroEl.value) await fly(from, to ?? from, { fade: to ? undefined : 'out', shade: 'in' })
  else await wait(SLIDE_MS)
  endFlight()
}

/* ---------- 確認：放棄未儲存的變更、刪除角色 ---------- */
type Dialog = { kind: 'discard'; action: () => void } | { kind: 'remove'; character: Character }
const dialog = ref<Dialog | null>(null)

/** 有未儲存的變更時，離開前先問 */
function guard(action: () => void) {
  if (file.value?.dirty) dialog.value = { kind: 'discard', action }
  else action()
}

const requestBack = () => guard(() => leaveFile())

async function confirmDialog() {
  const current = dialog.value
  dialog.value = null
  if (!current) return
  if (current.kind === 'discard') return current.action()
  try {
    await remove(current.character.id)
    goTo('characters')
    notify(t.value.confirm.deleted)
    if (live) reload()
  } catch (error) { fail(error) }
}

const removeNote = computed(() => {
  if (dialog.value?.kind !== 'remove') return ''
  const stats = statsOf(dialog.value.character)
  return stats.assets || stats.versions ? t.value.confirm.deleteLinked(stats.assets, stats.versions) : ''
})

/* ---------- 跨功能 ---------- */
async function jump(to: JumpTarget) {
  const from = character.value
  if (!from) return
  if (to === 'generate') {
    try { await file.value?.saveSelectionForGeneration() }
    catch (error) { fail(error); return }
    if (character.value?.id !== from.id) return
  }
  // 目的頁的返回鈕會回到這個角色
  const here = from.name || t.value.file.newTitle
  guard(() => {
    if (to === 'assets') {
      handoff.assetsCharacter = live?from.id:from.name
      travel(['assets', 'training'], here)
    } else if (to === 'lora') {
      const lora = statsOf(from).lora
      travel(lora ? ['lora', lora.id] : ['lora'], here)
    } else if (to === 'train') {
      travel(['lora', 'train'], here)
    } else {
      handoff.generateCharacter = from.id
      travel(['generate'], here)
    }
  })
}

// 第三層改寫頂列：標題換成角色名稱，返回鈕回角色管理
watchEffect(() => {
  const current = character.value
  if (!current) return resetSubBar()
  subBar.title = current.name || t.value.file.newTitle
  subBar.backLabel = m.value.features.characters.title
  subBar.back = requestBack
  subBar.guardLeave = guard
})

/* ---------- 回饋訊息 ---------- */
const { toast, notify } = useToast()

/* ---------- Esc：由內而外逐層收起 ---------- */
function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  if (e.key !== 'Escape') return
  if (document.querySelector('.shell.is-muted')) return
  const inFile = mode.value === 'file'
  // 選字中的 Esc 是取消選字，不是要離開
  if (e.isComposing) {
    if (inFile) e.stopImmediatePropagation()
    return
  }
  if (busy) return e.stopImmediatePropagation()
  // 陣容沒有東西要收時不攔截；Esc 不離開工作區，所以停在陣容
  if (!inFile) {
    if (roster.value?.dismiss()) e.stopImmediatePropagation()
    return
  }
  if (!file.value?.dismiss()) requestBack()
  e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  if (character.value) purge(character.value.id)
  resetSubBar()
})
</script>

<template>
  <!-- 頂列右側：用這個角色生成（只在角色檔案顯示；新角色存檔後才有） -->
  <Teleport defer to="#sub-bar-tools">
    <button v-if="character && !isUnsaved(character) && !character.work" class="btn btn--solid" type="button" :disabled="!!flight" @click="jump('generate')">
      <span>
        {{ t.file.generate }}
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
      </span>
    </button>
  </Teleport>

  <div ref="rootEl" class="chr reveal" :class="{ 'is-flying': !!hero }" style="--i: 2">
    <!-- 第二層：陣容。進第三層時只是藏起來，回來時篩選與捲動位置都還在 -->
    <CharacterRoster
      v-show="mode === 'roster' || !!flight"
      ref="roster"
      :active="mode === 'roster' && !flight && !dialog"
      :away="away"
      :morph="morph"
      :ghost="!!hero"
      :inert="mode !== 'roster' || !!flight || !!dialog || undefined"
      @open="openCharacter"
      @create="createCharacter"
    />

    <!-- 第三層：角色檔案 -->
    <!-- 明確指定時間：分頁在背景時瀏覽器不會送出動畫結束事件，舊畫面會卡在上面 -->
    <Transition name="chrf" :duration="{ enter: 0, leave: motionMs('base') }">
      <CharacterFile
        v-if="character"
        ref="file"
        :key="character.id"
        :character="character"
        :flying="flight === 'in'"
        :inert="!!flight || undefined"
        @notify="notify"
        @jump="jump"
        @remove="dialog = { kind: 'remove', character }"
      />
    </Transition>

    <!-- 轉場用的立繪分身；串接後裡面換成 <img>（object-fit: cover） -->
    <div v-if="hero" ref="heroEl" class="chr-hero" aria-hidden="true">
      <span ref="heroArt" class="chr-hero__art">
        <b class="pfit" :style="portraitFit(hero)" />
        <i ref="heroShade" />
      </span>
    </div>

    <CharacterConfirm
      v-if="dialog?.kind === 'discard'"
      :title="t.confirm.discardTitle"
      :note="t.confirm.discardNote"
      :ok="t.confirm.discard"
      :cancel="t.confirm.keepEditing"
      @cancel="dialog = null"
      @confirm="confirmDialog"
    />
    <CharacterConfirm
      v-else-if="dialog?.kind === 'remove'"
      danger
      :title="t.confirm.deleteTitle(dialog.character.name)"
      :note="t.confirm.deleteNote"
      :extra="removeNote"
      :ok="t.confirm.delete"
      :cancel="t.confirm.cancel"
      :art="dialog.character"
      @cancel="dialog = null"
      @confirm="confirmDialog"
    />

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.chr {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

/* 回饋訊息放高一點，不要壓在底部的新增長條與儲存列上 */
.chr > .rtoast {
  bottom: 96px;
  z-index: 13;
}

.chr > .chrf {
  z-index: 1;
}

/* ---------- 陣容 ↔ 角色檔案 ---------- */

/* 立繪的分身：整個畫面大小，靠裁切範圍決定露出哪一塊 */
.chr-hero {
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
  will-change: clip-path;
}

.chr-hero__art {
  position: absolute;
  display: block;
  container-type: size;
}

.chr-hero__art i {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(to top, rgba(8, 8, 12, 0.88), rgba(8, 8, 12, 0.4) 36%, transparent 64%);
}

/* 分身在飛的時候，立繪欄本尊先不顯示 */
.chr.is-flying .chrf__canvas {
  visibility: hidden;
}

/* 離開角色檔案：表單往下沉、淡出，立繪欄交給分身（沒有分身時跟著淡出） */
.chrf-leave-active {
  pointer-events: none;
}

.chrf-leave-active .chrf__panel {
  transition:
    opacity var(--dur-fast),
    translate var(--dur-base) var(--ease-io);
}

.chrf-leave-to .chrf__panel {
  opacity: 0;
  translate: 0 24px;
}

/* 右側補上的立繪三角形跟著表單一起淡出 */
.chrf-leave-active .chrf__spill {
  transition: opacity var(--dur-fast);
}

.chrf-leave-to .chrf__spill {
  opacity: 0;
}

.chrf-leave-active .chrf__stage {
  transition: opacity var(--dur-base);
}

.chrf-leave-to .chrf__stage {
  opacity: 0;
}
</style>
