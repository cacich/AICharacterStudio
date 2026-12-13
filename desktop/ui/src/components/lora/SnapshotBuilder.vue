<script setup lang="ts">
import '../../shared/assetTiles.css'
import { clampInt } from '../../composables/numbers'
import SnapshotRecovery from './SnapshotRecovery.vue'
import { closeDialog } from '../../composables/motion'
import { live, act } from '../../data/workstation'
import { fail, owner, sourceCode } from '../../data/production'
import { refreshCatalog } from '../../data/catalog'
import { watch, computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ASSET_SOURCES, useAssetsStore, type AssetSource, type TrainAsset } from '../../data/assetsStore'
import { useCharactersStore } from '../../data/charactersStore'
import { checkSelection, selectable, useDatasetsStore } from '../../data/datasetsStore'
import { LORA_TYPES, type LoraType } from '../../data/lorasStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/snapshot'
import AssetThumbnail from '../assets/AssetThumbnail.vue'
import { wallLayout, visibleRows } from '../refs/wallRows'
import { text as et } from '../../i18n/sections/empty'
import EmptyState from '../../shared/components/EmptyState.vue'

const props = defineProps<{
  /** 從訓練素材帶過來的角色（實際模式是角色 ID，示意模式是角色名稱）：開啟時直接選好它 */
  character?: string | null
}>()
const emit = defineEmits<{ close: []; created: [id: string] }>()
const dialog = ref<HTMLDialogElement>()
const saving = ref(false)
const error = ref('')
/** 窄視窗時摘要收成底部一條，抽樣次數與快照名稱按了才展開 */
const moreOpen = ref(false)
onMounted(() => {
  dialog.value?.showModal()
  // 只有認得的角色才帶入；它還沒有可選的圖時只填名稱與 Trigger，不套篩選（篩選列不會列出它，套了就關不掉）
  const key = props.character
  if (!key || !characterInfo(key)) return
  pickCharacter(key)
  if (!poolCharacters.value.includes(key)) filters.character = []
})
function cancel() {
  if (!saving.value) closeDialog(dialog.value, () => emit('close'))
}

const m = messages
const t = text
const assets = useAssetsStore()
const datasets = useDatasetsStore()
const characters = useCharactersStore()

/** 可以選的圖：訓練素材裡已核准、沒有核心特徵錯誤的（不分角色） */
const pool = computed(() => assets.state.assets.filter(selectable))

/* ---------- 訓練對象 ---------- */
const form = reactive({
  kind: 'character' as LoraType,
  subject: '',
  trigger: '',
  name: '',
  repeats: { official: 1, others: 1, own: 1, corrected: 1 } as Record<AssetSource, number>,
})

/** 有可選圖片的角色，做角色 LoRA 時可以直接點選帶入名稱與 Trigger */
const selectedCharacter = ref('')
const characterKey = (asset: TrainAsset) => live ? owner(asset.id) : asset.character
const poolCharacters = computed(() => [...new Set(pool.value.map(characterKey))])
const characterInfo = (key: string) => characters.state.characters.find(c => live ? c.id === key : c.name === key)
function characterLabel(key: string) {
  const c = characterInfo(key)
  return c ? [c.game,c.name].filter(Boolean).join(' ／ ') : key
}

function pickCharacter(key: string) {
  const c = characterInfo(key)
  selectedCharacter.value = key
  form.subject = c?.name ?? key
  form.trigger = c?.trigger ?? form.trigger
  filters.character = [key]
}

/* ---------- 篩選 ---------- */
const filters = reactive({ q: '', fav: false, rating: 0, character: [] as string[], source: [] as AssetSource[] })
type Facet = 'character' | 'source'
const RATINGS = [0, 3, 4, 5]
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

function passes(asset: TrainAsset, skip?: Facet) {
  if (filters.fav && !asset.favorite) return false
  if (asset.rating < filters.rating) return false
  if (tokens.value.length) {
    const hay = [asset.file, asset.caption, asset.origin, asset.character, ...asset.tags].join('\n').toLowerCase()
    if (!tokens.value.every((token) => hay.includes(token))) return false
  }
  if (skip !== 'character' && filters.character.length && !filters.character.includes(characterKey(asset))) return false
  if (skip !== 'source' && filters.source.length && !filters.source.includes(asset.source)) return false
  return true
}

