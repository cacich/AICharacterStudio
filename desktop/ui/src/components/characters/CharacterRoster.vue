<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, toRef, watch, watchEffect } from 'vue'
import { isReducedMotion, settings } from '../../composables/useSettings'
import { DURATION, EASE } from '../../composables/motion'
import { useCharactersStore, type Character } from '../../data/charactersStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/characters'
import { text as et } from '../../i18n/sections/empty'
import RailArrow from '../../shared/components/RailArrow.vue'
import { useRosterRail } from './useRosterRail'
import EmptyState from '../../shared/components/EmptyState.vue'
import { isUnsaved, portraitFit, rosterGeometry, slantedShape, useCharacterStats, type Shape } from './shared'

const props = defineProps<{
  /** 陣容是目前操作中的畫面（不在轉場、沒有被對話框蓋住） */
  active: boolean
  /** 進出角色檔案時：立繪條往兩邊滑出，工具列與新增長條退到畫面外 */
  away: boolean
  /** 轉場的主角：保持展開，其餘的以它為界分成左右兩邊 */
  morph: string | null
  /** 主角由轉場用的分身代替，本尊先藏起來 */
  ghost: boolean
}>()

const emit = defineEmits<{ open: [character: Character]; create: [] }>()

const m = messages
const t = text
const { state, toggleFavorite } = useCharactersStore()
const { statsOf } = useCharacterStats()

/* ---------- 篩選 ---------- */
const FACETS = ['game', 'tag'] as const
const trainingFilters = ['assets', 'versions'] as const
type Facet = (typeof FACETS)[number]

const filters = reactive({
  q: '',
  fav: false,
  assets: false,
  versions: false,
  days: 0,
  game: [] as string[],
  tag: [] as string[],
})

const pick: Record<Facet, (character: Character) => string[]> = {
  game: (c) => (c.game ? [c.game] : []),
  tag: (c) => c.tags,
}

const saved = computed(() => state.characters.filter((c) => !isUnsaved(c)))
const statsById = computed(() => new Map(saved.value.map(c => [c.id, statsOf(c)])))
const nameOrder = computed(() => new Intl.Collator(settings.locale, { numeric: true, sensitivity: 'base' }))
const roster = computed(() => {
  const { compare } = nameOrder.value
  // 跨作品的「多人構圖」排在最前面；同一部作品裡，作品格排在該作品角色的最前面
  return [...saved.value].sort((a, b) => Number(!!b.mixed) - Number(!!a.mixed) || compare(a.game.trim(), b.game.trim()) || Number(!!b.work) - Number(!!a.work) || compare(a.name.trim(), b.name.trim()) || compare(a.id, b.id))
})

const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))
const searchable = computed(() => new Map(roster.value.map((c) => [c.id, [c.name, c.game, c.trigger, ...c.tags].join('\n').toLowerCase()])))
const now = ref(Date.now())
watch(() => filters.days, (days, _previous, onCleanup) => {
  if (!days) return
  now.value = Date.now()
  const timer = window.setInterval(() => { now.value = Date.now() }, 60_000)
  onCleanup(() => window.clearInterval(timer))
})

/** 是否通過篩選；skip 可略過其中一個面向（統計該面向各選項的數量時使用） */
function passes(character: Character, skip?: Facet | 'fav') {
  if (skip !== 'fav' && filters.fav && !character.favorite) return false
  const stats = statsById.value.get(character.id)!
  if ((filters.assets && !stats.assets) || (filters.versions && !stats.versions)) return false
  if (filters.days && character.updatedAt < now.value - filters.days * 86_400_000) return false
  if (tokens.value.length) {
    const haystack = searchable.value.get(character.id) ?? ''
    if (!tokens.value.every((token) => haystack.includes(token))) return false
  }
  return FACETS.every((key) => key === skip || !filters[key].length || pick[key](character).some((value) => filters[key].includes(value)))
}

/** 某個面向的全部選項，數量是套用其他條件之後的；依總數排序（同數量照資料順序），篩選或收藏變動時順序不會跳 */
function options(key: Facet) {
  const total = new Map<string, number>()
  const tally = new Map<string, number>()
  for (const character of saved.value) {
    const ok = passes(character, key)
    for (const value of pick[key](character)) {
      total.set(value, (total.get(value) ?? 0) + 1)
      if (ok) tally.set(value, (tally.get(value) ?? 0) + 1)
    }
  }
  return [...total].sort((a, b) => b[1] - a[1]).map(([value]) => ({ value, count: tally.get(value) ?? 0 }))
}

const gameOptions = computed(() => options('game'))
const tagOptions = computed(() => options('tag'))
const favCount = computed(() => roster.value.filter((c) => c.favorite && passes(c, 'fav')).length)
const panel = ref<'works' | 'more' | null>(null)
const worksButton = ref<HTMLButtonElement>()
const moreButton = ref<HTMLButtonElement>()
const workQuery = ref('')
const tagQuery = ref('')
const matchingWorks = computed(() => gameOptions.value.filter(o => o.value.toLowerCase().includes(workQuery.value.trim().toLowerCase())))
const matchingTags = computed(() => tagOptions.value.filter(o => o.value.toLowerCase().includes(tagQuery.value.trim().toLowerCase())))
const advancedCount = computed(() => filters.tag.length + [tokens.value.length, filters.fav, filters.assets, filters.versions, filters.days].filter(Boolean).length)

