<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useGenerateStore, type Session } from '../../data/generateStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { tileArt } from '../refs/art'
import { genUi } from './genUi'
import { TASK_ICON } from './taskIcons'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const emit = defineEmits<{
  /** 回到新對話畫面 */
  new: []
  collapse: []
}>()

const t = text
const m = messages
const gen = useGenerateStore()
const { state } = gen

const titleOf = (session: Session) => session.title || t.value.tasks[session.kind].title

/* ---------- 搜尋與分組 ---------- */
const q = ref('')
const tokens = computed(() => q.value.toLowerCase().split(/\s+/).filter(Boolean))

function matches(session: Session) {
  if (!tokens.value.length) return true
  const said = session.items.map((item) => (item.kind === 'user' ? item.text : '')).join('\n')
  const hay = [titleOf(session), gen.characterOf(session)?.name, t.value.tasks[session.kind].title, said].filter(Boolean).join('\n').toLowerCase()
  return tokens.value.every((token) => hay.includes(token))
}

const GROUPS = ['today', 'yesterday', 'earlier'] as const
const DAY = 86_400_000

/** 依最後更新的時間分成今天、昨天、更早；有新動靜的那一場會排到最前面 */
const groups = computed(() => {
  const today = new Date().setHours(0, 0, 0, 0)
  const list = state.sessions.filter(matches).sort((a, b) => b.updatedAt - a.updatedAt)
  const keyOf = (session: Session) => (session.updatedAt >= today ? 'today' : session.updatedAt >= today - DAY ? 'yesterday' : 'earlier')
  return GROUPS.map((key) => ({ key, sessions: list.filter((session) => keyOf(session) === key) })).filter((group) => group.sessions.length)
})

/** 最後更新的時間：今天顯示幾點幾分，昨天顯示「昨天」，更早顯示日期 */
function when(session: Session) {
  const d = new Date(session.updatedAt)
  const today = new Date().setHours(0, 0, 0, 0)
  if (session.updatedAt >= today) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (session.updatedAt >= today - DAY) return t.value.sessions.groups.yesterday
  return `${d.getMonth() + 1}/${d.getDate()}`
}

const imagesOf = (session: Session) => session.rounds.reduce((sum, round) => sum + round.images.length, 0)
/** 助手還在回覆，或有圖還在跑 */
const busy = (session: Session) => session.thinking || session.rounds.some((round) => round.images.some(image =>
  image.jobStatus ? ['queued', 'running'].includes(image.jobStatus) : !image.done && !image.failure))

/* ---------- 改名 ---------- */
const renameText = ref('')
const renameInput = ref<HTMLInputElement[]>([])
const renamingId = computed(() => (genUi.renaming?.startsWith('list:') ? genUi.renaming.slice(5) : null))

async function startRename(session: Session) {
  renameText.value = titleOf(session)
  genUi.renaming = `list:${session.id}`
  await nextTick()
  renameInput.value[0]?.select()
}

/** Enter 或點到別的地方：存起來。按 Esc 是直接放棄（由整頁的 Esc 處理把改名狀態清掉）。 */
function commitRename(session: Session) {
  if (renamingId.value !== session.id) return
  gen.renameSession(session.id, renameText.value)
  genUi.renaming = null
}

// 搜尋條件一變，正在改名的那一列可能就不在清單上了
watch(q, () => (genUi.renaming = null))
</script>

