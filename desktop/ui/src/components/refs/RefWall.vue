<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, reactive, type ObjectDirective } from 'vue'
import type { RefArt, RefWorkflow } from '../../data/refsStore'
import { messages } from '../../i18n'
import { artwork } from './art'
import { text as emptyText } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

export interface WallGroup {
  key: string
  title: string
  /** 標題旁的補充（技法、路徑…） */
  note?: string
  /** 標題可以點（進入該資料夾、套用該工作流） */
  link?: boolean
  arts: RefArt[]
}

const props = defineProps<{
  groups: WallGroup[]
  /** 是否顯示分組標題 */
  grouped: boolean
  /** 每列的目標高度 */
  rowHeight: number
  selected: string | null
  workflows: RefWorkflow[]
  /** 篩選前的作品總數：0 表示還沒有任何作品（不是被篩掉） */
  total: number
  /** 能不能從畫面直接新增作品（實際資料才有） */
  canAdd?: boolean
}>()

const emit = defineEmits<{
  select: [art: RefArt]
  fav: [art: RefArt]
  copy: [art: RefArt]
  group: [key: string]
  /** 空狀態：清除搜尋、篩選與資料夾 */
  clear: []
  /** 空狀態：開啟新增參考 */
  add: []
  /** 空狀態：打開來源資料夾選單 */
  source: []
}>()

const m = messages
const et = emptyText
import { wallRows } from './wallRows'

/* ---------- 等高排列：每列塞到滿寬，再把整列等比縮到剛好 ---------- */
const host = ref<HTMLElement>()
const inner = ref<HTMLElement>()
const width = ref(0)
const GAP = 6
/** 畫面上下各多畫這麼多，捲動時不會先看到空白 */
const MARGIN = 600

/**
 * 每張縮圖直接算出座標，以作品 ID 為鍵放在同一層。
 * 詳情欄開關讓牆變寬變窄、重新分列時，縮圖只換位置，不會被拆掉重建（重建時圖片要重畫，整面牆會閃）。
 */
const sections = computed(() =>
  props.groups.map((group) => {
    let y = 0
    const rows = wallRows(group.arts, width.value, props.rowHeight).map((row) => {
      let x = 0
      const cells = row.cells.map(({ art, w }) => {
        const cell = { art, x, w }
        x += w + GAP
        return cell
      })
      const placed = { y, h: row.h, cells }
      y += row.h + GAP
      return placed
    })
    return { group, rows, height: Math.max(0, y - GAP) }
  }),
)

/* ---------- 只畫畫面附近的縮圖 ---------- */
const view = reactive({ top: 0, bottom: 0 })
/** 各組縮圖區在捲動範圍裡的起點 */
const bodyTops = ref<number[]>([])
const bodies: HTMLElement[] = []

function measure() {
  const el = host.value
  if (!el) return
  view.top = el.scrollTop
  view.bottom = el.scrollTop + el.clientHeight
  const tops = bodies.slice(0, sections.value.length).map((body) => body?.offsetTop ?? 0)
  if (tops.length !== bodyTops.value.length || tops.some((top, i) => top !== bodyTops.value[i])) bodyTops.value = tops
}

let frame = 0
function onScroll() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    measure()
  })
}

const shown = computed(() =>
  sections.value.map(({ rows }, i) => {
    const top = bodyTops.value[i] ?? 0
    return rows
      .filter((row) => top + row.y + row.h > view.top - MARGIN && top + row.y < view.bottom + MARGIN)
      .flatMap((row) => row.cells.map((cell) => ({ ...cell, y: row.y, h: row.h })))
  }),
)

// 分組、篩選或寬度改變後，各組的起點跟著移動
watch(sections, () => nextTick(measure), { flush: 'post' })

/** 圖片載入完成才淡入；已在快取裡的（捲回來重新掛上）直接顯示，不再閃一下底色 */
const vLoaded: ObjectDirective<HTMLImageElement> = {
  mounted(el) {
    const done = () => el.classList.add('is-loaded')
    if (el.complete && el.naturalWidth) done()
    else el.addEventListener('load', done, { once: true })
  },
}

const workflowMap = computed(() => new Map(props.workflows.map((w) => [w.id, w])))

function tagsOf(art: RefArt) {
  const wf = art.meta && workflowMap.value.get(art.meta.workflow)
  return wf ? wf.techniques.map((t) => m.value.refs.techniques[t]) : []
}

/* ---------- 讓選中的圖保持在畫面內 ---------- */
let timer = 0