const workLane = ref<HTMLElement>()
const workTrack = ref<HTMLElement>()
const visibleWorks = ref(0)
function fitWorks() {
  if (!workLane.value || !workTrack.value) return
  const right = workLane.value.getBoundingClientRect().right - 3
  const buttons = Array.from(workTrack.value.children)
  const firstClipped = buttons.findIndex(el => el.getBoundingClientRect().right > right)
  visibleWorks.value = firstClipped < 0 ? buttons.length : firstClipped
}
watch(gameOptions, fitWorks, { flush: 'post' })

function togglePanel(next: 'works' | 'more') {
  panel.value = panel.value === next ? null : next
}

/**
 * 全部角色都留在畫面上，沒通過篩選的只是收合起來（才有收合、展開的動畫）。
 */
const entries = computed(() => roster.value.map((character) => ({ character, stats: statsById.value.get(character.id)!, shown: passes(character) })))
const shownIds = computed(() => entries.value.filter(entry => entry.shown).map(entry => entry.character.id))
const shownCount = computed(() => shownIds.value.length)
const { viewport, rail, row, first, slots, sideCount, overflow, moving, railStyle, move, reveal, enterEdge, leaveEdge,
  onWheel, onPointerDown, onPointerMove, onPointerUp, onClickCapture } = useRosterRail(shownIds, toRef(props, 'active'))

// 只輪替符合篩選的角色，保留每個角色原本的 DOM 與收合動畫。
const ordered = computed(() => {
  const list = entries.value
  const start = first.value ? list.findIndex(e => e.character.id === shownIds.value[first.value]) : 0
  const rotated = start > 0 ? [...list.slice(start), ...list.slice(0, start)] : list
  let slot = 0
  return rotated.map(entry => ({ ...entry, slot: entry.shown ? slot++ : -1 }))
})

// 左側接上上一輪的尾端。右側優先使用原本的立繪條，剩餘空間再補下一輪的開頭。
// 補上的只有圖和名字，不增加可操作的角色或改變統計。
const previews = computed(() => {
  if (!overflow.value) return []
  const list = ordered.value.filter(entry => entry.shown)
  const result = []
  for (let distance = 1; distance <= sideCount.value + 1; distance++) {
    const last = list.length - 1 - (distance - 1) % list.length
    if (distance <= sideCount.value) result.push({ side: 'left', distance, character: list[last].character })
    const right = slots.value + distance - 1
    if (right >= list.length) result.push({ side: 'right', distance, character: list[right % list.length].character })
  }
  return result
})

function toggleIn(list: string[], value: string) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

function clearAdvanced() {
  Object.assign(filters, { q: '', fav: false, assets: false, versions: false, days: 0, tag: [] })
  tagQuery.value = ''
}

function clearFilters() {
  clearAdvanced()
  filters.game = []
  workQuery.value = ''
}

// 選中的作品或標籤被改掉、刪掉之後，切換鈕會跟著消失；條件也要一起拿掉，不然會卡在關不掉的篩選
watchEffect(() => {
  for (const key of FACETS) {
    const known = new Set(roster.value.flatMap(pick[key]))
    if (filters[key].some((value) => !known.has(value))) filters[key] = filters[key].filter((value) => known.has(value))
  }
})

/* ---------- 轉場 ---------- */
const addEl = ref<HTMLElement>()

const strip = (id: string) => row.value?.querySelector<HTMLElement>(`.chrs[data-chr="${CSS.escape(id)}"]`) ?? null

/** 往哪一邊滑出、延遲多久：以轉場的主角為界，離它越遠越晚動；沒有主角時從中間分開 */
const pivot = computed(() => {
  const at = props.morph ? ordered.value.find(entry => entry.character.id === props.morph)?.slot ?? -1 : -1
  return at >= 0 ? at : (slots.value - 1) / 2
})

function flightStyle(index: number) {
  const distance = index - pivot.value
  return { '--chr-side': distance < 0 ? -1 : 1, '--chr-stagger': `${Math.min(Math.abs(distance), 6) * 26}ms` }
}

/** 某個角色的立繪條目前在畫面上的形狀；被篩掉或不存在就是 null */
function measure(id: string): Shape | null {
  const el = strip(id)
  if (!el || el.classList.contains('is-out')) return null
  const frame = el.querySelector<HTMLElement>('.chrs__frame')!
  return slantedShape(frame, frame.querySelector<HTMLElement>('.chrs__art'))
}

/** 「新增角色」長條的形狀 */
function measureAdd(): Shape | null {
  return addEl.value ? slantedShape(addEl.value) : null
}

/** 強制瀏覽器先算好目前的樣式，接下來改變的屬性才會有轉場 */
function settle() {
  void rail.value?.offsetWidth
}

function dismiss() {
  if (!panel.value) return false
  const opener = panel.value === 'works' ? worksButton : moreButton
  panel.value = null
  opener.value?.focus()
  return true
}

defineExpose({ measure, measureAdd, reveal, settle, dismiss })