const shown = computed(() => pool.value.filter((asset) => passes(asset)))

const scroller = ref<HTMLElement>()
const wall = ref<HTMLElement>()
const width = ref(0)
const height = ref(0)
const top = ref(0)
const layout = computed(() => wallLayout(shown.value, width.value, 158))
const cells = computed(() => visibleRows(layout.value.rows, top.value, top.value + height.value)
  .flatMap(line => line.cells.map(cell => ({ ...cell, y: line.y, h: line.h }))))
const observer = new ResizeObserver(() => {
  width.value = wall.value?.clientWidth ?? 0
  height.value = scroller.value?.clientHeight ?? 0
})
onMounted(() => {
  observer.observe(wall.value!)
  observer.observe(scroller.value!)
})
onBeforeUnmount(() => observer.disconnect())
watch(filters, () => { if (scroller.value) scroller.value.scrollTop = 0 })

/** 空狀態的「清除篩選」：搜尋字與所有篩選條件一起清掉（已選的圖與訓練對象不動） */
function clearFilters() {
  Object.assign(filters, { q: '', fav: false, rating: 0, character: [], source: [] })
}

function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const asset of pool.value) if (passes(asset, key)) {
    const value = key === 'character' ? characterKey(asset) : asset.source
    tally.set(value,(tally.get(value) ?? 0) + 1)
  }
  return tally
}

const characterCounts = computed(() => facet('character'))
const sourceCounts = computed(() => facet('source'))

function toggleIn<T>(list: T[], value: T) {
  const i = list.indexOf(value)
  if (i < 0) list.push(value)
  else list.splice(i, 1)
}

/* ---------- 挑選：一開始什麼都沒選 ---------- */
const picked = ref<string[]>([])
const pickedSet = computed(() => new Set(picked.value))
const validation = ref<string[]>([])
watch(pool, list=>{
  const valid=new Set(list.filter(hasCaption).map(a=>a.id))
  picked.value=picked.value.filter(id=>valid.has(id))
  validation.value=validation.value.filter(id=>pickedSet.value.has(id))
})
const hasCaption = (asset: TrainAsset) => asset.caption.trim().length > 0

function toggle(asset: TrainAsset) {
  if (!hasCaption(asset)) return
  if (pickedSet.value.has(asset.id)) {
    picked.value = picked.value.filter((id) => id !== asset.id)
    validation.value = validation.value.filter((id) => id !== asset.id)
    return
  }
  picked.value.push(asset.id)
  // 素材本身標了「保留為驗證集」的，預設分到驗證集，之後可以逐張改
  if (asset.validation) validation.value.push(asset.id)
}

function selectShown() {
  const already = pickedSet.value
  const added = shown.value.filter(asset => hasCaption(asset) && !already.has(asset.id))
  picked.value = picked.value.concat(added.map(asset => asset.id))
  validation.value = validation.value.concat(added.filter(asset => asset.validation).map(asset => asset.id))
}

function clearPicked() {
  picked.value = []
  validation.value = []
}

const pickable = computed(() => shown.value.filter(hasCaption).length)
const selected = computed(() => pool.value.filter((asset) => pickedSet.value.has(asset.id)))
const valSet = computed(() => new Set(validation.value))
const counts = computed(() => ({ val: validation.value.length, train: picked.value.length - validation.value.length }))
const bySource = computed(() => ASSET_SOURCES.map((source) => ({ source, count: selected.value.filter((asset) => asset.source === source).length })))

/* ---------- 檢查與建立 ---------- */
const pageSize = 60
const page = ref(0)
watch([selected, valSet], () => { page.value = 0 })
const offset = computed(() => page.value * pageSize)
const check = computed(() => checkSelection(selected.value, valSet.value, offset.value, pageSize))
const blocked = computed(() => check.value.blocked)
const pages = computed(() => Math.ceil((check.value.pairCount + check.value.lowRes.length) / pageSize))
const lowRes = computed(() => {
  const first = offset.value - check.value.pairCount
  return check.value.lowRes.slice(Math.max(0, first), Math.max(0, first + pageSize))
})

