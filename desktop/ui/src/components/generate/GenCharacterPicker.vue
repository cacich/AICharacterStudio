<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { motionMs } from '../../composables/motion'
import { useCharactersStore, type Character } from '../../data/charactersStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { tileArt } from '../refs/art'
import { closeCharacters, genUi } from './genUi'

const t = text
const m = messages
const { state } = useCharactersStore()
const props = defineProps<{ embedded?: boolean; selectedId?: string }>()
const emit = defineEmits<{ select: [id: string] }>()
const selectedId = computed(() => props.embedded ? props.selectedId : genUi.characterId)

/* ---------- 篩選：作品、標籤、搜尋；每個選項的數量是套用其他條件之後的 ---------- */
const FACETS = ['game', 'tag'] as const
type Facet = (typeof FACETS)[number]

const filters = reactive({ q: '', game: [] as string[], tag: [] as string[] })
const pick: Record<Facet, (c: Character) => string[]> = { game: (c) => (c.game ? [c.game] : []), tag: (c) => c.tags }
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

function passes(c: Character, skip?: Facet) {
  // 作品格不是角色，不能選來生成
  if (c.work) return false
  if (tokens.value.length) {
    const hay = [c.name, c.game, c.trigger, ...c.tags].join('\n').toLowerCase()
    if (!tokens.value.every((token) => hay.includes(token))) return false
  }
  return FACETS.every((key) => key === skip || !filters[key].length || pick[key](c).some((v) => filters[key].includes(v)))
}

function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const c of state.characters) {
    if (!passes(c, key)) continue
    for (const v of pick[key](c)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  const all = [...new Set(pickable.value.flatMap((c) => pick[key](c)))]
  return all.map((value) => ({ value, count: tally.get(value) ?? 0 }))
}

const games = computed(() => facet('game'))
const pickable = computed(() => state.characters.filter((c) => !c.work))
const tags = computed(() => facet('tag'))
const list = computed(() => state.characters.filter((c) => passes(c)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt))

function toggle(listOf: string[], value: string) {
  const i = listOf.indexOf(value)
  if (i < 0) listOf.push(value)
  else listOf.splice(i, 1)
}

function choose(id: string) {
  if (props.embedded) emit('select', id)
  else closeCharacters({ id })
}

const search = ref<HTMLInputElement>()
watch(
  () => genUi.characters,
  async (open) => {
    if (!open) return
    Object.assign(filters, { q: '', game: [], tag: [] })
    await nextTick()
    search.value?.focus()
  },
)

const duration = computed(() => motionMs('slide'))
</script>

<!-- 角色選擇器：可依作品、標籤找 -->
<template>
  <Transition name="gen-pop" :duration="duration">
    <div v-if="embedded || genUi.characters" class="gchar" :class="embedded ? 'gchar--embedded' : 'gen-modal'" :role="embedded ? 'group' : 'dialog'" :aria-modal="embedded ? undefined : true" :aria-label="t.characters.title" @click.self="!embedded && closeCharacters()">
      <section class="gchar__box" :class="{ 'gen-modal__box': !embedded }">
        <header class="gchar__head">
          <h2>{{ t.characters.title }}</h2>
          <label class="rsearch">
            <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14" />
            </svg>
            <input ref="search" v-model="filters.q" type="search" :placeholder="t.characters.search" :aria-label="t.characters.search" spellcheck="false" @keydown.enter.prevent />
            <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </label>
          <p class="gchar__count">{{ t.characters.count(list.length, pickable.length) }}</p>
          <button v-if="!embedded" class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="closeCharacters()">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
        </header>

        <div class="gchar__facets">
          <button
            v-for="game in games"
            :key="game.value"
            class="tchip"
            type="button"
            :class="{ 'is-on': filters.game.includes(game.value), 'is-zero': !game.count }"
            :aria-pressed="filters.game.includes(game.value)"
            @click="toggle(filters.game, game.value)"
          >
            <span>{{ game.value }}<em>{{ game.count }}</em></span>
          </button>
          <i class="gchar__sep" />
          <button
            v-for="tag in tags"
            :key="tag.value"
            class="tchip"
            type="button"
            :class="{ 'is-on': filters.tag.includes(tag.value), 'is-zero': !tag.count }"
            :aria-pressed="filters.tag.includes(tag.value)"
            @click="toggle(filters.tag, tag.value)"
          >
            <span>{{ tag.value }}<em>{{ tag.count }}</em></span>
          </button>
        </div>

        <div class="gchar__grid">
          <button v-for="c in list" :key="c.id" class="gchar__card" type="button" :class="{ 'is-on': c.id === selectedId }" :aria-pressed="c.id === selectedId" @click="choose(c.id)">
            <span class="gchar__art">
              <!-- 立繪示意圖；串接後換成 <img> -->
              <i :style="{ background: tileArt(c.hue, c.art, 'cover') }" />
              <b v-if="c.id === selectedId">{{ t.characters.selected }}</b>
            </span>
            <span class="gchar__text">
              <strong>{{ c.name }}</strong>
              <small>{{ c.game }}</small>
              <code>{{ c.trigger }}</code>
              <span class="gchar__tags"><span v-for="tag in c.tags" :key="tag" class="chip">{{ tag }}</span></span>
            </span>
          </button>
          <p v-if="!list.length" class="gchar__empty">{{ t.characters.empty }}</p>
        </div>

        <footer v-if="!embedded" class="gchar__foot">
          <button class="btn" type="button" :disabled="!genUi.characterId" @click="closeCharacters({ id: null })"><span>{{ t.characters.unset }}</span></button>
        </footer>
      </section>
    </div>
  </Transition>
</template>

<style>
.gchar__box {
  display: flex;
  flex-direction: column;
  width: min(1040px, 100%);
  height: min(720px, 100%);
}

.gchar__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px 0 26px;
}