/* ---------- 收藏：排到前面時用位移補間，不要瞬間跳過去 ---------- */
async function toggleFav(character: Character) {
  const before = new Map<string, number>()
  for (const el of row.value?.querySelectorAll<HTMLElement>('.chrs') ?? []) before.set(el.dataset.chr ?? '', el.getBoundingClientRect().left)
  toggleFavorite(character)
  await nextTick()
  if (isReducedMotion()) return
  for (const el of row.value?.querySelectorAll<HTMLElement>('.chrs') ?? []) {
    const dx = (before.get(el.dataset.chr ?? '') ?? 0) - el.getBoundingClientRect().left
    if (Math.abs(dx) > 1) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], { duration: DURATION.move, easing: EASE.out })
  }
}

/** 記下一條收合立繪條的尺寸，選立繪範圍時的預覽照這個形狀畫 */
function recordGeometry() {
  const frame = rail.value?.querySelector<HTMLElement>('.chrs:not(:hover, :has(:focus-visible), .is-morph, .is-out) .chrs__frame')
  const art = frame?.querySelector<HTMLElement>('.chrs__art')
  if (!frame || !art || !frame.offsetHeight) return
  Object.assign(rosterGeometry, { frame: frame.offsetWidth, height: frame.offsetHeight, art: art.offsetWidth })
}
let geometryObserver: ResizeObserver | undefined
let widthObserver: ResizeObserver | undefined

onMounted(() => {
  geometryObserver = new ResizeObserver(() => recordGeometry())
  geometryObserver.observe(rail.value!)
  widthObserver = new ResizeObserver(fitWorks)
  widthObserver.observe(workLane.value!)
  widthObserver.observe(workTrack.value!)
  fitWorks()
  recordGeometry()
})

onBeforeUnmount(() => {
  geometryObserver?.disconnect()
  widthObserver?.disconnect()
})
</script>