const missing = computed(() => {
  const list: string[] = []
  if (!form.subject.trim()) list.push(t.value.need.subject)
  if (!form.trigger.trim()) list.push(t.value.need.trigger)
  if (!picked.value.length) list.push(t.value.need.images)
  else if (counts.value.train < 1) list.push(t.value.need.train)
  return list
})

const diagnosisRevision = ref(0)
async function saveSnapshot(): Promise<string> {
  const repeatCount = (value: number) => clampInt(Number(value) || 1, 1, 100)
  if (live) {
    const character = (form.kind === 'character' && selectedCharacter.value) || owner(picked.value[0])
    const weights = Object.fromEntries(ASSET_SOURCES.map(key => [sourceCode[key], repeatCount(form.repeats[key])]))
    const id = await act('snapshot', {
      character, ...weights, name: form.name, kind: form.kind, subject: form.subject,
      trigger: form.trigger, imageIds: picked.value, validationIds: validation.value,
    })
    await refreshCatalog().catch(fail)
    return id
  }
  const snapshot = datasets.createSnapshot({
    name: form.name,
    kind: form.kind,
    subject: form.subject.trim(),
    trigger: form.trigger.trim(),
    train: counts.value.train,
    val: counts.value.val,
    repeats: { official: repeatCount(form.repeats.official), others: repeatCount(form.repeats.others), own: repeatCount(form.repeats.own), corrected: repeatCount(form.repeats.corrected) },
    nearDupes: check.value.pairCount,
    lowRes: check.value.lowRes.length,
  })
  return snapshot.id
}
async function create() {
  if (saving.value || missing.value.length || blocked.value) return
  saving.value = true
  error.value = ''
  try {
    const id = await saveSnapshot()
    await closeDialog(dialog.value, () => emit('created', id))
  } catch (reason) {
    error.value = String(reason)
    diagnosisRevision.value++
  } finally {
    saving.value = false
  }
}
</script>

