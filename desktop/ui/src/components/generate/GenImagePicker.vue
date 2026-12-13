<script setup lang="ts">
import ReferenceGallery, { type GallerySelection } from '../../shared/components/ReferenceGallery.vue'
import {live} from '../../data/workstation'
import {desk,fileBytes,row,imageUrl,externalUrl,thumb as registerImage} from '../../data/production'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useGridWindow } from '../../shared/useGridWindow'
import { useAssetsStore } from '../../data/assetsStore'
import { gallerySlot, SLOT_STRENGTH, splitTags, useGenerateStore, type PickSource, type SlotImage } from '../../data/generateStore'
import { useRefsStore } from '../../data/refsStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { text as galleryText } from '../../i18n/sections/gallery'
import { artwork, tileArt } from '../refs/art'
import { flipEnter, flipLeave } from './flip'
import { closePicker, genUi, pickerOriginRect, type PickTarget } from './genUi'

const t = text
const m = messages
const refs = useRefsStore()
const assets = useAssetsStore()
const gen = useGenerateStore()

interface Item {
  id: string
  hue: number
  seed: number
  width: number
  height: number
  label: string
  /** 來源說明：資料夾、角色、輪次 */
  sub: string
  prompt: string
  /** 這次工作階段剛產出的 */
  fresh?: boolean
}

const TABS: PickSource[] = ['refs', 'assets', 'outputs', 'upload']
/** 各插槽最常用的來源：打開時先停在那一頁 */
const FIRST_TAB: Record<PickTarget, PickSource> = { style: 'refs', pose: 'refs', character: 'assets', outfit: 'assets', source: 'outputs', attach: 'outputs' }

const ui = reactive({ tab: 'refs' as PickSource, q: '', selected: null as string | null, dragging: false })
/** 面板關閉的動畫期間 genUi.picker 已經是 null，標題要留著 */
const target = ref<PickTarget>('style')
const gallery = ref(false)
const galleryKind = computed(() => target.value === 'pose' || target.value === 'outfit' ? target.value : null)
function galleryPick(item: GallerySelection) {
  if (galleryKind.value) closePicker(gallerySlot(galleryKind.value, item))
}
const uploads = ref<Item[]>([])
const search = ref<HTMLInputElement>()

watch(
  () => genUi.picker,
  async (value) => {
    if (!value) return
    target.value = value
    gallery.value = live && !!galleryKind.value
    Object.assign(ui, { tab: FIRST_TAB[value], q: '', selected: null, dragging: false })
    await nextTick()
    search.value?.focus()
  },
)

const sources = computed<Record<PickSource, Item[]>>(() => ({
  refs: refs.state.arts.map((art) => ({
    id: art.id,
    hue: art.hue,
    seed: art.seed,
    width: art.width,
    height: art.height,
    label: art.file,
    sub: art.folder.join(' / '),
    prompt: art.meta?.positive ?? '',
  })),
  assets: assets.state.assets.map((asset) => ({
    id: asset.id,
    hue: asset.hue,
    seed: asset.art,
    width: asset.width,
    height: asset.height,
    label: asset.file,
    sub: `${asset.character}・${m.value.assets.sources[asset.source]}`,
    prompt: asset.caption,
  })),
  outputs: [
    // 這次剛產出的排最前面：最常見的用法就是拿剛才那張當參考
    ...[...gen.allImages.value]
      .reverse()
      .filter((x) => x.image.done && (!live || (row(x.image.id)?.kind === 'image' && row(x.image.id)?.data.cull !== 'trash')))
      .map((x) => ({
        id: x.image.id,
        hue: x.image.hue,
        seed: x.image.art,
        width: x.round.width,
        height: x.round.height,
        label: `${t.value.round.title(x.round.no)} #${x.index + 1}`,
        sub: x.round.model,
        prompt: gen.versionOf(x.round.version)?.positive.join(', ') ?? '',
        fresh: true,
      })),
    ...assets.state.batches.flatMap((batch) =>
      batch.images
        .filter((image) => image.state !== 'trash' && !gen.allImages.value.some(x=>x.image.done && x.image.id===image.id))
        .map((image) => ({ id: image.id, hue: image.hue, seed: image.art, width: image.width, height: image.height, label: image.file, sub: `${batch.character}・${batch.workflow}`, prompt: batch.prompt })),
    ),
  ],
  upload: uploads.value,
}))