<!-- 第二層：角色陣容。上方是找角色的工具，中間一排斜向立繪條，底部固定一條「新增角色」。 -->
<template>
  <div class="chrr" :class="{ 'is-away': away }">
    <div class="chrr__bar">
      <div class="chrr__workbar">
        <strong class="chrr__cap">{{ t.roster.games }}</strong>
        <div ref="workLane" class="chrr__lane">
          <div ref="workTrack" class="chrr__track">
            <button
              v-for="(option, index) in gameOptions"
              :key="option.value"
              :inert="index >= visibleWorks"
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.game.includes(option.value), 'is-zero': !option.count }"
              :aria-pressed="filters.game.includes(option.value)"
              @click="toggleIn(filters.game, option.value)"
            >
              <span>{{ option.value }}<em>{{ option.count }}</em></span>
            </button>
          </div>
        </div>
        <button ref="worksButton" type="button" class="tchip chrr__disclosure" :aria-expanded="panel === 'works'"
          aria-controls="chrr-works" @click="togglePanel('works')">
          <span>{{ filters.game.length ? t.roster.filters.selected(filters.game.length) : t.roster.filters.allWorks }}</span>
        </button>
        <button ref="moreButton" type="button" class="tchip chrr__disclosure" :aria-expanded="panel === 'more'"
          aria-controls="chrr-more" @click="togglePanel('more')">
          <span>{{ t.roster.filters.more }}<em v-if="advancedCount">{{ advancedCount }}</em></span>
        </button>
      </div>
      <section id="chrr-works" class="chrr__drawer" :aria-label="t.roster.filters.allWorks" :inert="panel !== 'works'">
        <div class="chrr__clip"><div class="chrr__panel">
          <label class="chrr__group"><b>{{ t.roster.filters.findWork }}</b>
            <input v-model="workQuery" type="search" :placeholder="t.file.fields.game" />
          </label>
          <div class="chrr__options">
            <button
              v-for="option in matchingWorks"
              :key="option.value"
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.game.includes(option.value), 'is-zero': !option.count }"
              :aria-pressed="filters.game.includes(option.value)"
              @click="toggleIn(filters.game, option.value)"
            >
              <span>{{ option.value }}<em>{{ option.count }}</em></span>
            </button>
            <span v-if="!matchingWorks.length">{{ t.roster.filters.noOptions }}</span>
          </div>
          <button type="button" class="chrr__clear" @click="filters.game = []; workQuery = ''">{{ t.roster.filters.clearWorks }}</button>
        </div></div>
      </section>
      <section id="chrr-more" class="chrr__drawer" :aria-label="t.roster.filters.more" :inert="panel !== 'more'">
        <div class="chrr__clip"><div class="chrr__panel">
          <div class="chrr__group"><b>{{ t.roster.filters.findCharacter }}</b>
            <label class="rsearch">
              <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5 14 14" />
              </svg>
              <input v-model="filters.q" type="search" :placeholder="t.roster.search" :aria-label="t.roster.search" spellcheck="false" />
              <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
                <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                </svg>
              </button>
            </label>
          </div>
          <div class="chrr__group">
            <label for="chrr-find-tag">{{ t.roster.tags }}</label>
            <div><input id="chrr-find-tag" v-model="tagQuery" type="search" :placeholder="t.roster.filters.findTag" />
              <div class="chrr__options chrr__tags">
                <button
                  v-for="option in matchingTags"
                  :key="option.value"
                  class="tchip chrr__tag"
                  type="button"
                  :class="{ 'is-on': filters.tag.includes(option.value), 'is-zero': !option.count }"
                  :aria-pressed="filters.tag.includes(option.value)"
                  @click="toggleIn(filters.tag, option.value)"
                >
                  <span><small>#</small>{{ option.value }}<em>{{ option.count }}</em></span>
                </button>
                <span v-if="!matchingTags.length">{{ t.roster.filters.noOptions }}</span>
              </div>
            </div>
          </div>
          <div class="chrr__group"><b>{{ t.roster.filters.favorites }}</b><div class="chrr__options">
            <button
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.fav, 'is-zero': !favCount }"
              :aria-pressed="filters.fav"
              @click="filters.fav = !filters.fav"
            >
              <span>☆ {{ t.roster.favOnly }}<em>{{ favCount }}</em></span>
            </button>
          </div></div>
          <div class="chrr__group"><b>{{ t.roster.filters.training }}</b><div class="chrr__options">
            <button v-for="key in trainingFilters" :key="key" type="button" class="tchip"
              :class="{ 'is-on': filters[key] }" :aria-pressed="filters[key]" @click="filters[key] = !filters[key]">
              <span>{{ t.roster.filters[key] }}</span>
            </button>
          </div></div>
          <div class="chrr__group"><b>{{ t.roster.filters.updated }}</b><div class="chrr__options">
            <button v-for="days in [0, 7, 30]" :key="days" type="button" class="tchip" :class="{ 'is-on': filters.days === days }"
              :aria-pressed="filters.days === days" @click="filters.days = days">
              <span>{{ days ? t.roster.filters.recent(days) : t.roster.filters.anyTime }}</span>
            </button>
          </div></div>
          <div class="chrr__actions">
            <button class="chrr__clear" type="button" @click="clearAdvanced">{{ t.roster.filters.clearAdvanced }}</button>
            <button class="tchip" type="button" @click="dismiss"><span>{{ t.roster.filters.collapse }} ↑</span></button>
          </div>
        </div></div>
      </section>
    </div>
    <p class="chrr__count" aria-live="polite">{{ t.roster.count(shownCount, entries.length) }}</p>

    <div ref="viewport" class="chrr__mid">
      <RailArrow v-if="overflow" direction="prev" :label="t.roster.previous" :disabled="!active"
        @pointerenter="enterEdge($event, -1)" @pointerleave="leaveEdge" @pointerdown="leaveEdge" @click="move(-1)" />
      <div
        ref="rail"
        class="chrr__rail"
        :style="railStyle"
        :class="{ 'is-moving': moving, 'has-overflow': overflow }"
        @wheel="onWheel"
        role="group"
        :aria-label="t.roster.label"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @click.capture="onClickCapture"
      >
        <div ref="row" class="chrr__row">
          <div v-for="peek in previews" :key="peek.side + peek.distance" class="chrr__peek" inert aria-hidden="true"
            :class="['is-' + peek.side, { 'is-work': peek.character.work, 'is-fav': peek.character.favorite }]"
            :style="{ '--distance': peek.distance }">
            <div class="chrs__frame">
              <span class="chrs__art"><i class="pfit" :style="portraitFit(peek.character)" /></span>
              <i class="chrs__shade" />
              <span class="chrs__label">{{ peek.character.name }}</span>
            </div>
          </div>
          <div
            v-for="entry in ordered"
            :key="entry.character.id"
            class="chrs"
            :class="{
              'is-out': !entry.shown,
              'is-fav': entry.character.favorite,
              'is-morph': morph === entry.character.id,
              'is-ghost': ghost && morph === entry.character.id,
              'is-work': entry.character.work,
            }"
            :data-chr="entry.character.id"
            :style="flightStyle(entry.slot)"
            :inert="!entry.shown || entry.slot >= slots"
          >
            <!-- 外框往右傾斜 10 度；裡面的圖反向擺正，只被斜切、不變形 -->
            <div class="chrs__frame">
              <span v-if="entry.shown && entry.slot <= slots + sideCount" class="chrs__art"><i class="pfit" :style="portraitFit(entry.character)" /></span>
              <i class="chrs__shade" />
              <span v-if="!entry.character.art" class="chrs__no-cover">{{ t.file.viewer.addPortrait }}</span>

              <button class="chrs__open" type="button" :aria-label="t.roster.open(entry.character.name)" @click="emit('open', entry.character)">
                <!-- 收合時：沿著斜邊直排的角色名 -->
                <span class="chrs__label">{{ entry.character.name }}</span>

                <span class="chrs__go" aria-hidden="true">
                  <svg viewBox="0 0 20 12" width="18" height="11" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 6h17M13 1l5 5-5 5" /></svg>
                </span>

                <!-- 展開時 -->
                <span class="chrs__info">
                  <small v-if="!entry.character.work" class="chrs__game">{{ entry.character.game }}</small>
                  <strong class="chrs__name">{{ entry.character.name }}</strong>
                  <span v-if="entry.character.work" class="chrs__work"><em>{{ entry.character.mixed ? t.roster.mixed : t.roster.work }}</em>{{ entry.character.mixed ? t.roster.mixedHint : t.roster.workHint }}</span>
                  <code v-else class="chrs__trigger">{{ entry.character.trigger }}</code>
                  <span v-if="entry.character.tags.length" class="chrs__tags">
                    <span v-for="tag in entry.character.tags" :key="tag">{{ tag }}</span>
                  </span>
                  <span class="chrs__nums">
                    <span><b>{{ entry.stats.works }}</b>{{ t.roster.stats.works }}</span>
                    <template v-if="!entry.character.work">
                    <span><b>{{ entry.stats.assets }}</b>{{ t.roster.stats.assets }}</span>
                    <span><b>{{ entry.stats.versions }}</b>{{ t.roster.stats.versions }}</span>
                    <span><b>{{ entry.stats.snapshots }}</b>{{ t.roster.stats.snapshots }}</span>
                    </template>
                  </span>
                </span>
              </button>

              <button
                class="chrs__fav"
                type="button"
                :class="{ 'is-on': entry.character.favorite }"
                :aria-pressed="entry.character.favorite"
                :aria-label="entry.character.favorite ? t.roster.removeFav : t.roster.addFav"
                :title="entry.character.favorite ? t.roster.removeFav : t.roster.addFav"
                @click="toggleFav(entry.character)"
              >
                <svg viewBox="0 0 14 14" width="14" height="14" :fill="entry.character.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                  <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <RailArrow v-if="overflow" direction="next" :label="t.roster.next" :disabled="!active"
        @pointerenter="enterEdge($event, 1)" @pointerleave="leaveEdge" @pointerdown="leaveEdge" @click="move(1)" />

      <!-- 一個角色都沒有：引導新增；有角色但都被篩掉：清除篩選 -->
      <EmptyState v-if="!roster.length" class="chrr__empty" :title="et.roster.title" :hint="et.roster.hint">
        <button class="btn btn--solid" type="button" @click="emit('create')"><span>{{ et.roster.action }}</span></button>
      </EmptyState>
      <EmptyState v-else-if="!shownCount" class="chrr__empty" :title="t.roster.empty">
        <button class="btn" type="button" @click="clearFilters"><span>{{ t.roster.clear }}</span></button>
      </EmptyState>
    </div>

    <!-- 新增角色：固定在底部的斜向長條，角色再多也不用捲到最後才看得到 -->
    <div class="chrr__foot">
      <button ref="addEl" class="chr-add" type="button" @click="emit('create')">
        <i class="chr-add__plus">
          <svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 2v12M2 8h12" /></svg>
        </i>
        <span class="chr-add__text">
          <b>{{ t.roster.add }}</b>
          <small>{{ t.roster.addHint }}</small>
        </span>
        <span class="chr-add__chev" aria-hidden="true"><i /><i /><i /></span>
      </button>
    </div>
  </div>
