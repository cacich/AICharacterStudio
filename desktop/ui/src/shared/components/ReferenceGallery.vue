<script setup lang="ts">
import { act, fileBytes } from '../api'
import { onCatalogChange } from '../catalogSync'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import UiSelect from './UiSelect.vue'
import { text } from '../../i18n/sections/gallery'

type Kind = 'pose' | 'outfit'
interface Item {
  key: string; id: string; library: string; name: string; category?: string; family?: string
  angle?: string; group?: string; keywords?: string; aliases?: string
  file?: string; width?: number; height?: number; original?: string
}
export interface GallerySelection { id: string; name: string; width: number; height: number; keywords: string }
const props = defineProps<{ kind: Kind; picker?: boolean }>()
const emit = defineEmits<{ pick: [image: GallerySelection] }>()
const t = text
const items = ref<Item[]>([])
const query = ref(''), source = ref(''), category = ref(''), family = ref(''), angle = ref('')
const localOnly = ref(false), grouped = ref(false), page = ref(1), selected = ref(''), error = ref('')
const busy = ref(false), loading = ref(false), newForm = ref(false)
const feedback = ref<{ key: string; state: 'pending' | 'saved' | 'failed'; text: string }>()
const contributor = ref(''), newCategory = ref(''), newKeywords = ref('')
const fileInput = ref<HTMLInputElement>(), importTarget = ref('')
let revision = 0

async function request(op: string, data: object) {
  return act('desktop', {op, kind:props.kind, ...data})
}
async function refresh() {
  const version = ++revision
  loading.value = true
  try {
    const result = await request('referenceGallery', {})
    if (version === revision) items.value = result
  } catch (e) { if (version === revision) error.value = String(e) }
  finally { if (version === revision) loading.value = false }
}
watch(() => props.kind, () => {
  feedback.value = undefined
  items.value = []; query.value = source.value = category.value = family.value = angle.value = selected.value = error.value = ''
  page.value = 1; grouped.value = false; localOnly.value = false; newForm.value = false
  void refresh()
}, {immediate:true})
const choices = (field: 'category'|'family'|'angle'|'library') =>
  [...new Set(items.value.filter(x=>field==='library'||!source.value||x.library===source.value).map(x=>x[field]).filter((s): s is string=>!!s))]