const tokens = computed(() => ui.q.toLowerCase().split(/\s+/).filter(Boolean))
const matches = (item: Item) => {
  if (!tokens.value.length) return true
  const hay = `${item.label}\n${item.sub}\n${item.prompt}`.toLowerCase()
  return tokens.value.every((token) => hay.includes(token))
}

/** 每個分頁符合搜尋的數量 */
const counts = computed(() => Object.fromEntries(TABS.map((tab) => [tab, sources.value[tab].filter(matches).length])) as Record<PickSource, number>)
const items = computed(() => sources.value[ui.tab].filter(matches))
const { scroller, grid, visible, space, reset } = useGridWindow(items)
watch(() => [ui.q, ui.tab], reset)
const selected = computed(() => sources.value[ui.tab].find((item) => item.id === ui.selected) ?? null)

/** 示意的上傳：不讀檔案，直接放一張色塊進來 */
async function fakeUpload(event?:Event) {
  if(live){
   const select=document.createElement('input');select.type='file';select.accept='image/*'
   const upload=async(file?:File)=>{if(!file)return;const id=await desk('upload',{bytes:await fileBytes(file),name:file.name})
   const im=new Image();im.src=imageUrl(id);await im.decode();uploads.value.unshift({id,label:file.name,hue:0,seed:registerImage(imageUrl(id)),width:im.width,height:im.height,sub:t.value.picker.uploaded,prompt:''});ui.selected=id;ui.dragging=false}
   if(event instanceof DragEvent){await upload(event.dataTransfer?.files[0])}else{select.onchange=()=>void upload(select.files?.[0]);select.click()}return
  }
  const stamp = Date.now()
  const item: Item = {
    id: `upload-${stamp}`,
    hue: Math.floor(Math.random() * 360),
    seed: Math.floor(Math.random() * 1000),
    width: 1024,
    height: 1536,
    label: `upload_${String(stamp).slice(-6)}.png`,
    sub: t.value.picker.uploaded,
    prompt: '',
  }
  uploads.value.unshift(item)
  ui.selected = item.id
  ui.dragging = false
}

function confirm(item: Item | null = selected.value) {
  if (!item) return
  const image: SlotImage = {
    hue: item.hue,
    seed: item.seed,
    ratio: item.width / item.height,
    label: item.label,
    from: ui.tab,
    ...(target.value === 'source' ? (ui.tab === 'refs' ? { artworkId: item.id } : { recordId: item.id }) : {}),
    ...(live?{url:ui.tab==="refs"?externalUrl(item.id):imageUrl(item.id)}:{}),
    strength: target.value === 'attach' ? 1 : SLOT_STRENGTH[target.value],
    tags: splitTags(item.prompt).filter((tag) => !/^(masterpiece|best quality)$/i.test(tag)),
  }
  closePicker(image)
}

function onEnterKey(e: KeyboardEvent) {
  // 搜尋框裡按 Enter 不要直接確認
  if (gallery.value || (e.target as HTMLElement).tagName === 'INPUT') return
  e.preventDefault()
  confirm()
}

/* ---------- 轉場：從被點的插槽卡片放大成面板，關閉時縮回去 ---------- */
const FLIP = { panel: '.gpick__panel', inner: '.gpick__inner', shade: '.gpick__shade' }
const onEnter = (el: Element, done: () => void) => flipEnter(el, done, FLIP, pickerOriginRect)
const onLeave = (el: Element, done: () => void) => flipLeave(el, done, FLIP, pickerOriginRect)
</script>