.gchar__head h2 {
  flex: none;
  font-size: 20px;
  font-weight: 900;
  transform: skewX(-10deg);
}

.gchar__head .rsearch {
  flex: 0 1 340px;
  margin-left: auto;
}

.gchar__count {
  flex: none;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gchar__facets {
  max-height: 16vh;
  overflow: auto;
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 12px 20px 12px 29px;
  border-bottom: 1px solid var(--line-strong);
}
.gchar--embedded { min-height: 0; min-width: 0; border: 1px solid var(--line) }
.gchar--embedded .gchar__box { width: 100%; height: 100% }
.gchar--embedded .gchar__head { flex-wrap: wrap }
.gchar--embedded .gchar__grid { grid-template-columns: repeat(auto-fill, minmax(min(245px, 100%), 1fr)) }

.gchar__sep {
  width: 1px;
  height: 18px;
  margin: 0 5px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.gchar__grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  align-content: start;
  gap: 10px;
  min-height: 0;
  padding: 16px 14px 20px 26px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.gchar__card {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  min-height: 124px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  background: var(--card-hover);
  text-align: left;
  transition:
    border-color 0.2s,
    translate 0.3s var(--ease-out),
    box-shadow 0.3s;
}

.gchar__card:hover,
.gchar__card:focus-visible {
  border-color: var(--accent);
  translate: 0 -2px;
  box-shadow: var(--lift);
}

.gchar__card.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card-hover));
}

/* 立繪：右緣斜切 */
.gchar__art {
  position: relative;
  overflow: hidden;
  clip-path: polygon(0 0, 100% 0, 80% 100%, 0 100%);
}

.gchar__art i {
  position: absolute;
  inset: 0;
  transition: scale 0.5s var(--ease-out);
}

.gchar__card:hover .gchar__art i {
  scale: 1.06;
}

.gchar__art b {
  position: absolute;
  left: 0;
  bottom: 8px;
  padding: 0 9px 0 7px;
  font-size: 11px;
  line-height: 19px;
  color: var(--on-accent);
  background: var(--accent);
}

.gchar__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 10px 12px 10px 4px;
}

.gchar__text strong {
  overflow: hidden;
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gchar__text small {
  font-size: 12px;
  color: var(--text-2);
}

.gchar__text code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.gchar__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: auto;
  padding-top: 6px;
}

.gchar__tags .chip {
  padding: 0 6px;
  font-size: 11px;
}

.gchar__empty {
  grid-column: 1 / -1;
  padding: 70px 20px;
  font-size: 13px;
  text-align: center;
  color: var(--text-2);
}

.gchar__foot {
  flex: none;
  display: flex;
  justify-content: flex-end;
  padding: 12px 24px 14px;
  border-top: 1px solid var(--line-strong);
}

@media (max-width: 900px) {
  .gchar__head {
    flex-wrap: wrap;
  }
}
</style>