watch(source, () => { category.value = family.value = angle.value = '' })
const matches = computed(() => {
  const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.value.filter(x => (!source.value || x.library === source.value) && (!category.value || x.category === category.value)
    && (!family.value || x.family === family.value) && (!angle.value || x.angle === angle.value) && (!localOnly.value || x.file)
    && words.every(w => [x.id,x.name,x.category,x.family,x.angle,x.keywords,x.aliases,x.library].join(' ').toLowerCase().includes(w)))
})
const groupKey = (x: Item) => x.library + '/' + (x.group || x.key)
const shown = computed(() => {
  if (!grouped.value) return matches.value
  const seen = new Set<string>()
  return matches.value.filter(x => { const key = groupKey(x); if (seen.has(key)) return false; seen.add(key); return true })
})
// 每頁筆數依清單區域能放下的欄數與列數決定，先填滿目前畫面再排到下一頁
const listEl = ref<HTMLElement>(), perPage = ref(36)
const pages = computed(() => Math.max(1, Math.ceil(shown.value.length / perPage.value)))
const visible = computed(() => shown.value.slice((page.value-1)*perPage.value,page.value*perPage.value))
function fitPage() {
  const list = listEl.value, grid = list?.querySelector<HTMLElement>('.rg-grid')
  if (!list || !grid || !list.clientHeight) return
  const style = getComputedStyle(grid)
  const columns = Math.max(1, style.gridTemplateColumns.split(' ').filter(Boolean).length)
  const gap = parseFloat(style.rowGap) || 0
  const width = (grid.clientWidth - gap * (columns - 1)) / columns
  // 有圖的格子是正方形，只有文字的格子較矮；取最矮的一列估算，寧可多一點需要捲動，也不留大片空白
  const tiles = Array.from(grid.children) as HTMLElement[]
  const row = Math.max(40, Math.min(width, ...tiles.map(tile => tile.offsetHeight).filter(Boolean)))
  // 剩下的高度超過三分之一列就多放一列（那一列捲一下就看得到），不然底部會空出將近一整列
  const fit = (list.clientHeight - (grid.offsetTop - list.offsetTop) + gap) / (row + gap)
  const rows = Math.max(1, Math.floor(fit) + (fit % 1 > 0.34 ? 1 : 0))
  const size = columns * rows
  if (size === perPage.value) return
  // 換算後停在原本第一筆（或選取項目）所在的頁
  const anchor = Math.max(0, selected.value ? shown.value.findIndex(x => x.key === selected.value) : (page.value - 1) * perPage.value)
  perPage.value = size
  page.value = Math.floor(anchor / size) + 1
}
let resize: ResizeObserver | undefined
let unsubscribe = () => {}
onMounted(() => {
  unsubscribe = onCatalogChange(domains => { if(domains.some(k=>k==='galleries'||k==='reference')) void refresh() })
  resize = new ResizeObserver(() => fitPage())
  if (listEl.value) resize.observe(listEl.value)
})
onBeforeUnmount(() => { unsubscribe(); resize?.disconnect() })
// 清單載入或篩選後格子內容不同，重新估一次
watch(shown, () => nextTick(fitPage))
const current = computed(() => items.value.find(x=>x.key===selected.value))
const angles = computed(() => current.value?.group ? matches.value.filter(x=>groupKey(x)===groupKey(current.value!)) : [])
watch([query,source,category,family,angle,localOnly,grouped], () => { page.value = 1; selected.value = '' })
function changePage(delta: number) { page.value += delta; selected.value = '' }
/* 放大檢視（桌面版）：第一下選取，再點同一張或點右側大圖才放大；檢視器可左右切換目前篩選出的所有圖 */
const detailImg = ref<HTMLImageElement>()
const zoomList = computed(() => JSON.stringify(shown.value.filter(x => x.file).map(x => ({ src: '/files/' + x.file, name: x.name }))))
function choose(x: Item) {
  if (selected.value === x.key && x.file && !props.picker) detailImg.value?.click()
  else selected.value = x.key
}
function previewed(event: Event) {
  const src = (event as CustomEvent<string>).detail
  const i = shown.value.findIndex(x => x.file && '/files/' + x.file === src)
  if (i < 0) return
  selected.value = shown.value[i].key
  page.value = Math.floor(i / perPage.value) + 1
}
function openFile(key: string) { importTarget.value = key; fileInput.value?.click() }