<!-- 選圖面板：兩種製作方式共用。左邊縮圖、右邊預覽與資訊。 -->
<template>
  <Transition :css="false" @enter="onEnter" @leave="onLeave">
    <div v-if="genUi.picker" class="gpick" role="dialog" aria-modal="true" :aria-label="t.picker.title(t.slots.names[target])" @keydown.enter="onEnterKey">
      <div class="gpick__shade" @click="closePicker()" />

      <section class="gpick__panel">
        <div class="gpick__inner">
          <header class="gpick__head">
            <h2>{{ t.picker.title(t.slots.names[target]) }}</h2>
            <label v-if="!gallery" class="rsearch">
              <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5 14 14" />
              </svg>
              <input ref="search" v-model="ui.q" type="search" :placeholder="t.picker.search" :aria-label="t.picker.search" spellcheck="false" />
              <button v-if="ui.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="ui.q = ''">
                <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
              </button>
            </label>
            <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="closePicker()">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </header>

          <div class="gpick__tabs" role="tablist">
            <button v-if="live && galleryKind" type="button" class="tchip" role="tab" :aria-selected="gallery" :class="{'is-on':gallery}" @click="gallery=true"><span>{{ galleryKind==='pose'?galleryText.title.pose:galleryText.title.outfit }}</span></button>
            <button
              v-for="tab in TABS"
              :key="tab"
              class="tchip"
              type="button"
              role="tab"
              :aria-selected="!gallery && ui.tab === tab"
              :class="{ 'is-on': !gallery && ui.tab === tab, 'is-zero': tab !== 'upload' && !counts[tab] }"
              @click="gallery=false; ui.tab=tab; ui.selected=null"
            >
              <span>{{ t.picker.tabs[tab] }}<em v-if="tab !== 'upload' || counts[tab]">{{ counts[tab] }}</em></span>
            </button>
          </div>

          <ReferenceGallery v-if="gallery && galleryKind" :kind="galleryKind" picker @pick="galleryPick" />
          <div v-else class="gpick__body">
            <div ref="scroller" class="gpick__main">
              <!-- 上傳（示意）：拖進來或按按鈕都直接放一張色塊 -->
              <div
                v-if="ui.tab === 'upload'"
                class="gpick__drop"
                :class="{ 'is-over': ui.dragging }"
                @dragover.prevent="ui.dragging = true"
                @dragleave="ui.dragging = false"
                @drop.prevent="fakeUpload"
              >
                <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M16 21V6M9.5 12.5 16 6l6.5 6.5M5 21v5h22v-5" /></svg>
                <strong>{{ t.picker.uploadTitle }}</strong>
                <button class="btn" type="button" @click="fakeUpload"><span>{{ t.picker.uploadPick }}</span></button>
              </div>

              <div v-if="items.length" ref="grid" class="gpick__grid" :style="space">
                <button
                  v-for="item in visible"
                  :key="item.id"
                  type="button"
                  :class="{ 'is-on': item.id === ui.selected }"
                  :aria-pressed="item.id === ui.selected"
                  :aria-label="item.label"
                  :title="item.label"
                  @click="ui.selected = item.id"
                  @dblclick="confirm(item)"
                >
                  <!-- 示意圖；串接後換成 <img> -->
                  <i :style="{ background: tileArt(item.hue, item.seed) }" />
                  <em v-if="item.fresh">{{ item.label }}</em>
                </button>
              </div>
              <p v-else-if="ui.tab !== 'upload'" class="gpick__empty">{{ t.picker.empty }}</p>
            </div>

            <aside class="gpick__side">
              <div class="gpick__preview gen-fit">
                <i v-if="selected" :key="selected.id" class="gen-fit__img" :style="{ background: artwork(selected.hue, selected.seed), '--ar': selected.width / selected.height }" />
              </div>
              <template v-if="selected">
                <h3>{{ selected.label }}</h3>
                <dl>
                  <div>
                    <dt>{{ t.picker.info.size }}</dt>
                    <dd>{{ selected.width }} × {{ selected.height }}</dd>
                  </div>
                  <div v-if="selected.sub">
                    <dt>{{ t.picker.info.from }}</dt>
                    <dd>{{ selected.sub }}</dd>
                  </div>
                  <div>
                    <dt>{{ t.picker.info.prompt }}</dt>
                    <dd class="gpick__prompt" :class="{ 'is-none': !selected.prompt }">{{ selected.prompt || t.picker.info.noPrompt }}</dd>
                  </div>
                </dl>
              </template>
              <p v-else class="gpick__count">{{ t.picker.count(items.length) }}</p>
              <div class="gpick__btns">
                <button class="btn" type="button" @click="closePicker()"><span>{{ t.common.cancel }}</span></button>
                <button class="btn btn--solid" type="button" :disabled="!selected" @click="confirm()"><span>{{ t.picker.use }}</span></button>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style>