function reveal() {
  const el = host.value
  if (!props.selected || !el) return
  measure()
  sections.value.forEach(({ rows }, i) => {
    const row = rows.find((r) => r.cells.some((c) => c.art.id === props.selected))
    if (!row) return
    // 依座標捲到那一列（還沒畫出來的縮圖也找得到），只捲最少的距離
    const top = (bodyTops.value[i] ?? 0) + row.y
    const bottom = top + row.h
    const pad = 12
    let to = el.scrollTop
    if (top - pad < el.scrollTop) to = top - pad
    else if (bottom + pad > el.scrollTop + el.clientHeight) to = bottom + pad - el.clientHeight
    if (to !== el.scrollTop) el.scrollTo({ top: Math.max(0, to), behavior: 'smooth' })
  })
}

watch(
  () => props.selected,
  async (id, before) => {
    if (!id) return
    await nextTick()
    reveal()
    // 面板剛打開時圖片牆會變窄、重新排列，等寬度穩定後再對一次位置
    if (!before) {
      window.clearTimeout(timer)
      timer = window.setTimeout(reveal, 460)
    }
  },
)

let ro: ResizeObserver | undefined

onMounted(() => {
  ro = new ResizeObserver(() => {
    width.value = inner.value?.clientWidth ?? 0
    measure()
  })
  ro.observe(inner.value!)
  ro.observe(host.value!)
  measure()
})

onBeforeUnmount(() => {
  ro?.disconnect()
  cancelAnimationFrame(frame)
  window.clearTimeout(timer)
})
</script>

<template>
  <div ref="host" class="rwall" @scroll.passive="onScroll">
    <div ref="inner" class="rwall__inner">
      <section v-for="({ group, height }, i) in sections" :key="group.key" class="rwall__group">
        <header v-if="grouped" class="rwall__head">
          <component :is="group.link ? 'button' : 'h3'" :type="group.link ? 'button' : undefined" class="rwall__title" @click="group.link && emit('group', group.key)">
            {{ group.title }}
          </component>
          <span v-if="group.note" class="rwall__note">{{ group.note }}</span>
          <em>{{ m.refs.images(group.arts.length) }}</em>
        </header>

        <div :ref="(el) => (bodies[i] = el as HTMLElement)" class="rwall__body" :style="{ height: `${height}px` }">
          <div
            v-for="{ art, x, y, w, h } in shown[i]"
            :key="art.id"
            class="rtile"
            :class="{ 'is-selected': art.id === selected, 'is-fav': art.favorite, 'is-bare': !art.meta }"
            :style="{ width: `${w}px`, height: `${h}px`, transform: `translate(${x}px, ${y}px)`, '--ph': art.color }"
            :data-art="art.id"
          >
            <button class="rtile__open" type="button" :aria-label="art.file" :aria-pressed="art.id === selected" @click="emit('select', art)">
              <!-- 實際縮圖：載入前顯示平均色，載入後淡入 -->
              <img v-if="art.thumb" v-loaded class="rtile__img" :src="art.thumb" alt="" decoding="async" draggable="false" />
              <i v-else class="rtile__img" :style="{ background: artwork(art.hue, art.seed) }" />
            </button>

            <!-- 滑鼠移上來才出現：做法與模型 -->
            <div v-if="art.meta" class="rtile__info">
              <p class="rtile__tags">
                <span v-for="tag in tagsOf(art)" :key="tag">{{ tag }}</span>
              </p>
              <p class="rtile__model">{{ art.meta.model }}</p>
            </div>
            <div v-else class="rtile__info">
              <p class="rtile__model">{{ art.file }}</p>
            </div>

            <span v-if="!art.meta" class="rtile__bare" :title="m.refs.noMeta">
              <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4">
                <path d="M3 1.5h5l3 3v8H3zM1.5 12.5l11-11" />
              </svg>
            </span>

            <div class="rtile__quick">
              <button
                v-if="art.meta"
                type="button"
                :aria-label="m.refs.copyPrompt"
                :title="m.refs.copyPrompt"
                @click="emit('copy', art)"
              >
                <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4">
                  <rect x="4.5" y="4.5" width="8" height="8" />
                  <path d="M9.5 4.5v-3h-8v8h3" />
                </svg>
              </button>
              <button
                class="rtile__star"
                type="button"
                :aria-pressed="art.favorite"
                :aria-label="art.favorite ? m.refs.removeFav : m.refs.addFav"
                :title="art.favorite ? m.refs.removeFav : m.refs.addFav"
                @click="emit('fav', art)"
              >
                <svg viewBox="0 0 14 14" width="13" height="13" :fill="art.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                  <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 一張作品都沒有：說明怎麼加入；有作品但都被篩掉：清除搜尋、篩選與資料夾 -->
      <EmptyState v-if="!total" :title="et.refs.title" :hint="canAdd ? et.refs.hint : et.refs.folderHint">
        <button v-if="canAdd" class="btn btn--solid" type="button" aria-haspopup="dialog" @click="emit('add')"><span>{{ m.refs.addArtwork }}</span></button>
        <button class="btn" :class="{ 'btn--solid': !canAdd }" type="button" aria-haspopup="menu" @click="emit('source')"><span>{{ m.refs.source }}</span></button>
      </EmptyState>
      <EmptyState v-else-if="!groups.length" :title="m.refs.empty" :hint="m.refs.emptyHint">
        <button class="btn" type="button" @click="emit('clear')"><span>{{ et.clearFilters }}</span></button>
      </EmptyState>
    </div>
  </div>