<!-- 對話紀錄：每一場對話一筆，點了切換過去 -->
<template>
  <div class="gses">
    <header class="gses__head">
      <button class="btn btn--solid gses__new" type="button" :class="{ 'is-here': !state.activeId }" @click="emit('new')">
        <span>
          <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 2v10M2 7h10" /></svg>
          {{ t.chat.reset }}
        </span>
      </button>
      <button class="gen-ibtn" type="button" :aria-label="`${t.common.collapse} ${t.sessions.title}`" :title="t.common.collapse" @click="emit('collapse')">
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8.5 3 4.5 7l4 4M12 3v8" /></svg>
      </button>
    </header>

    <label class="rsearch gses__search">
      <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5 14 14" />
      </svg>
      <input v-model="q" type="search" :placeholder="t.sessions.search" :aria-label="t.sessions.search" spellcheck="false" />
      <button v-if="q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="q = ''">
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </label>

    <nav class="gses__list gen-scroll" :aria-label="t.sessions.title">
      <section v-for="group in groups" :key="group.key">
        <h3>{{ t.sessions.groups[group.key] }}</h3>
        <ul>
          <li v-for="session in group.sessions" :key="session.id" :class="{ 'is-on': session.id === state.activeId, 'is-renaming': renamingId === session.id }">
            <!-- 整列都可以點；改名與刪除疊在上面 -->
            <button class="gses__open" type="button" :aria-current="session.id === state.activeId || undefined" :aria-label="titleOf(session)" @click="gen.openSession(session.id)" />

            <span class="gses__kind" :title="t.tasks[session.kind].title">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path :d="TASK_ICON[session.kind]" /></svg>
            </span>

            <div class="gses__text">
              <input
                v-if="renamingId === session.id"
                ref="renameInput"
                v-model="renameText"
                class="gen-input"
                type="text"
                maxlength="60"
                :aria-label="t.common.rename"
                @keydown.enter.prevent="commitRename(session)"
                @blur="commitRename(session)"
              />
              <strong v-else>{{ titleOf(session) }}</strong>

              <p v-if="gen.characterOf(session)" class="gses__who">
                <!-- 立繪示意圖；串接後換成 <img> -->
                <i :style="{ background: tileArt(gen.characterOf(session)!.hue, gen.characterOf(session)!.art) }" />
                {{ gen.characterOf(session)!.name }}
              </p>

              <p class="gses__meta">
                <b v-if="session.current">v{{ session.current }}</b>
                <span v-if="imagesOf(session)">{{ t.round.images(imagesOf(session)) }}</span>
                <span v-if="busy(session)" class="gses__busy"><i />{{ t.sessions.busy }}</span>
                <time>{{ when(session) }}</time>
              </p>
            </div>

            <div class="gses__tools">
              <button type="button" :aria-label="`${t.common.rename} ${titleOf(session)}`" :title="t.common.rename" @click="startRename(session)">
                <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M9.5 2.5l2 2L5 11H3V9z" /></svg>
              </button>
              <button class="is-bad" type="button" :aria-label="`${t.common.delete} ${titleOf(session)}`" :title="t.common.delete" @click="genUi.removing = session.id">
                <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M2.5 4h9M5.5 4V2.5h3V4M3.5 4l.5 7.500h6l.5-7.500" /></svg>
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- 一場對話都沒有（上方已有「新對話」）；有對話但搜尋不到：清除搜尋。
           標題用 h4，避開分組標題 .gses__list h3 的黏頂樣式 -->
      <EmptyState v-if="!state.sessions.length" compact :level="4" :title="et.sessions.title" />
      <EmptyState v-else-if="!groups.length" compact :level="4" :title="t.sessions.empty">
        <button class="btn" type="button" @click="q = ''"><span>{{ et.clearSearch }}</span></button>
      </EmptyState>
    </nav>
  </div>
</template>

<style>
.gses {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* 右緣留給調整寬度的把手，捲軸才不會被它蓋住 */
  padding-right: 6px;
}

.gses__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px 0 calc(var(--gai-edge) + 4px);
}

.gses__new {
  flex: 1;
  height: 36px;
}

.gses__new span {
  justify-content: center;
}

.gses__search {
  flex: none;
  height: 34px;
  margin: 10px 20px 0 calc(var(--gai-edge) + 4px);
}

.gses__search input {
  font-size: 13px;
}

.gses__list {
  flex: 1;
  min-height: 0;
  margin-top: 6px;
  padding: 0 8px 28px var(--gai-edge);
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.gses__list h3 {
  position: sticky;
  top: 0;
  z-index: 3;
  padding: 10px 2px 5px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-3);
  background: var(--card);
}

.gses__list ul {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gses__list li {
  position: relative;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 9px;
  padding: 8px 8px 8px 9px;
  border-left: 3px solid transparent;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.gses__list li:hover,
.gses__list li:focus-within {
  background: color-mix(in srgb, var(--text) 6%, transparent);
}

/* 目前這一場 */
.gses__list li.is-on {
  border-left-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--card-hover));
}

.gses__open {
  position: absolute;
  inset: 0;
}

.gses__open:focus-visible {
  outline-offset: -2px;
}

/* 工作內容的圖示 */
.gses__kind {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  color: var(--text-2);
  background: color-mix(in srgb, var(--text) 9%, transparent);
  clip-path: polygon(18% 0, 100% 0, 82% 100%, 0 100%);
  pointer-events: none;
}

.gses__list li.is-on .gses__kind {
  color: var(--on-accent);
  background: var(--accent);
}

.gses__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  pointer-events: none;
}

.gses__text strong {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 24px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gses__text .gen-input {
  position: relative;
  z-index: 2;
  height: 26px;
  min-height: 0;
  padding: 0 7px;
  font-size: 13.5px;
  pointer-events: auto;
}

.gses__who {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  color: var(--text-2);
}

.gses__who i {
  flex: none;
  width: 14px;
  height: 18px;
}

.gses__meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--text-3);
}

.gses__meta b {
  color: var(--accent);
}

.gses__meta time {
  margin-left: auto;
}

.gses__busy {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: var(--font-sans);
  color: var(--accent);
}

.gses__busy i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  animation: badge-pulse 1.1s ease-in-out infinite;
}

/* 改名、刪除：滑鼠移上去或用鍵盤走到這一列才出現 */
.gses__tools {
  position: absolute;
  top: 7px;
  right: 6px;
  z-index: 2;
  display: flex;
  gap: 3px;
  opacity: 0;
  transition: opacity 0.15s;
}

.gses__list li:hover .gses__tools,
.gses__list li:focus-within .gses__tools {
  opacity: 1;
}

.gses__list li.is-renaming .gses__tools {
  display: none;
}

.gses__tools button {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    color 0.15s;
}

.gses__tools svg {
  transform: skewX(10deg);
}

.gses__tools button:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.gses__tools button.is-bad:hover {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}

@media (max-width: 900px) {
  /* 窄畫面是上下堆疊，側欄不收合 */
  .gses__head .gen-ibtn {
    display: none;
  }
}
</style>