.gpick {
  position: absolute;
  inset: 0;
  z-index: 14;
}

.gpick__shade {
  position: absolute;
  inset: 0;
  background: rgba(8, 8, 12, 0.62);
  backdrop-filter: blur(3px);
}

.gpick__panel {
  position: absolute;
  inset: 22px max(22px, calc((100% - 1380px) / 2));
  border: 1px solid var(--line-strong);
  background: var(--card);
  box-shadow: var(--lift);
  /* 從插槽卡片的位置放大出來，以左上角為基準換算位移與縮放 */
  transform-origin: 0 0;
}

.gpick__inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.gpick__panel:has(.reference-gallery) { inset: 2% }

.gpick__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px 0 26px;
}

.gpick__head h2 {
  flex: none;
  font-size: 20px;
  font-weight: 900;
  transform: skewX(-10deg);
}

.gpick__head .rsearch {
  margin-left: auto;
  flex: 0 1 360px;
}

.gpick__tabs {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 12px 20px 12px 29px;
  border-bottom: 1px solid var(--line-strong);
}

.gpick__body {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
  min-height: 0;
}

.gpick__main {
  overflow-anchor: none;
  min-height: 0;
  padding: 16px 12px 24px 26px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.gpick__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 7px;
}

.gpick__grid button {
  position: relative;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  outline: 0 solid var(--accent);
  outline-offset: -3px;
  background: var(--bg-raise);
  transition: outline-width 0.12s;
}

.gpick__grid i {
  position: absolute;
  inset: 0;
  transition: scale 0.45s var(--ease-out);
}

.gpick__grid button:hover i {
  scale: 1.06;
}

.gpick__grid button.is-on,
.gpick__grid button:focus-visible {
  outline-width: 3px;
}

.gpick__grid em {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 12px 7px 4px;
  overflow: hidden;
  font-size: 11px;
  font-style: normal;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #fff;
  background: linear-gradient(to top, rgba(8, 8, 12, 0.75), transparent);
}

.gpick__empty {
  padding: 80px 20px;
  font-size: 13px;
  text-align: center;
  color: var(--text-2);
}

.gpick__drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 220px;
  margin-bottom: 16px;
  border: 1px dashed var(--line-strong);
  color: var(--text-2);
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.gpick__drop.is-over {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent);
}

.gpick__drop strong {
  font-size: 16px;
  color: var(--text);
}

.gpick__side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 16px 20px 18px;
  overflow-y: auto;
  border-left: 1px solid var(--line-strong);
  background: var(--bg-raise);
}

.gpick__preview {
  flex: 1 1 240px;
  min-height: 180px;
  max-height: 52%;
  background: repeating-linear-gradient(-45deg, transparent 0 9px, var(--line) 9px 10px);
}

.gpick__preview i {
  animation: gpick-preview 0.3s var(--ease-out);
}

@keyframes gpick-preview {
  from {
    opacity: 0;
    scale: 0.96;
  }
}

.gpick__side h3 {
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.gpick__side dl {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
}

.gpick__side dt {
  font-size: 11.5px;
  color: var(--text-3);
}

.gpick__side dd {
  margin: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.gpick__prompt {
  display: -webkit-box;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px !important;
  line-height: 1.65;
  color: var(--text-2);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 5;
  line-clamp: 5;
}

.gpick__prompt.is-none {
  font-family: inherit;
  color: var(--text-3);
}

.gpick__count {
  font-family: var(--font-display);
  font-size: 13px;
  color: var(--text-2);
}

.gpick__btns {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
  padding: 6px 4px 0;
}

@media (max-width: 900px) {
  .gpick__panel {
    inset: 8px;
  }

  .gpick__head {
    flex-wrap: wrap;
  }

  .gpick__body {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(0, 1fr) auto;
  }

  .gpick__side {
    border-top: 1px solid var(--line-strong);
    border-left: 0;
  }

  .gpick__preview {
    display: none;
  }
}
</style>