</template>

<style>
.rwall {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 捲軸出現與否不影響寬度，排列才不會來回跳動 */
  scrollbar-gutter: stable;
  padding: 14px 12px 40px var(--gutter);
}

.rwall__group + .rwall__group {
  margin-top: 22px;
}

.rwall__head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 9px;
  padding-left: 4px;
}

.rwall__title {
  font-size: 17px;
  font-weight: 900;
  line-height: 1.3;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

button.rwall__title {
  border-bottom: 2px solid transparent;
  transition:
    color 0.2s,
    border-color 0.2s;
}

button.rwall__title:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.rwall__note {
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.rwall__head em {
  margin-left: auto;
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--text-3);
}

/* 縮圖依算好的座標擺放；本身不建立定位，offsetTop 才會以捲動範圍為準 */
.rwall__body {
  display: grid;
}

.rwall__body > .rtile {
  grid-area: 1 / 1;
}

/* ---------- 縮圖 ---------- */
.rtile {
  position: relative;
  align-self: start;
  justify-self: start;
  min-width: 0;
  overflow: hidden;
  /* 縮圖載入前的底色：有平均色用平均色，沒有就用和文字同色調的淡灰，不會是一整塊白 */
  background: var(--ph, color-mix(in srgb, var(--text) 12%, var(--card)));
  outline: 0 solid var(--accent);
  transition: outline-width 0.12s;
}

.rtile__open {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: zoom-in;
}

.rtile__open:focus-visible {
  outline-offset: -3px;
}

.rtile__img {
  position: absolute;
  inset: 0;
  transition: scale 0.5s var(--ease-out);
}

img.rtile__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 0;
  transition:
    scale 0.5s var(--ease-out),
    opacity var(--dur-base);
}

img.rtile__img.is-loaded {
  opacity: 1;
}

.rtile:hover .rtile__img {
  scale: 1.05;
}

.rtile.is-selected {
  z-index: 1;
  outline-width: 3px;
}

.rtile__info {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 26px 9px 7px;
  color: #fff;
  background: linear-gradient(transparent, rgba(8, 8, 12, 0.82));
  opacity: 0;
  translate: 0 6px;
  pointer-events: none;
  transition:
    opacity 0.2s,
    translate 0.25s var(--ease-out);
}

.rtile:hover .rtile__info,
.rtile:focus-within .rtile__info {
  opacity: 1;
  translate: 0 0;
}

.rtile__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  max-height: 19px;
  overflow: hidden;
}

.rtile__tags span {
  padding: 0 6px;
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(4px);
}

.rtile__model {
  margin-top: 3px;
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.86;
}

/* 沒有生成資料的記號 */
.rtile__bare {
  position: absolute;
  top: 6px;
  left: 6px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  color: #fff;
  background: rgba(8, 8, 12, 0.55);
  pointer-events: none;
}

.rtile__quick {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 4px;
}

.rtile__quick button {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  color: #fff;
  background: rgba(8, 8, 12, 0.55);
  opacity: 0;
  transition:
    opacity 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.rtile:hover .rtile__quick button,
.rtile__quick button:focus-visible,
.rtile.is-fav .rtile__star {
  opacity: 1;
}

.rtile__quick button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.rtile.is-fav .rtile__star {
  color: #ffd257;
}

.rtile.is-fav .rtile__star:hover {
  color: var(--on-accent);
}
</style>