<!-- 建立資料集快照：從已核准的訓練素材裡挑這次要用的圖 -->
<template>
  <dialog ref="dialog" class="sb" :aria-label="t.title" :inert="saving" @cancel.prevent="cancel">
    <header class="sb__head">
      <div>
        <h2>{{ t.title }}</h2>
        <p>{{ t.note }}</p>
      </div>
      <button type="button" :disabled="saving" :aria-label="m.lora.edit.cancel" :title="m.lora.edit.cancel" @click="cancel">
        <svg viewBox="0 0 12 12" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </header>

    <!-- 左：訓練對象與篩選 -->
    <aside class="sb__side">
      <SnapshotRecovery v-if="live" :revision="diagnosisRevision" />
      <section>
        <h3>{{ t.target }}</h3>
        <div class="sb__field">
          <span>{{ t.kind }}</span>
          <div class="sb__chips" role="radiogroup" :aria-label="t.kind">
            <button v-for="kind in LORA_TYPES" :key="kind" class="tchip" type="button" role="radio" :class="{ 'is-on': form.kind === kind }" :aria-checked="form.kind === kind" @click="form.kind = kind">
              <span>{{ m.lora.types[kind] }}</span>
            </button>
          </div>
        </div>

        <!-- 做角色 LoRA 時，點角色可以直接帶入名稱與 Trigger -->
        <div v-if="form.kind === 'character'" class="sb__chips sb__quick">
          <button v-for="name in poolCharacters" :key="name" class="chip" type="button" :class="{ 'chip--on': selectedCharacter === name }" @click="pickCharacter(name)">{{ characterLabel(name) }}</button>
        </div>

        <label class="sb__field">
          <span>{{ t.subject }}<small>{{ t.subjectHint }}</small></span>
          <input v-model="form.subject" type="text" maxlength="60" />
        </label>
        <label class="sb__field">
          <span>{{ t.trigger }}</span>
          <input v-model="form.trigger" type="text" maxlength="60" spellcheck="false" />
        </label>
      </section>

      <section>
        <h3>{{ t.filter }}</h3>
        <label class="rsearch sb__search">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input v-model="filters.q" type="search" :placeholder="m.assets.searchTraining" :aria-label="m.assets.searchTraining" spellcheck="false" />
        </label>

        <div class="sb__field">
          <span>{{ m.assets.filters.character }}</span>
          <div class="sb__chips">
            <button
              v-for="name in poolCharacters"
              :key="name"
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.character.includes(name), 'is-zero': !characterCounts.get(name) }"
              :aria-pressed="filters.character.includes(name)"
              @click="toggleIn(filters.character, name)"
            >
              <span>{{ characterLabel(name) }}<em>{{ characterCounts.get(name) ?? 0 }}</em></span>
            </button>
          </div>
        </div>

        <div class="sb__field">
          <span>{{ m.assets.importer.source }}</span>
          <div class="sb__chips">
            <button
              v-for="source in ASSET_SOURCES"
              :key="source"
              class="tchip"
              type="button"
              :class="{ 'is-on': filters.source.includes(source), 'is-zero': !sourceCounts.get(source) }"
              :aria-pressed="filters.source.includes(source)"
              @click="toggleIn(filters.source, source)"
            >
              <span>{{ m.assets.sources[source] }}<em>{{ sourceCounts.get(source) ?? 0 }}</em></span>
            </button>
          </div>
        </div>

        <div class="sb__field">
          <span>{{ t.rating }}</span>
          <div class="sb__chips" role="radiogroup" :aria-label="t.rating">
            <button v-for="n in RATINGS" :key="n" class="tchip" type="button" role="radio" :class="{ 'is-on': filters.rating === n }" :aria-checked="filters.rating === n" @click="filters.rating = n">
              <span>{{ n ? `${n}+` : t.ratingAny }}</span>
            </button>
            <button class="tchip" type="button" :class="{ 'is-on': filters.fav }" :aria-pressed="filters.fav" @click="filters.fav = !filters.fav">
              <span>
                <svg viewBox="0 0 14 14" width="12" height="12" :fill="filters.fav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                  <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
                </svg>
                {{ m.assets.favOnly }}
              </span>
            </button>
          </div>
        </div>
      </section>
    </aside>

    <!-- 中：可選的圖 -->
    <div class="sb__main">
      <div class="sb__toolbar">
        <p>{{ t.shown(shown.length, pool.length) }}</p>
        <button class="btn" type="button" :disabled="!pickable" @click="selectShown"><span>{{ t.selectShown(pickable) }}</span></button>
        <button class="btn" type="button" :disabled="!picked.length" @click="clearPicked"><span>{{ t.clear }}</span></button>
      </div>

      <div ref="scroller" class="sb__grid" @scroll.passive="top = scroller?.scrollTop ?? 0">
        <div ref="wall" class="sb__wall" :style="{ height: layout.height + 'px' }">
          <div
            v-for="{ art: asset, x, y, w, h } in cells"
            :key="asset.id"
            class="otile sbtile"
            :class="{ 'is-picked': pickedSet.has(asset.id), 'is-val': valSet.has(asset.id), 'is-locked': !hasCaption(asset) }"
            :style="{ left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }"
          >
            <button
              class="otile__open"
              type="button"
              :aria-label="asset.file"
              :aria-pressed="pickedSet.has(asset.id)"
              :disabled="!hasCaption(asset)"
              :title="hasCaption(asset) ? asset.file : t.noCaption"
              @click="toggle(asset)"
            >
              <AssetThumbnail :image="asset" />
            </button>
            <span class="ttile__source" :class="`is-${asset.source}`">{{ m.assets.sources[asset.source] }}</span>
            <span v-if="!hasCaption(asset)" class="sbtile__lock">{{ m.assets.ready.noCaption }}</span>
            <span v-if="pickedSet.has(asset.id)" class="sbtile__tick">
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 7.500 5.500 11 12 3.500" /></svg>
            </span>
            <!-- 選了之後才出現：這張分到訓練集還是驗證集 -->
            <button
              v-if="pickedSet.has(asset.id)"
              class="sbtile__val"
              type="button"
              :aria-pressed="valSet.has(asset.id)"
              :title="t.asValidation"
              @click="toggleIn(validation, asset.id)"
            >
              {{ valSet.has(asset.id) ? m.assets.ready.validation : t.asValidation }}
            </button>
          </div>
        </div>

        <!-- 完全沒有可選的圖：先去核准素材；有圖但都被篩掉：清除搜尋與篩選 -->
        <EmptyState v-if="!pool.length" class="sb__empty" :title="et.snapshotPool.title" :hint="et.snapshotPool.hint" />
        <EmptyState v-else-if="!shown.length" class="sb__empty" :title="t.empty">
          <button class="btn" type="button" @click="clearFilters"><span>{{ et.clearFilters }}</span></button>
        </EmptyState>
      </div>
    </div>

    <!-- 右：這次選了什麼 -->
    <aside class="sb__summary">
      <p class="sb__big">
        <span>{{ t.selected }}</span>
        <b>{{ picked.length }}</b>
        <small>{{ m.lora.bench.trainVal(counts.train, counts.val) }}</small>
      </p>

      <!-- 窄視窗才出現：展開抽樣次數與快照名稱（寬視窗兩者一直顯示） -->
      <button class="tchip sb__moretoggle" type="button" :class="{ 'is-on': moreOpen }" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
        <span>{{ t.repeats }}・{{ t.name }}</span>
      </button>
      <div class="sb__more" :class="{ 'is-open': moreOpen }">
        <div class="sb__field">
          <span>{{ t.repeats }}<small>{{ t.repeatsHint }}</small></span>
          <div class="sb__repeats">
            <label v-for="item in bySource" :key="item.source" :class="{ 'is-empty': !item.count }">
              <em>{{ m.assets.sources[item.source] }} · {{ item.count }}</em>
              <input v-model.number="form.repeats[item.source]" type="number" min="1" max="100" step="1" />
            </label>
          </div>
        </div>

        <label class="sb__field">
          <span>{{ t.name }}<small>{{ t.nameHint }}</small></span>
          <input v-model="form.name" type="text" maxlength="60" spellcheck="false" />
        </label>
      </div>

      <div v-if="picked.length" class="sb__checks" :class="{ 'is-blocked': blocked }">
        <h4>
          {{ m.lora.bench.checks }}
          <span v-if="check.pairCount">{{ m.lora.bench.nearDupes(check.pairCount) }}</span>
          <span v-if="check.lowRes.length">{{ m.lora.bench.lowRes(check.lowRes.length) }}</span>
        </h4>
        <div v-if="pages > 1" class="sb__pages">
          <button type="button" :disabled="!page" :aria-label="t.prevPage" @click="page--">‹</button>
          {{ page + 1 }} / {{ pages }}
          <button type="button" :disabled="page + 1 >= pages" :aria-label="t.nextPage" @click="page++">›</button>
        </div>
        <p v-if="!check.pairCount && !check.lowRes.length" class="sb__clean">{{ m.lora.bench.clean }}</p>
        <ul v-else>
          <li v-for="pair in check.pairs" :key="pair.a.id + '/' + pair.b.id">
            <code>{{ pair.a.file }}</code>
            <code>≈ {{ pair.b.file }}</code>
            <em>{{ m.lora.bench.distance(pair.distance) }}</em>
            <b v-if="pair.crossSplit">{{ m.lora.bench.crossSplit }}</b>
          </li>
          <li v-for="asset in lowRes" :key="asset.id">
            <code>{{ asset.file }}</code>
            <em>{{ asset.width }} × {{ asset.height }}</em>
          </li>
        </ul>
        <p v-if="blocked" class="sb__blocked">{{ m.lora.bench.blocked }}</p>
      </div>

      <ul v-if="missing.length" class="sb__missing">
        <li v-for="item in missing" :key="item">{{ item }}</li>
      </ul>

      <p v-if="error" class="sb__blocked" role="alert">{{ error }}</p>
      <div class="sb__btns">
        <button class="btn" type="button" :disabled="saving" @click="cancel"><span>{{ m.lora.edit.cancel }}</span></button>
        <button class="btn btn--solid" type="button" :disabled="saving || missing.length > 0 || blocked" @click="create"><span>{{ m.lora.bench.create }}</span></button>
      </div>
    </aside>
  </dialog>