</template>

<style>
.chrr {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
}

/* ---------- 上方工具列 ---------- */
.chrr__bar {
  position: relative;
  z-index: 3;
  flex: none;
  display: flex;
  flex-direction: column;
  padding: 14px var(--gutter) 12px;
  border-bottom: 1px solid var(--line-strong);
  background: var(--card);
  transition:
    translate var(--dur-move) var(--ease-io),
    opacity 0.35s;
}

.chrr__workbar, .chrr__track, .chrr__options, .chrr__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chrr__lane { flex: 1; min-width: 0; overflow: clip; }
.chrr__track { width: max-content; padding: 3px 4px; }
.chrr__track [inert] { visibility: hidden; }
.chrr__track .tchip { font-weight: 600; }
.chrr__disclosure { flex: none; }
.chrr__disclosure span::after {
  content: ''; width: 6px; height: 6px; margin-left: 2px;
  border: solid currentColor; border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg); transition: transform var(--dur-base) var(--ease-out);
}
.chrr__disclosure[aria-expanded=true] { border-color: var(--accent); }
.chrr__disclosure[aria-expanded=true] span::after { transform: rotate(225deg); }
.chrr__drawer {
  display: grid; grid-template-rows: 1fr; opacity: 1;
  transition: grid-template-rows var(--dur-slide) var(--ease-out), opacity var(--dur-base);
}
.chrr__drawer[inert] { grid-template-rows: 0fr; opacity: 0; transition-duration: var(--dur-base), var(--dur-fast); }
.chrr__clip { min-height: 0; overflow: hidden; }
.chrr__panel {
  display: grid; justify-items: start; gap: 12px; max-height: 49dvh; overflow: auto;
  margin-top: 10px; padding: 12px 6px 4px; border-top: 1px solid var(--line-strong);
  overscroll-behavior: contain;
}
.chrr__group { width: 100%; display: grid; grid-template-columns: minmax(80px, 8em) minmax(0,1fr); gap: 10px; align-items: start; }
.chrr__group > :first-child { padding-top: 4px; font-size: 13px; font-weight: 600; }
.chrr__group input[type=search]:not(.rsearch input) {
  width: min(100%, 400px); min-width: 0; height: 32px; padding-inline: 10px;
  border: 1px solid var(--line-strong); background: var(--card-hover); color: var(--text); font: inherit;
}
.chrr__group .rsearch { width: min(100%, 400px); height: 32px; }
.chrr__options { flex-wrap: wrap; gap: 6px; max-width: 100%; padding: 3px 4px; }
.chrr__options .tchip { max-width: 100%; height: auto; min-height: 30px; }
.chrr__options .tchip span { white-space: normal; overflow-wrap: anywhere; text-align: start; }
.chrr__tags { max-height: 106px; overflow-y: auto; margin-top: 5px; }
.chrr__actions { width: 100%; justify-content: space-between; border-top: 1px solid var(--line-strong); padding-top: 8px; }
@media (max-width: 600px) {
  .chrr__bar { padding-inline: 10px; }
  .chrr__workbar { gap: 4px; }
  .chrr__disclosure { padding-inline: 6px; }
  .chrr__group { grid-template-columns: minmax(66px, 6em) minmax(0,1fr); }
}
.chrr__count {
  margin: 4px var(--gutter) 0 auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-2);
}