async function save(key: string, file?: File) {
  if (busy.value) return
  busy.value = true; error.value = ''
  const kind = props.kind
  feedback.value = { key, state:'pending', text:file ? t.value.importing : t.value.fetching }
  try {
    if (file && file.size > 59*1024*1024) throw Error(t.value.tooLarge)
    const bytes = file ? await fileBytes(file) : undefined
    if (props.kind !== kind) return
    const id = await request('referenceGalleryImport', {key,bytes,name:file?.name,library:contributor.value.trim(),category:newCategory.value.trim(),keywords:newKeywords.value.trim()})
    if (props.kind !== kind) return
    await refresh()
    if (props.kind !== kind) return
    const savedKey = key || items.value.find(x=>x.file===id)?.key || ''
    if (!key) selected.value = savedKey
    feedback.value = { key:savedKey, state:'saved', text:t.value.saved }
    newForm.value = false
  } catch(e) {
    if (props.kind === kind) {
      const reason = e instanceof Error ? e.message.trim() : String(e)
      feedback.value = { key, state:'failed', text:t.value.failed(reason) }
    }
  }
  finally { busy.value = false }
}
function fileChosen(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]; input.value = ''
  if (file) void save(importTarget.value, file)
}
function pick(x: Item) {
  if (x.file && x.width && x.height) emit('pick', {id:x.file,name:[x.name,x.angle].filter(Boolean).join(' · '),width:x.width,height:x.height,keywords:x.keywords || x.name})
}
</script>
<template>
  <section class="reference-gallery" :class="{ 'is-picker': picker }" :aria-label="t.title[kind]" data-image-owner @imagepreviewselect="previewed">
    <!-- 搜尋與篩選列，和其他清單頁同一組控制項；素材整理的轉場把 .rg-tools 當作上方工具列展開 -->
    <div class="rg-tools">
      <div class="rg-row">
        <label class="rsearch">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input v-model="query" type="search" :placeholder="t.search" :aria-label="t.searchLabel" spellcheck="false">
          <button v-if="query" type="button" :aria-label="t.clearSearch" :title="t.clearSearch" @click="query=''">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
        </label>
        <p v-if="!picker" class="rg-count">{{ t.count(shown.length, items.length, grouped) }}</p>
        <button v-if="!picker" type="button" class="btn" :aria-expanded="newForm" @click="newForm=!newForm">
          <span>
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 1.5v9M1.5 6h9" /></svg>
            {{ t.importOther }}
          </span>
        </button>
      </div>
      <div class="rg-row rg-row--facets">
        <button v-if="kind==='pose'" type="button" class="tchip" :class="{ 'is-on': grouped }" :aria-pressed="grouped" @click="grouped=!grouped"><span>{{ t.grouped }}</span></button>
        <button type="button" class="tchip" :class="{ 'is-on': localOnly }" :aria-pressed="localOnly" @click="localOnly=!localOnly"><span>{{ t.localOnly }}</span></button>
        <i class="rg-sep" />
        <UiSelect v-model="source" class="rg-select" :class="{ 'is-set': source }" :label="t.facets.source" :options="[{ value: '', label: t.all.source }, ...choices('library')]" />
        <UiSelect v-if="kind==='pose'" v-model="family" class="rg-select" :class="{ 'is-set': family }" :label="t.facets.family" :options="[{ value: '', label: t.all.family }, ...choices('family')]" />
        <UiSelect v-model="category" class="rg-select" :class="{ 'is-set': category }" :label="t.facets.category" :options="[{ value: '', label: t.all.category }, ...choices('category')]" />
        <UiSelect v-if="kind==='pose'" v-model="angle" class="rg-select" :class="{ 'is-set': angle }" :label="t.facets.angle" :options="[{ value: '', label: t.all.angle }, ...choices('angle')]" />
      </div>
      <form v-if="newForm" class="rg-row rg-import" @submit.prevent="openFile('')">
        <input v-model="contributor" class="rg-field" required :placeholder="t.contributor" :aria-label="t.contributor">
        <input v-model="newCategory" class="rg-field" :placeholder="t.newCategory" :aria-label="t.newCategoryLabel">
        <input v-model="newKeywords" class="rg-field" :placeholder="t.newKeywords" :aria-label="t.newKeywordsLabel">
        <button class="btn btn--solid" :disabled="busy"><span>{{ t.chooseFile }}</span></button>
      </form>
    </div>
    <input ref="fileInput" type="file" hidden accept="image/png,image/jpeg,image/webp,image/bmp" @change="fileChosen">
    <p v-if="error" class="rg-note" role="alert">{{ error }} <button type="button" class="btn" @click="error='';refresh()"><span>{{ t.reload }}</span></button></p>
    <p v-if="feedback && !feedback.key" class="rg-note" :role="feedback.state==='failed'?'alert':'status'">{{ feedback.text }}</p>
    <div class="rg-content">
      <div ref="listEl" class="rg-list">
        <p v-if="loading" class="rg-empty">{{ t.loading }}</p>
        <p v-else-if="!shown.length" class="rg-empty">{{ t.empty }}</p>
        <div class="rg-grid" :class="{ 'rg-grid--wall': !picker }">
          <button v-for="x in visible" :key="x.key" :class="{ 'has-image': x.file }" :title="x.name" :aria-pressed="selected===x.key" @click="choose(x)">
            <img v-if="x.file" :src="'/files/'+x.file+'?field=thumb'" alt="" loading="lazy">
            <small>{{ x.id }}</small><strong>{{ x.name }}</strong>
            <span>{{ [x.category,grouped?'':x.angle].filter(Boolean).join(' · ') }}</span>
          </button>
        </div>
      </div>
      <aside v-if="current" :key="current.key" class="rg-detail">
        <img v-if="current.file" ref="detailImg" :data-image-zoom="picker ? undefined : ''" :data-image-list="picker ? undefined : zoomList" :src="'/files/'+current.file" :alt="current.name">
        <div class="rg-info" tabindex="0" :aria-label="current.name">
          <small>{{ current.library }} · {{ current.id }}</small><h3>{{ current.name }}</h3>
          <p>{{ [current.family,current.category,current.angle].filter(Boolean).join(' · ') }}</p>
          <p v-if="current.keywords">{{ current.keywords }}</p>
          <div v-if="grouped && angles.length>1" class="rg-angles" role="group" :aria-label="t.angles">
            <button v-for="x in angles" :key="x.key" type="button" class="tchip" :class="{ 'is-on': selected===x.key }" :aria-pressed="selected===x.key" @click="selected=x.key"><span>{{ x.angle }}</span></button>
          </div>
          <template v-if="!current.file">
            <p>{{ t.catalogOnly }}</p>
            <button v-if="current.key.startsWith('pose:')||current.key.startsWith('anime:')" type="button" class="btn" :disabled="busy" @click="save(current.key)"><span>{{ feedback?.key===current.key && feedback.state==='pending' ? feedback.text : t.fetchOriginal }}</span></button>
            <button type="button" class="btn" :disabled="busy" @click="openFile(current.key)"><span>{{ t.addLocal }}</span></button>
          </template>
          <p v-if="feedback?.key===current.key" :role="feedback.state==='failed'?'alert':'status'">{{ feedback.text }}</p>
        </div>
      </aside>
    </div>
    <footer class="rg-footer">
      <!-- 選圖時工具列收成一列，筆數放在頁碼列左側，讓清單多留一點高度 -->
      <p v-if="picker" class="rg-count">{{ t.count(shown.length, items.length, grouped) }}</p>
      <div class="rg-pages">
        <button type="button" class="btn rg-page" :disabled="page<=1" @click="changePage(-1)">
          <span><svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg>{{ t.prev }}</span>
        </button>
        <b>{{ page }} / {{ pages }}</b>
        <button type="button" class="btn rg-page" :disabled="page>=pages" @click="changePage(1)">
          <span>{{ t.next }}<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg></span>
        </button>
      </div>
      <button v-if="picker" type="button" class="btn btn--solid rg-use" :disabled="!current?.file || !current.width || !current.height || busy" @click="current && pick(current)"><span>{{ t.use }}</span></button>
    </footer>
  </section>