</template>

<style>
.sb {
  position: fixed;
  inset: var(--bar-h) 0 0;
  margin: 0;
  padding: 0;
  border: 0;
  width: 100%;
  height: calc(100dvh - var(--bar-h));
  max-width: none;
  max-height: none;
  color: var(--text);
  grid-template-columns: 300px minmax(0, 1fr) 328px;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--bg-raise);
}
.sb[open] { display: grid }

.sb__head {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px var(--gutter);
  border-bottom: 1px solid var(--line-strong);
  background: var(--card);
}

.sb__head > div {
  flex: 1;
  min-width: 0;
}

.sb__head h2 {
  font-size: 20px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.sb__head p {
  font-size: 12.5px;
  color: var(--text-2);
}

.sb__head button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.sb__head button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

/* ---------- 左：訓練對象與篩選 ---------- */
.sb__side,
.sb__summary {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  padding: 18px 20px 28px;
  overflow-y: auto;
  background: var(--card);
}

.sb__side {
  padding-left: var(--gutter);
  border-right: 1px solid var(--line);
}

.sb__side section {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.sb__side section + section {
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.sb__side h3 {
  font-size: 15px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.sb__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.sb__field > span:first-child {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.sb__field small {
  font-size: 11px;
  color: var(--text-3);
}

.sb__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.sb__quick {
  padding-left: 0;
}

.sb input[type='text'],
.sb input[type='number'] {
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card-hover);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.sb input[type='text']:focus,
.sb input[type='number']:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.sb__search {
  flex: none;
  max-width: none;
  height: 36px;
  margin-left: 3px;
}

/* ---------- 中：可選的圖 ---------- */
.sb__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.sb__toolbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--line);
}

.sb__toolbar p {
  margin-right: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--text-2);
}

.sb__grid {
  flex: 1;
  min-height: 0;
  padding: 16px 20px 40px;
  overflow-y: auto;
  overflow-anchor: none;
  scrollbar-gutter: stable;
}
.sb__wall { position: relative; transition-property: none }
.sb__wall > .sbtile { position: absolute; transition-property: outline-width }
.sbtile .otile__open img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: filter .2s;
}
.sb__pages { display: flex; gap: 10px; align-items: center; font-size: 13px }
.sb__pages button { width: 28px; border: 1px solid var(--line); font-size: 18px }

/* 還沒選的圖稍微退後，選了才亮起來 */
.sbtile .otile__open :is(i, img) {
  filter: saturate(0.75) brightness(0.86);
}

.sbtile:hover .otile__open :is(i, img),
.sbtile.is-picked .otile__open :is(i, img) {
  filter: none;
}

.sbtile.is-picked {
  z-index: 1;
  outline: 3px solid var(--accent);
}

.sbtile.is-picked.is-val {
  outline-color: var(--warn);
}

.sbtile.is-locked .otile__open {
  cursor: not-allowed;
}

.sbtile.is-locked .otile__open :is(i, img) {
  filter: grayscale(0.9) brightness(0.5);
  scale: 1 !important;
}

.sbtile__lock {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 2px 8px;
  font-size: 11.5px;
  text-align: center;
  color: #1c1300;
  background: #f2b84b;
  pointer-events: none;
}

.sbtile__tick {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  color: var(--on-accent);
  background: var(--accent);
  pointer-events: none;
}

.sbtile.is-val .sbtile__tick {
  color: #1c1300;
  background: #f2b84b;
}

.sbtile__val {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: 0 9px;
  font-size: 11.5px;
  line-height: 22px;
  color: #fff;
  background: rgba(8, 8, 12, 0.66);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.sbtile__val:hover {
  background: rgba(8, 8, 12, 0.9);
}

.sbtile__val[aria-pressed='true'] {
  font-weight: 700;
  color: #1c1300;
  background: #f2b84b;
}


/* ---------- 右：摘要 ---------- */
.sb__summary {
  padding-right: var(--gutter);
  /* 底部的留白由釘住的按鈕列負責 */
  padding-bottom: 0;
  border-left: 1px solid var(--line-strong);
}

.sb__big {
  display: flex;
  flex-direction: column;
}

.sb__big span {
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--text-3);
}

.sb__big b {
  font-family: var(--font-display);
  font-size: 54px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}

.sb__big small {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-2);
}