.chrr__clear {
  font-size: 12px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition:
    color 0.2s,
    border-color 0.2s;
}

.chrr__clear:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.chrr__cap {
  margin-right: 2px;
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

.chrr__tag small {
  margin-right: -3px;
  font-family: var(--font-display);
  font-size: 12px;
  opacity: 0.55;
}

/* 中間的立繪條完整顯示，左右的相鄰角色逐漸淡出到視窗邊緣。 */
.chrr__mid {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  padding: 20px 0 18px;
}

.chrr__rail {
  --pitch: calc(var(--chr-w) + var(--chr-gap));
  --rest: calc(var(--chr-slots) * var(--pitch) - var(--chr-gap));
  width: 100%;
  display: flex;
  justify-content: center;
  overflow: clip;
  user-select: none;
}

.chrr__rail.has-overflow {
  --fade: clamp(80px, 13vw, 360px);
  mask-image: linear-gradient(90deg, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent);
  touch-action: pan-y pinch-zoom;
  cursor: grab;
}

.chrr__rail.is-moving { cursor: grabbing; }
.chrr__mid .rail-nav {
  top: 20px;
  bottom: 18px;
  height: auto;
  width: clamp(44px, 5vw, 120px);
  translate: none;
}
.chrr__mid .rail-nav--prev { left: 0; }
.chrr__mid .rail-nav--next { right: 0; }
.chrr__mid .rail-nav:hover:not(:disabled) { translate: none; }
.chrr.is-away .rail-nav { opacity: 0; }

.chrr__row {
  position: relative;
  flex: none;
  display: flex;
  width: max(0px, var(--rest));
  transition: width var(--dur-move) var(--ease-out);
}
.chrr__row:has(.chrs:hover, .chrs :focus-visible, .chrs.is-morph) {
  width: calc(var(--rest) + var(--chr-wide) - var(--chr-w));
}
.chrr__peek {
  position: absolute;
  inset-block: 0;
  width: var(--chr-w);
  --offset: calc(100% + var(--distance) * var(--pitch) - var(--chr-w));
}
.chrr__peek.is-left { right: var(--offset); --chr-side: -1; }
.chrr__peek.is-right { left: var(--offset); --chr-side: 1; }

/* 立繪條不參與剩餘寬度分配，點擊範圍以內層斜框為準。 */
.chrs {
  position: relative;
  flex: none;
  width: var(--chr-w);
  margin-right: var(--chr-gap);
  pointer-events: none;
  transition:
    width var(--dur-move) var(--ease-out),
    margin var(--dur-move) var(--ease-out),
    opacity 0.35s,
    visibility 0s;
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover,
.chrs:has(:focus-visible),
.chrs.is-morph {
  z-index: 2;
  width: var(--chr-wide);
}

.chrr__row:has(.is-morph),
.chrs.is-morph {
  transition: none;
}

.chrs.is-out {
  width: 0;
  margin-right: 0;
  opacity: 0;
  visibility: hidden;
  transition-delay: 0s, 0s, 0s, var(--dur-move);
}

.chrs__frame {
  position: absolute;
  inset: 0;
  overflow: hidden;
  /* 讓裡面可以用 cqh 算出圖片要多寬才蓋得住斜邊 */
  container-type: size;
  color: #fff;
  background: var(--card);
  transform: skewX(-10deg);
  pointer-events: auto;
  transition:
    translate var(--dur-move) var(--ease-io) var(--chr-stagger, 0s),
    opacity 0.36s linear var(--chr-stagger, 0s),
    box-shadow 0.4s;
}

.chrr__rail.is-moving .chrs__frame {
  pointer-events: none;
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__frame,
.chrs:has(:focus-visible) .chrs__frame {
  box-shadow: var(--lift);
}

/* 外框線畫在最上層，才不會被圖蓋住 */
.chrs__frame::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 1px solid var(--line-strong);
  pointer-events: none;
  transition: border-color 0.25s;
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__frame::after,
.chrs:has(:focus-visible) .chrs__frame::after,
.chrs.is-morph .chrs__frame::after {
  border-color: var(--accent);
}

/* 收藏：底邊一條主色 */
:is(.chrs, .chrr__peek).is-fav .chrs__frame::after {
  border-bottom: 4px solid var(--accent);
}

/* 圖的寬度固定（蓋得住最寬的展開狀態加上斜邊），置中擺放：
   收合時只露出中間一段，展開就看到更多，圖本身不會被拉寬 */
.chrs__no-cover { position: absolute; inset: 44% 0 auto; text-align: center; color: var(--text-2); pointer-events: none; }

.chrs__art {
  position: absolute;
  top: 0;
  left: 50%;
  width: max(var(--chr-wide) * 1.25 + 18cqh, 70cqh);
  height: 100%;
  transform: translateX(-50%) skewX(10deg);
  /* 裡面的 .pfit 以這一層的寬高計算，把使用者選的位置擺在中央 */
  container-type: size;
}

.chrs__shade {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(to top, rgba(8, 8, 12, 0.88), rgba(8, 8, 12, 0.4) 36%, transparent 64%);
  transition: background-color 0.3s;
}

/* 鍵盤聚焦時以焦點為準，避免游標底下的另一條也展開。 */
.chrr__row:not(:has(:focus-visible)):has(.chrs:hover) .chrs:not(:hover) .chrs__shade {
  background-color: rgba(8, 8, 12, 0.42);
}

.chrs__open {
  position: absolute;
  inset: 0;
  display: block;
  text-align: left;
  color: inherit;
}

.chrs__open:focus-visible,
.chrs__fav:focus-visible {
  outline-offset: -5px;
}

/* 收合時的角色名：直排，跟著外框一起傾斜 */
.chrs__label {
  position: absolute;
  left: 50%;
  bottom: 20px;
  max-height: 72%;
  overflow: hidden;
  font-size: clamp(17px, 1.5vw, 22px);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.1em;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.7);
  writing-mode: vertical-rl;
  translate: -50% 0;
  transition:
    opacity 0.25s 0.12s,
    translate 0.4s var(--ease-out);
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__label,
.chrs:has(:focus-visible) .chrs__label,
.chrs.is-morph .chrs__label {
  opacity: 0;
  translate: -50% 14px;
  transition-delay: 0s;
}

.chrs__go {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 30px;
  border: 1px solid rgba(255, 255, 255, 0.6);
  opacity: 0;
  transition:
    opacity 0.25s,
    width 0.45s var(--ease-out),
    background-color 0.25s,
    border-color 0.25s,
    color 0.25s;
}

.chrs__go svg,
.chrs__fav svg {
  transform: skewX(10deg);
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__go,
.chrs:has(:focus-visible) .chrs__go,
.chrs.is-morph .chrs__go {
  opacity: 1;
}

.chrs__open:hover .chrs__go,
.chrs__open:focus-visible .chrs__go {
  width: 66px;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

/* 展開後的資料：整塊沿著斜邊排，每一行各自擺正 */
.chrs__info {
  position: absolute;
  left: 20px;
  bottom: 18px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  width: calc(var(--chr-wide) - 44px);
  opacity: 0;
  translate: -16px 0;
  transition:
    opacity 0.2s,
    translate 0.4s var(--ease-out);
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__info,
.chrs:has(:focus-visible) .chrs__info,
.chrs.is-morph .chrs__info {
  opacity: 1;
  translate: 0 0;
  transition:
    opacity 0.35s 0.14s,
    translate 0.55s var(--ease-out) 0.1s;
}

.chrs__info > * {
  transform: skewX(10deg);
  transform-origin: left center;
}

.chrs__game {
  font-size: 12.5px;
  letter-spacing: 0.1em;
  color: rgba(255, 255, 255, 0.78);
}

/* 名稱和其他標題一樣維持傾斜 */
.chrs__info > .chrs__name {
  margin-top: -5px;
  font-size: clamp(22px, 1.9vw, 29px);
  font-weight: 900;
  line-height: 1.22;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.6);
  transform: none;
}

/* 作品格：資訊列用「作品」標記取代 Trigger，收合時頂端多一條主色 */
.chrs__work {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.82);
}

.chrs__work em {
  padding: 0 7px;
  font-style: normal;
  font-weight: 700;
  line-height: 18px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

:is(.chrs, .chrr__peek).is-work .chrs__frame::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  z-index: 2;
  height: 4px;
  background: var(--accent);
  pointer-events: none;
}

.chrs__trigger {
  max-width: 100%;
  padding: 1px 9px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: rgba(8, 8, 12, 0.5);
}

.chrs__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chrs__tags span {
  padding: 0 8px;
  font-size: 12px;
  line-height: 20px;
  background: rgba(255, 255, 255, 0.17);
}

.chrs__nums {
  display: flex;
  gap: 18px;
  margin-top: 5px;
  padding-top: 9px;
  border-top: 1px solid rgba(255, 255, 255, 0.3);
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.78);
}

.chrs__nums span {
  display: flex;
  flex-direction: column;
  white-space: nowrap;
}

.chrs__nums b {
  font-family: var(--font-display);
  font-size: 25px;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  color: #fff;
}

/* 收藏標記：收藏的角色一直顯示，其餘展開後才出現 */
.chrs__fav {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  place-items: center;
  width: 42px;
  height: 36px;
  color: #fff;
  background: rgba(8, 8, 12, 0.55);
  opacity: 0;
  transition:
    opacity 0.25s,
    background-color 0.2s,
    color 0.2s;
}

:where(.chrr__row:not(:has(:focus-visible))) .chrs:hover .chrs__fav,
.chrs:has(:focus-visible) .chrs__fav,
.chrs.is-morph .chrs__fav,
.chrs__fav.is-on {
  opacity: 1;
}

.chrs__fav.is-on,
.chrs__fav:hover {
  background: var(--accent);
  color: var(--on-accent);
}

/* 空狀態（EmptyState）蓋在陣容中央 */
.chrr__empty {
  position: absolute;
  inset: 0;
  justify-content: center;
  animation: chrr-empty 0.4s 0.2s backwards;
}

@keyframes chrr-empty {
  from {
    opacity: 0;
  }
}

/* ---------- 新增角色的斜向長條 ---------- */
.chrr__foot {
  flex: none;
  padding: 0 calc(var(--gutter) + 8px) 20px;
  transition:
    translate var(--dur-move) var(--ease-io),
    opacity 0.35s;
}

.chr-add {
  position: relative;
  display: flex;
  align-items: stretch;
  width: 100%;
  height: 60px;
  overflow: hidden;
  border: 1px dashed var(--line-strong);
  color: var(--text);
  /* 斜紋底：一看就知道是可以放東西進來的空位 */
  background:
    repeating-linear-gradient(-55deg, transparent 0 13px, color-mix(in srgb, var(--text) 4.5%, transparent) 13px 26px),
    var(--card);
  transform: skewX(-10deg);
  transition:
    border-color 0.25s,
    color 0.25s 0.06s,
    box-shadow 0.4s,
    translate 0.4s var(--ease-out);
}

/* 主色從左邊掃過整條 */
.chr-add::before {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--accent);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.55s var(--ease-out);
}

.chr-add:hover,
.chr-add:focus-visible {
  border-color: var(--accent);
  border-style: solid;
  color: var(--on-accent);
  box-shadow: var(--lift);
  translate: 0 -3px;
}

.chr-add:hover::before,
.chr-add:focus-visible::before {
  transform: scaleX(1);
}

.chr-add:active {
  translate: 0 0;
}

.chr-add > * {
  position: relative;
}

.chr-add__plus {
  flex: none;
  display: grid;
  place-items: center;
  width: 76px;
  color: var(--on-accent);
  background: var(--accent);
  transition:
    background-color 0.3s,
    color 0.3s;
}

.chr-add__plus svg {
  transform: skewX(10deg);
  transition: rotate 0.55s var(--ease-out);
}

.chr-add:hover .chr-add__plus,
.chr-add:focus-visible .chr-add__plus {
  color: var(--accent);
  background: var(--on-accent);
}

.chr-add:hover .chr-add__plus svg,
.chr-add:focus-visible .chr-add__plus svg {
  rotate: 90deg;
}

.chr-add__text {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  align-self: center;
  gap: 16px;
  padding: 0 22px;
  white-space: nowrap;
  transform: skewX(10deg);
  transition: translate var(--dur-move) var(--ease-out);
}

.chr-add:hover .chr-add__text,
.chr-add:focus-visible .chr-add__text {
  translate: 10px 0;
}

.chr-add__text b {
  font-size: 19px;
  font-weight: 900;
  letter-spacing: 0.1em;
}

.chr-add__text small {
  overflow: hidden;
  font-size: 12.5px;
  text-overflow: ellipsis;
  opacity: 0.6;
}

/* 右側三道斜槓：滑過時依序亮起，往右帶 */
.chr-add__chev {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 26px;
}

.chr-add__chev i {
  width: 9px;
  height: 24px;
  background: currentColor;
  opacity: 0.16;
}

.chr-add:hover .chr-add__chev i,
.chr-add:focus-visible .chr-add__chev i {
  animation: chr-add-chev 0.9s linear infinite;
}

.chr-add__chev i:nth-child(2) {
  animation-delay: 0.15s !important;
}

.chr-add__chev i:nth-child(3) {
  animation-delay: 0.3s !important;
}

@keyframes chr-add-chev {
  0%,
  100% {
    opacity: 0.2;
  }
  30% {
    opacity: 1;
  }
}

/* ---------- 進出角色檔案 ---------- */
.chrr.is-away .chrr__bar, .chrr.is-away .chrr__count {
  translate: 0 -105%;
  opacity: 0;
}

.chrr.is-away .chrr__foot {
  translate: 0 130%;
  opacity: 0;
}

/* 主角以外的立繪條往兩邊滑出 */
.chrr.is-away :is(.chrs:not(.is-morph), .chrr__peek) .chrs__frame {
  translate: calc(var(--chr-side, 1) * 72vw) 0;
  opacity: 0;
}

.chrs.is-ghost .chrs__frame {
  visibility: hidden;
}

@media (max-width: 900px) {
  .chrr__mid .rail-nav { top: 14px; bottom: 12px; }
  .chrr__mid {
    padding-top: 14px;
    padding-bottom: 12px;
  }

  .chrr__foot {
    padding: 0 calc(var(--gutter) + 4px) 14px;
  }

  .chr-add {
    height: 52px;
  }

  .chr-add__plus {
    width: 56px;
  }

  .chr-add__text small,
  .chr-add__chev {
    display: none;
  }
}
</style>
