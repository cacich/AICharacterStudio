<script setup lang="ts">
import { act, fileBytes } from '../api'
import { onCatalogChange } from '../catalogSync'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import UiSelect from './UiSelect.vue'

type Kind = 'pose' | 'outfit'
interface Item {
  key: string; id: string; library: string; name: string; category?: string; family?: string
  angle?: string; group?: string; keywords?: string; aliases?: string
  file?: string; width?: number; height?: number; original?: string
}
export interface GallerySelection { id: string; name: string; width: number; height: number; keywords: string }
const props = defineProps<{ kind: Kind; picker?: boolean }>()
const emit = defineEmits<{ pick: [image: GallerySelection] }>()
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
  const rows = Math.max(1, Math.floor((list.clientHeight - (grid.offsetTop - list.offsetTop) + gap) / (row + gap)))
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
  feedback.value = { key, state:'pending', text:file ? '正在匯入圖片…' : '正在從原站取得這張圖…' }
  try {
    if (file && file.size > 59*1024*1024) throw Error('請選擇 59 MB 以內的參考圖')
    const bytes = file ? await fileBytes(file) : undefined
    if (props.kind !== kind) return
    const id = await request('referenceGalleryImport', {key,bytes,name:file?.name,library:contributor.value.trim(),category:newCategory.value.trim(),keywords:newKeywords.value.trim()})
    if (props.kind !== kind) return
    await refresh()
    if (props.kind !== kind) return
    const savedKey = key || items.value.find(x=>x.file===id)?.key || ''
    if (!key) selected.value = savedKey
    feedback.value = { key:savedKey, state:'saved', text:'圖片已儲存到本機' }
    newForm.value = false
  } catch(e) {
    if (props.kind === kind) {
      const reason = e instanceof Error ? e.message.trim() : String(e)
      feedback.value = { key, state:'failed', text:'取得圖片失敗。' + reason }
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
  <section class="reference-gallery" :aria-label="kind==='pose'?'動作一覽':'服飾一覽'" data-image-owner @imagepreviewselect="previewed">
    <div class="rg-tools">
      <input v-model="query" type="search" placeholder="搜尋名稱、編號或關鍵詞" aria-label="搜尋圖庫">
      <UiSelect v-model="source" class="rg-select" label="來源" :options="[{ value: '', label: '全部來源' }, ...choices('library')]" />
      <UiSelect v-if="kind==='pose'" v-model="family" class="rg-select" label="體系" :options="[{ value: '', label: '全部體系' }, ...choices('family')]" />
      <UiSelect v-model="category" class="rg-select" label="分類" :options="[{ value: '', label: '全部分類' }, ...choices('category')]" />
      <UiSelect v-if="kind==='pose'" v-model="angle" class="rg-select" label="角度" :options="[{ value: '', label: '全部角度' }, ...choices('angle')]" />
      <label v-if="kind==='pose'"><input v-model="grouped" type="checkbox"> 按姿勢分組</label>
      <label><input v-model="localOnly" type="checkbox"> 已有本機圖片</label>
      <button v-if="!picker" @click="newForm=!newForm">匯入其他來源</button>
    </div>
    <form v-if="newForm" class="rg-tools" @submit.prevent="openFile('')">
      <input v-model="contributor" required placeholder="來源名稱" aria-label="來源名稱">
      <input v-model="newCategory" placeholder="分類" aria-label="自訂分類">
      <input v-model="newKeywords" placeholder="關鍵詞" aria-label="自訂關鍵詞">
      <button :disabled="busy">選擇本機圖片</button>
    </form>
    <input ref="fileInput" type="file" hidden accept="image/png,image/jpeg,image/webp,image/bmp" @change="fileChosen">
    <p v-if="error" role="alert">{{ error }} <button type="button" @click="error='';refresh()">重新載入</button></p>
    <p v-if="feedback && !feedback.key" :role="feedback.state==='failed'?'alert':'status'">{{ feedback.text }}</p>
    <div class="rg-content">
      <div ref="listEl" class="rg-list">
        <p v-if="loading">正在讀取本機目錄…</p>
        <p v-else-if="!shown.length">沒有符合條件的素材</p>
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
          <div v-if="grouped && angles.length>1" class="rg-tools"><button v-for="x in angles" :key="x.key" :aria-pressed="selected===x.key" @click="selected=x.key">{{ x.angle }}</button></div>
          <template v-if="!current.file">
            <p>本機僅有目錄。加入這張參考圖後即可離線看圖與套用。</p>
            <button v-if="current.key.startsWith('pose:')||current.key.startsWith('anime:')" type="button" :disabled="busy" @click="save(current.key)">{{ feedback?.key===current.key && feedback.state==='pending' ? feedback.text : '從原站取得這張圖' }}</button>
            <button type="button" :disabled="busy" @click="openFile(current.key)">從本機加入這張圖</button>
          </template>
          <p v-if="feedback?.key===current.key" :role="feedback.state==='failed'?'alert':'status'">{{ feedback.text }}</p>
        </div>
      </aside>
    </div>
    <footer class="rg-footer"><span>{{ shown.length }} {{ grouped?'組':'筆' }}</span>
      <div class="rg-pages">
        <button type="button" :disabled="page<=1" @click="changePage(-1)">上一頁</button>{{ page }} / {{ pages }}<button type="button" :disabled="page>=pages" @click="changePage(1)">下一頁</button>
      </div>
      <button v-if="picker" type="button" class="rg-use" :disabled="!current?.file || !current.width || !current.height || busy" @click="current && pick(current)">使用這張圖</button>
    </footer>
  </section>
</template>
<style scoped>
.reference-gallery{display:flex;flex:1;flex-direction:column;min-height:0;height:100%;padding:clamp(8px,1.2vw,18px);box-sizing:border-box;gap:12px;color:inherit;overflow:hidden}
.rg-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rg-tools select{width:auto;max-width:100%}
.rg-tools .usel{width:auto;min-width:120px;max-width:100%}
.reference-gallery :is(button,select,input:not([type=checkbox],[type=file])):not(.usel__arrow,[role=option]){border:1px solid var(--line-strong,#999);background:var(--card,var(--panel,#faf9f6));color:inherit;font:inherit;padding:6px 10px}
.reference-gallery button{cursor:pointer}.reference-gallery button:disabled{opacity:.5;cursor:default}
.rg-tools input[type=search]{min-width:210px;flex:1}
.rg-content{flex:1;min-height:0;display:flex;overflow:hidden;gap:12px}
.rg-list,.rg-detail{overflow:auto}.rg-list{flex:1}
.rg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(156px,100%),1fr));gap:8px}
.rg-grid button,.rg-detail{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;overflow-wrap:anywhere}
.rg-grid img{height:110px;width:100%;object-fit:contain}
.rg-grid--wall{gap:0}
.reference-gallery .rg-grid--wall button{position:relative;min-width:0;justify-content:center;overflow:hidden}
.reference-gallery .rg-grid--wall .has-image{aspect-ratio:1;border:0;padding:0;justify-content:flex-end}
.rg-grid--wall .has-image img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.rg-grid--wall .has-image strong{position:relative;box-sizing:border-box;width:100%;padding:18px 6px 5px;background:linear-gradient(transparent,#000b);color:white;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rg-grid--wall .has-image :is(span,small){display:none}
.rg-grid--wall button:focus-visible,.rg-grid--wall button[aria-pressed=true]{z-index:1}
.reference-gallery button[aria-pressed=true]{outline:2px solid var(--accent,#087b90);outline-offset:-2px}
.rg-detail{width:clamp(280px,39%,720px);min-width:0;min-height:0;overflow:hidden;border-left:1px solid var(--line,#ccc);padding-left:12px}
.rg-detail img{flex:0 1 auto;width:100%;height:56%;min-height:0;object-fit:contain;background:var(--bg-raise,var(--field))}
.rg-info{display:grid;align-content:start;justify-items:start;gap:6px;width:100%;min-height:0;padding:6px;overflow:auto;overflow-wrap:anywhere}
.rg-detail p{margin:2px 0}.rg-grid small,.rg-grid span,.rg-detail small{font-size:12px;color:var(--text-2,var(--muted,#555))}
.reference-gallery [role=alert]{color:var(--bad,#ae2828)}
.rg-footer{flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;padding-top:8px;border-top:1px solid var(--line)}
.rg-pages{display:flex;align-items:center;gap:8px;white-space:nowrap;font-variant-numeric:tabular-nums}
.reference-gallery button.rg-use{justify-self:end;background:var(--accent);color:var(--on-accent,#08202a);border-color:var(--accent);font-weight:700}
@media(max-width:700px){
  .rg-content{flex-direction:column}
  .rg-detail{flex:0 1 46%;flex-direction:row;width:100%;border-left:0;border-top:1px solid var(--line);padding:8px 0 0}
  .rg-detail img{width:40%;height:100%}
  .rg-info{flex:1;max-height:100%}
  .rg-tools input[type=search]{min-width:min(100%,160px)}
}
@media(max-width:480px){
  .rg-footer{grid-template-columns:1fr auto;row-gap:4px}
  .rg-pages{grid-row:1;grid-column:1/-1;justify-self:center}
}
</style>