.sb__repeats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.sb__repeats label {
  position: relative;
  transition: opacity 0.2s;
}

.sb__repeats label.is-empty {
  opacity: 0.45;
}

.sb__repeats em {
  position: absolute;
  top: 3px;
  left: 10px;
  z-index: 1;
  font-size: 10.5px;
  font-style: normal;
  color: var(--text-3);
  pointer-events: none;
}

.sb__repeats input {
  min-height: 46px !important;
  padding-top: 18px !important;
  font-family: var(--font-display) !important;
  font-size: 15px !important;
  font-weight: 600;
}

.sb__checks {
  padding: 10px 12px 11px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.sb__checks.is-blocked {
  border-color: var(--bad);
}

.sb__checks h4 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 0 0 6px;
  font-size: 13px;
}

.sb__checks h4 span {
  padding: 0 7px;
  border: 1px solid color-mix(in srgb, var(--warn) 60%, transparent);
  font-size: 11.5px;
  font-weight: 400;
  line-height: 17px;
  color: var(--warn);
}

.sb__clean {
  font-size: 12.5px;
  color: var(--ok);
}

.sb__checks ul {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sb__checks li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-size: 12px;
}

.sb__checks code {
  flex: 1 1 100%;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sb__checks li em {
  font-style: normal;
  color: var(--text-3);
}

.sb__checks li b {
  padding: 0 7px;
  font-size: 11px;
  line-height: 17px;
  color: #fff;
  background: var(--bad);
}

.sb__blocked {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--bad);
}