</template>
<style scoped>
/* 整頁（素材整理）左右對齊其他清單頁的 --gutter；嵌在選圖面板或彈窗裡時外層已有邊框與留白，只留窄邊距 */
.reference-gallery{--rg-pad:var(--gutter);display:flex;flex:1;flex-direction:column;min-height:0;height:100%;box-sizing:border-box;color:inherit;overflow:hidden}
.reference-gallery.is-picker{--rg-pad:clamp(8px,1.2vw,18px)}

/* ---------- 搜尋與篩選列：底色、分隔線與間距比照「我的產出」「LoRA 一覽」 ---------- */
.rg-tools{position:relative;z-index:3;flex:none;display:flex;flex-direction:column;gap:9px;padding:14px var(--rg-pad) 12px;border-bottom:1px solid var(--line-strong);background:var(--card)}
/* 選圖時沒有匯入鈕、筆數移到頁碼列：搜尋與篩選排成一列，放不下才把篩選整組換到下一列 */
.is-picker .rg-tools{flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px 16px;padding-top:12px;padding-bottom:12px}
.is-picker .rg-row:first-child{flex:1 1 220px;max-width:420px}
.rg-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;min-width:0}
.rg-row--facets{gap:6px}
.rg-count{margin-left:auto;font-family:var(--font-display);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.04em;white-space:nowrap;color:var(--text-2)}
.rg-sep{width:1px;height:18px;margin:0 4px;background:var(--line-strong);transform:skewX(-10deg)}
/* 下拉沿用 UiSelect，外框做成和篩選選單（FilterMenu）同高的斜向鈕；已選條件以主色框標出 */
.rg-row .usel{flex:none}
.reference-gallery :deep(.rg-select){height:30px;min-width:116px;max-width:220px;padding:0 10px;border:1px solid var(--line-strong);background:none;color:var(--text-2);font-size:12.5px;transform:skewX(-10deg);transition:border-color .2s,color .2s}
.reference-gallery :deep(.rg-select > span){transform:skewX(10deg)}
.reference-gallery :deep(.rg-select:hover),.reference-gallery .usel.is-open :deep(.rg-select){border-color:var(--text-2);color:var(--text)}
.reference-gallery :deep(.rg-select.is-set){border-color:var(--accent);color:var(--text)}
.rg-tools .btn[aria-expanded=true]{border-color:var(--accent);color:var(--accent)}
.rg-import{padding-top:9px;border-top:1px dashed var(--line)}
.rg-field{flex:1 1 140px;min-width:0;max-width:240px;height:34px;padding:0 10px;border:1px solid var(--line-strong);outline:none;background:var(--card-hover);color:var(--text);font:inherit;font-size:13px;transition:border-color .15s,box-shadow .15s}
.rg-field::placeholder{color:var(--text-3)}
.rg-field:focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 20%,transparent)}
.rg-note{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:10px var(--rg-pad) 0;font-size:13px;color:var(--text-2)}
.reference-gallery [role=alert]{color:var(--bad)}