.sb__missing {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sb__missing li {
  padding: 6px 10px;
  border-left: 2px solid var(--warn);
  font-size: 12.5px;
  color: var(--warn);
  background: color-mix(in srgb, var(--warn) 9%, transparent);
}

/* 按鈕釘在摘要欄底部：視窗比較矮、上面的內容要捲動時，「建立快照」還是一直看得到 */
.sb__btns {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  /* 按鈕文字較長的語言（例如日文）放不下一列時，主要按鈕換到下一列，不超出欄寬 */
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
  padding: 10px 0 20px 4px;
  background: var(--card);
}

/* 寬視窗：抽樣次數與快照名稱直接排在摘要欄裡 */
.sb__more {
  display: contents;
}

.sb__moretoggle {
  display: none;
}

/* 視窗比較矮（筆電、放大顯示比例）：數字與間距收一點，少捲一些 */
@media (max-height: 720px) {
  .sb__head {
    padding-top: 12px;
    padding-bottom: 12px;
  }

  .sb__summary {
    gap: 10px;
    padding-top: 12px;
  }

  .sb__big b {
    font-size: 38px;
  }
}

.sb__btns .btn {
  height: 40px;
}

.sb__btns .btn--solid {
  flex: 1;
  font-size: 14.5px;
}

.sb__btns .btn--solid span {
  justify-content: center;
}

/* 窄視窗：右欄放不下，摘要改成底部的一條。已選張數、缺的項目與「建立快照」一直看得到，選圖區保有大部分高度 */
@media (max-width: 1100px) {
  .sb {
    grid-template-columns: 260px minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  .sb__summary {
    grid-column: 1 / -1;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    max-height: 46vh;
    padding: 10px var(--gutter) 12px;
    border-left: 0;
    border-top: 1px solid var(--line-strong);
  }

  .sb__big {
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
  }

  .sb__big b {
    font-size: 30px;
  }

  .sb__big small {
    margin-top: 0;
  }

  /* 抽樣次數與快照名稱收起來，按了才展開成一整列 */
  .sb__moretoggle {
    display: inline-flex;
  }

  .sb__more {
    display: none;
  }

  .sb__more.is-open {
    order: 9;
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 18px;
  }

  .sb__more > .sb__field {
    flex: 0 1 auto;
  }

  .sb__more > label.sb__field {
    flex: 0 1 220px;
  }

  .sb__summary .sb__repeats {
    grid-template-columns: repeat(4, minmax(78px, 96px));
  }

  /* 重複與低解析度的清單可能很長，自己捲，不把按鈕擠出畫面 */
  .sb__summary .sb__checks {
    flex: 1 1 100%;
    max-height: 96px;
    overflow-y: auto;
  }

  .sb__summary .sb__missing {
    flex: 1 1 260px;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
  }

  .sb__summary .sb__missing li {
    margin: 0;
  }

  .sb__summary > .sb__blocked {
    flex: 1 1 100%;
  }

  .sb__summary .sb__btns {
    position: static;
    flex: 0 0 auto;
    margin: 0 0 0 auto;
    padding: 0;
    background: none;
  }

  /* 資料檢查排在按鈕後面的整列，不把按鈕擠到下一行 */
  .sb__summary .sb__checks {
    order: 8;
  }

  .sb__summary .sb__btns .btn--solid {
    flex: none;
    min-width: 150px;
  }
}
</style>