/* ---------- 清單與詳情 ---------- */
.rg-content{flex:1;min-height:0;display:flex;overflow:hidden;gap:12px;padding:14px var(--rg-pad) 0}
.rg-list,.rg-detail{overflow:auto}.rg-list{flex:1}
.rg-empty{padding:4px 0 12px;font-size:13px;color:var(--text-2)}
.rg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(156px,100%),1fr));gap:8px}
.rg-grid button{border:1px solid var(--line-strong);background:var(--card);padding:6px 10px}
.rg-grid button,.rg-detail{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;overflow-wrap:anywhere}
.rg-grid img{height:110px;width:100%;object-fit:contain}
.rg-grid--wall{gap:0}
.reference-gallery .rg-grid--wall button{position:relative;min-width:0;justify-content:center;overflow:hidden}
.reference-gallery .rg-grid--wall .has-image{aspect-ratio:1;border:0;padding:0;justify-content:flex-end}
.rg-grid--wall .has-image img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.rg-grid--wall .has-image strong{position:relative;box-sizing:border-box;width:100%;padding:18px 6px 5px;background:linear-gradient(transparent,#000b);color:white;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rg-grid--wall .has-image :is(span,small){display:none}
.rg-grid--wall button:focus-visible,.rg-grid--wall button[aria-pressed=true]{z-index:1}
.rg-grid button[aria-pressed=true]{outline:2px solid var(--accent);outline-offset:-2px}
.rg-detail{width:clamp(280px,39%,720px);min-width:0;min-height:0;overflow:hidden;border-left:1px solid var(--line);padding-left:12px}
.rg-detail img{flex:0 1 auto;width:100%;height:56%;min-height:0;object-fit:contain;background:var(--bg-raise,var(--field))}
.rg-info{display:grid;align-content:start;justify-items:start;gap:6px;width:100%;min-height:0;padding:6px;overflow:auto;overflow-wrap:anywhere}
.rg-detail p{margin:2px 0}.rg-grid small,.rg-grid span,.rg-detail small{font-size:12px;color:var(--text-2)}
.rg-angles{display:flex;flex-wrap:wrap;gap:5px}
/* 詳情欄較窄，下載進度等較長的文字可以換行 */
.rg-info .btn{height:auto;min-height:34px;max-width:100%;padding:6px 16px}
.rg-info .btn span{white-space:normal;text-align:left}

/* ---------- 頁碼列 ---------- */
.rg-footer{flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;margin:12px var(--rg-pad) 0;padding:10px 0 12px;border-top:1px solid var(--line)}
.rg-footer .rg-count{grid-column:1;justify-self:start;margin:0}
.rg-pages{grid-column:2;display:flex;align-items:center;gap:12px;white-space:nowrap}
.rg-pages b{min-width:4.5em;text-align:center;font-family:var(--font-display);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.04em;color:var(--text-2)}
.rg-page{padding:0 12px}
/* 斜切後外框會往右凸出約 3px，內縮讓右緣對齊頁碼列 */
.rg-use{grid-column:3;justify-self:end;margin-right:3px}
@media(max-width:700px){
  .rg-content{flex-direction:column}
  .rg-detail{flex:0 1 46%;flex-direction:row;width:100%;border-left:0;border-top:1px solid var(--line);padding:8px 0 0}
  .rg-detail img{width:40%;height:100%}
  .rg-info{flex:1;max-height:100%}
}
@media(max-width:480px){
  .rg-footer{grid-template-columns:1fr auto;row-gap:4px}
  .rg-pages{grid-row:1;grid-column:1/-1;justify-self:center}
  .rg-use{grid-column:2}
}
</style>
