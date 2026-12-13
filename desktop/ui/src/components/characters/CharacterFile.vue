<script setup lang="ts">
import { fieldDraft } from '../../shared/fieldDraft'
import {live,act} from '../../data/workstation'
import {photo,row,appearanceMap,imageUrl} from '../../data/production'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import CharacterWorks from './CharacterWorks.vue'
import PortraitFramer from './PortraitFramer.vue'
import SlantText from './SlantText.vue'
import UiSelect from '../../shared/components/UiSelect.vue'
import CharacterAutofill, { type CharacterProfile, type FillMode } from './CharacterAutofill.vue'
import CharacterTestTab from './CharacterTestTab.vue'
import { text as imageText } from '../../i18n/sections/imageStatus'
import { text as testText } from '../../i18n/sections/charTest'
import type { TestField } from '../../data/characterTest'
import { APPEARANCE_KEYS, selectedOutfit, useCharactersStore, type AppearanceKey, type Character, type PortraitFocus } from '../../data/charactersStore'
import CharacterLoraStack from './CharacterLoraStack.vue'
import { text } from '../../i18n/sections/characters'
import { isUnsaved, portraitBack, portraitEdge, portraitFit, SKEW_TAN, useCharacterStats, type JumpTarget, type Shape } from './shared'

const props = defineProps<{
  character: Character
  /** 掛上來的時候立繪還在從陣容飛過來 */
  flying: boolean
}>()

const emit = defineEmits<{
  notify: [text: string]
  jump: [to: JumpTarget]
  remove: []
}>()

const t = text
const { state, toggleFavorite } = useCharactersStore()
type Tab = 'settings' | 'works' | 'test'
/** 作品格：多人場景產出的歸屬，不是角色，只看作品分頁 */
const isWork = computed(() => !!props.character.work)
const tab = ref<Tab>(props.character.work ? 'works' : 'settings')
const works = ref<InstanceType<typeof CharacterWorks>>()
/** 分頁：基本設定、角色作品、試產對照（新角色要先存檔才能試產） */
const tabs = computed<{ key: Tab; label: string; disabled?: boolean }[]>(() => isWork.value ? [{ key: 'works', label: t.value.file.works }] : [
  { key: 'settings', label: t.value.file.sections.basic },
  { key: 'works', label: t.value.file.works },
  { key: 'test', label: testText.value.tab, disabled: isNew.value },
])
function changeTab(e: KeyboardEvent) {
  const open = tabs.value.filter((x) => !x.disabled)
  const at = open.findIndex((x) => x.key === tab.value)
  tab.value = open[(at + (e.key === 'ArrowLeft' ? open.length - 1 : 1)) % open.length].key
  ;(e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>('[data-tab="' + tab.value + '"]')?.focus()
}
/** 試產對照打開過就保持掛載，切回來時勾選與疑點還在 */
const testVisited = ref(false)
watch(tab, (key) => { if (key === 'test') testVisited.value = true })
const { statsOf } = useCharacterStats()

// 只在掛上來的那一刻決定：立繪還在飛的話，右側晚一點再浮上來。之後不能再變，否則動畫會重跑。
const riseDelay = props.flying ? 'var(--dur-base)' : '0s'

const isNew = computed(() => isUnsaved(props.character))

/* ---------- 草稿：編輯的是副本，按儲存才寫回角色 ---------- */
const snapshot = (c: Character) => ({
  game: c.game,
  name: c.name,
  trigger: c.trigger,
  tags: [...c.tags],
  corePrompt: c.corePrompt,
  outfitPresets: {
    selected: c.outfitPresets?.selected ?? '',
    options: (c.outfitPresets?.options ?? []).map(option => ({ ...option })),
  },
  negative: c.negative,
  kreaLoras: (c.kreaLoras ?? []).map(lora => ({ ...lora, enabled: lora.enabled !== false })),
  appearance: { ...c.appearance },
  source: c.source,
  hue: c.hue,
  art: c.art,
  portraitRatio: c.portraitRatio,
  portraitFocus: c.portraitFocus ? { ...c.portraitFocus } : undefined,
})

const draft = reactive(snapshot(props.character))
const outfit = computed(() => selectedOutfit(draft.outfitPresets))
const outfitChoices = computed(() => [
  { value: '', label: t.value.file.outfits.none },
  ...draft.outfitPresets.options.map(option => ({ value: option.id, label: option.name || t.value.file.outfits.name })),
])
const invalidOutfit = computed(() => draft.outfitPresets.options.find(option => !option.name.trim() || !option.prompt.trim()))
function addOutfit() {
  const id = crypto.randomUUID()
  draft.outfitPresets.options.push({ id, name: '', prompt: '' })
  draft.outfitPresets.selected = id
  nextTick(() => panel.value?.querySelector<HTMLInputElement>('[data-field="outfitName"]')?.focus())
}
function removeOutfit() {
  draft.outfitPresets.options = draft.outfitPresets.options.filter(option => option.id !== draft.outfitPresets.selected)
  draft.outfitPresets.selected = ''
}
// 試產與比對都以目前草稿選到的造型作為服裝欄位。
const testDraft = computed(() => outfit.value
  ? { ...draft, appearance: { ...draft.appearance, outfit: outfit.value.prompt } } : draft)
const dirty = computed(() => JSON.stringify(draft) !== JSON.stringify(snapshot(props.character)))
const roleFields=fieldDraft()
const missingPortrait = computed(() => {
  const id = live && row(props.character.id)?.data.portraitId
  if (!id) return false
  const image = row(id)
  return image?.kind !== 'image' || image.character !== props.character.id
})
function portraitBaseline() {
  const data = row(props.character.id)?.data
  return { portraitId: data?.portraitId ?? null, portraitFocus: data?.portraitFocus ?? null }
}
function choosePortrait() {
  tab.value = 'works'
  void nextTick(() => works.value?.focusFirst())
}
function rolePayload(form:ReturnType<typeof snapshot>) {
  const details=Object.fromEntries(Object.entries(appearanceMap).map(([k,v])=>[v,form.appearance[k as AppearanceKey]]))
  const generationLoras={...row(props.character.id)?.data.generationLoras}
  if (form.kreaLoras.length) generationLoras['krea2-turbo']=form.kreaLoras
  else delete generationLoras['krea2-turbo']
  return {...details, generationLoras, game:form.game.trim(),name:form.name.trim(),trigger:form.trigger.trim(),
    tags:form.tags,core:form.corePrompt,negative:form.negative,source:form.source,outfitPresets:form.outfitPresets}
}
function updateRoleBaseline(reset=false) {
  roleFields.update(rolePayload(draft), rolePayload(snapshot(props.character)),row(props.character.id)?.data||{},reset)
}
updateRoleBaseline(true)
watch(() => snapshot(props.character), (fresh, before) => {
  updateRoleBaseline()
  for (const k of Object.keys(fresh) as (keyof typeof fresh)[]) {
    if (k === 'appearance') {
      for (const key of APPEARANCE_KEYS) if (draft.appearance[key]===before.appearance[key]) draft.appearance[key]=fresh.appearance[key]
    } else if (JSON.stringify(draft[k])===JSON.stringify(before[k])) Object.assign(draft,{[k]:fresh[k]})
  }
})
const filled = computed(() => APPEARANCE_KEYS.filter((key) => draft.appearance[key].trim()).length)

/* ---------- 必填與儲存 ---------- */
const REQUIRED = ['game', 'name', 'trigger'] as const
type RequiredKey = (typeof REQUIRED)[number]

/** 按過儲存之後才開始標出問題，一打開就滿版紅字太吵 */
const tried = ref(false)
const missing = computed(() => REQUIRED.filter((key) => !draft[key].trim()))
// Trigger 是和 LoRA、資料集對起來的依據，不能和別的角色重複
const triggerTaken = computed(() => {
  const trigger = draft.trigger.trim()
  return !!trigger && state.characters.some((c) => c.id !== props.character.id && c.trigger === trigger)
})

function problem(key: RequiredKey) {
  if (!tried.value) return ''
  if (missing.value.includes(key)) return t.value.file.required
  return key === 'trigger' && triggerTaken.value ? t.value.file.save.triggerTaken : ''
}

const panel = ref<HTMLElement>()
const focusField = (key: RequiredKey, preventScroll = false) => panel.value?.querySelector<HTMLElement>(`[data-field="${key}"]`)?.focus({ preventScroll })

async function save() {
  if (!dirty.value) return
  tried.value = true
  const first = missing.value[0] ?? (triggerTaken.value ? 'trigger' : null)
  if (first) {
    tab.value = 'settings'
    await nextTick()
    return focusField(first)
  }
  if (invalidOutfit.value) {
    draft.outfitPresets.selected = invalidOutfit.value.id
    tab.value = 'settings'
    await nextTick()
    panel.value?.querySelector<HTMLElement>(invalidOutfit.value.name.trim()
      ? '[data-outfit-prompt] [contenteditable]' : '[data-field="outfitName"]')?.focus()
    return
  }

  const created = isNew.value
  const c = props.character
  let savedId=c.id
  if(live){
    const payload=rolePayload(draft)
    const {fields,expectedFields}=roleFields.patch(payload)
    savedId=await act('character',created ? {...payload,favorite:c.favorite,updatedAt:Date.now()}
      : {id:c.id,...fields,expectedFields,updatedAt:Date.now()})
  }
  c.game = draft.game.trim()
  c.name = draft.name.trim()
  c.trigger = draft.trigger.trim()
  c.tags = [...draft.tags]
  c.corePrompt = draft.corePrompt.trim()
  c.outfitPresets = { selected: draft.outfitPresets.selected, options: draft.outfitPresets.options.map(option => ({ ...option })) }
  c.negative = draft.negative.trim()
  c.appearance = Object.fromEntries(APPEARANCE_KEYS.map((key) => [key, draft.appearance[key].trim()])) as Record<AppearanceKey, string>
  c.kreaLoras = draft.kreaLoras.map(lora => ({ ...lora }))
  c.source = draft.source.trim()
  c.hue = draft.hue
  c.art = draft.art
  c.portraitRatio = draft.portraitRatio
  c.portraitFocus = draft.portraitFocus ? { ...draft.portraitFocus } : undefined
  c.updatedAt = Date.now()
  if(live && savedId!==c.id){c.id=savedId;location.hash="#/characters/"+savedId}
  if(live)window.dispatchEvent(new Event("studio-refresh"))
  revert()
  emit('notify', created ? t.value.file.save.created : t.value.file.save.saved)
}

function revert() {
  Object.assign(draft, snapshot(props.character))
  updateRoleBaseline(true)
  tagInput.value = ''
  tried.value = false
}

const saveState = computed(() => {
  const f = t.value.file
  if (tried.value && missing.value.length) return { kind: 'bad', text: f.save.missing(missing.value.map((key) => f.fields[key])) }
  if (tried.value && triggerTaken.value) return { kind: 'bad', text: f.save.triggerTaken }
  if (tried.value && invalidOutfit.value) return { kind: 'bad', text: f.outfits.required }
  if (dirty.value) return { kind: 'dirty', text: f.save.dirty }
  return { kind: 'idle', text: isNew.value ? f.save.unsaved : f.save.updated(day(props.character.updatedAt)) }
})

function day(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

/* ---------- 標籤 ---------- */
const tagInput = ref('')
const games = computed(() => [...new Set(state.characters.map((c) => c.game).filter(Boolean))])

/** 其他角色用過、這個角色還沒有的標籤；輸入框有字時只留符合的 */
const suggestions = computed(() => {
  const tally = new Map<string, number>()
  for (const c of state.characters) for (const tag of c.tags) tally.set(tag, (tally.get(tag) ?? 0) + 1)
  const q = tagInput.value.trim().toLowerCase()
  return [...tally]
    .filter(([tag]) => !draft.tags.includes(tag) && (!q || tag.toLowerCase().includes(q)))
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }))
})

function addTag(raw: string) {
  const tag = raw.replace(/[,，]/g, '').trim()
  if (tag && !draft.tags.includes(tag)) draft.tags.push(tag)
  tagInput.value = ''
}

function removeTag(tag: string) {
  draft.tags = draft.tags.filter((item) => item !== tag)
}

function onTagKey(e: KeyboardEvent) {
  // 注音、拼音選字時的 Enter 不算
  if (e.isComposing) return
  if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
    e.preventDefault()
    addTag(tagInput.value)
  } else if (e.key === 'Backspace' && !tagInput.value && draft.tags.length) {
    draft.tags.pop()
  }
}

/* ---------- AI 填寫：助手依角色圖整理的內容填進草稿，仍要按儲存角色 ---------- */
const autofilling = ref(false)
function applyProfile(result: CharacterProfile, form: { game: string; name: string; mode: FillMode }) {
  const fills = (current: string) => form.mode === 'all' || !current.trim()
  if (form.game && fills(draft.game)) draft.game = form.game
  if (form.name && fills(draft.name)) draft.name = form.name
  if (result.trigger && fills(draft.trigger)) draft.trigger = result.trigger
  for (const tag of result.tags) if (!draft.tags.includes(tag)) draft.tags.push(tag)
  if (result.core && fills(draft.corePrompt)) draft.corePrompt = result.core
  if (result.negative && fills(draft.negative)) draft.negative = result.negative
  for (const key of APPEARANCE_KEYS) {
    const value = result.appearance[key]
    if (value && fills(draft.appearance[key])) draft.appearance[key] = value
  }
  autofilling.value = false
  tab.value = 'settings'
  emit('notify', t.value.autofill.applied)
}

/* ---------- 試產對照：勾選的修改建議套到草稿，仍要按儲存角色 ---------- */
function applyTestFixes(changes: { field: TestField; value: string }[]) {
  for (const { field, value } of changes) {
    if (field === 'core') draft.corePrompt = value
    else if (field === 'negative') draft.negative = value
    else if (field === 'outfit' && outfit.value) outfit.value.prompt = value
    else if ((APPEARANCE_KEYS as readonly string[]).includes(field)) draft.appearance[field as AppearanceKey] = value
  }
}

/* ---------- 立繪：選圖後先選顯示範圍；既有角色立即寫入，之後不會被新圖換掉 ---------- */
interface Framing {
  id?: string
  src?: string
  hue: number
  art: number
  ratio: number
  focus?: PortraitFocus
  stageRatio: number
  /** 換一張新圖，或只是調整目前這張 */
  replace: boolean
  expectedFields: ReturnType<typeof portraitBaseline>
}
const framing = ref<Framing>()

function stageRatio() {
  const rect = canvas.value?.getBoundingClientRect()
  return rect && rect.height ? rect.width / rect.height : 0.8
}

function setPortrait(image: { id: string; hue: number; art: number; width: number; height: number }) {
  framing.value = {
    id: image.id,
    src: live ? imageUrl(image.id) : undefined,
    hue: image.hue,
    art: image.art,
    ratio: image.width && image.height ? image.width / image.height : 1,
    focus: image.art === draft.art ? draft.portraitFocus : undefined,
    stageRatio: stageRatio(),
    replace: true,
    expectedFields: portraitBaseline(),
  }
}

function adjustPortrait() {
  framing.value = {
    src: live ? photo(draft.art) : undefined,
    hue: draft.hue,
    art: draft.art,
    ratio: draft.portraitRatio ?? 1,
    focus: draft.portraitFocus,
    stageRatio: stageRatio(),
    replace: false,
    expectedFields: portraitBaseline(),
  }
}

async function applyPortrait(focus: PortraitFocus) {
  const f = framing.value
  framing.value = undefined
  if (!f) return
  const c = props.character
  if (live && !isNew.value) {
    const portraitId = f.id ?? decodeURIComponent(photo(f.art)?.split('/').pop() ?? '')
    try {
      await act('character', { id: c.id, portraitId, portraitFocus: focus, expectedFields: f.expectedFields })
    } catch (error) {
      return emit('notify', String(error))
    }
    if (c.id !== props.character.id) return
  }
  const next = { hue: f.hue, art: f.art, portraitRatio: f.ratio }
  Object.assign(draft, next, { portraitFocus: { ...focus } })
  if (!isNew.value) Object.assign(props.character, next, { portraitFocus: { ...focus } })
  if (f.replace && !isWork.value) tab.value = 'settings'
  emit('notify', t.value.file.viewer.portraitSet)
}

/* ---------- 捷徑 ---------- */
const stats = computed(() => statsOf(props.character))
const jumps = computed(() => isWork.value ? [] : [
  { key: 'assets' as const, count: stats.value.assets },
  { key: 'lora' as const, count: stats.value.versions },
  { key: 'train' as const, count: stats.value.snapshots },
])

/* ---------- 更多（⋯）：原生 Popover，Esc 與點外面關閉由瀏覽器處理，頁面的 Esc 會讓給它 ---------- */
const moreId = useId()
const moreButton = ref<HTMLButtonElement>()
const moreMenu = ref<HTMLElement>()
const menuItems = () => [...(moreMenu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]

/** 展開前定位：貼在按鈕下方、右緣對齊按鈕（按鈕在頁首最右側，往左展開才不會超出畫面） */
function onMoreBeforeToggle(e: Event) {
  const menu = moreMenu.value
  const anchor = moreButton.value?.getBoundingClientRect()
  if ((e as ToggleEvent).newState !== 'open' || !menu || !anchor) return
  menu.style.top = `${Math.round(anchor.bottom + 6)}px`
  menu.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - anchor.right))}px`
}

/** 展開後焦點放到第一項，方向鍵可以直接選 */
function onMoreToggle(e: Event) {
  if ((e as ToggleEvent).newState === 'open') menuItems()[0]?.focus()
}

function onMoreKey(e: KeyboardEvent) {
  const items = menuItems()
  const at = items.indexOf(document.activeElement as HTMLButtonElement)
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key]
  if (next === undefined || !items.length) return
  e.preventDefault()
  items[(next + items.length) % items.length].focus()
}

/** Tab 離開選單就收起 */
function onMoreFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (to && !moreMenu.value?.contains(to) && to !== moreButton.value) closeMore()
}

function closeMore() {
  if (moreMenu.value?.matches(':popover-open')) moreMenu.value.hidePopover()
}

function removeFromMenu() {
  closeMore()
  emit('remove')
}

/* ---------- 給外層用 ---------- */
const canvas = ref<HTMLElement>()

/** 立繪欄目前在畫面上的形狀（轉場的終點／起點）：左側貼齊、右緣是斜的 */
function measure(): Shape | null {
  const el = canvas.value
  if (!el) return null
  const r = el.getBoundingClientRect()
  const lean = r.height * SKEW_TAN
  return {
    quad: [
      [r.left, r.top],
      [r.right, r.top],
      [r.right - lean, r.bottom],
      [r.left, r.bottom],
    ],
    art: { left: r.left, top: r.top, width: r.width, height: r.height },
  }
}

/** Esc：標籤輸入框裡有字就先清掉；有清掉就回傳 true */
function dismiss() {
  if (works.value?.dismiss()) return true
  if (!tagInput.value) return false
  tagInput.value = ''
  return true
}

async function saveSelectionForGeneration() {
  if (!dirty.value) return
  const baseline = snapshot(props.character)
  baseline.outfitPresets.selected = draft.outfitPresets.selected
  if (JSON.stringify(baseline) === JSON.stringify(draft)) await save()
}
defineExpose({ dirty, measure, dismiss, saveSelectionForGeneration })

function onKeydown(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
  const key = e.key.toLowerCase()
  if (key !== 's' && key !== 'z') return
  // 被對話框蓋住時不處理
  if (document.querySelector('dialog:modal') || panel.value?.closest('[inert]')) return
  if (key === 's') {
    e.preventDefault()
    return void save()
  }
  // Ctrl+Z：游標在輸入框裡時交給瀏覽器逐字復原；不在輸入框時等同按「復原」，放棄所有未儲存的變更
  const target = e.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
  if (!dirty.value) return
  e.preventDefault()
  revert()
}

// 新角色：游標直接放在第一個必填欄。立繪還在飛的時候整個畫面不接受操作（也聚焦不了），等它到定位再放。
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  // 選單用固定座標定位，視窗大小改變就先收起
  window.addEventListener('resize', closeMore)
  if (isNew.value && !props.flying) focusField('game', true)
})

watch(
  () => props.flying,
  (flying) => {
    if (!flying && isNew.value) focusField('game', true)
  },
  { flush: 'post' },
)

/* ---------- 右側沿著立繪欄的斜邊排版 ---------- */
// 每一塊依它頂端離立繪欄頂端的高度往左退「高度 × tan(10°)」，左緣和斜邊保持同樣的距離。
// 捲動區本身再斜切 10 度（見 CSS），裡面的內容隨捲動一路貼著斜邊。
function lean() {
  const host = panel.value
  if (!host) return
  const top = host.getBoundingClientRect().top
  for (const el of host.querySelectorAll<HTMLElement>(':scope > .chrf__head, :scope > .chrf__tabs, :scope > .chrf__scroll')) {
    el.style.setProperty('--lean-at', `${Math.max(0, el.getBoundingClientRect().top - top) * SKEW_TAN}px`)
  }
  // 右下三角形從捲動區頂端開始斜，和捲動區的斜邊貼齊
  const scroll = [...host.querySelectorAll<HTMLElement>(':scope > .chrf__scroll')].find(el => el.offsetHeight)
  if (scroll) host.parentElement?.style.setProperty('--spill-top', `${Math.max(0, scroll.getBoundingClientRect().top - top)}px`)
}
let leanObserver: ResizeObserver | undefined
onMounted(() => {
  leanObserver = new ResizeObserver(() => lean())
  if (panel.value) {
    leanObserver.observe(panel.value)
    for (const el of panel.value.children) leanObserver.observe(el)
  }
  lean()
})
watch([tab, isNew], () => nextTick(lean))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', closeMore)
  leanObserver?.disconnect()
})
</script>

<!-- 第三層：角色檔案。左邊是立繪檢視，右邊是設定表單，底部固定一條儲存列。 -->
<template>
  <div class="chrf" :class="{ 'is-wide': tab === 'test' }" :style="{ '--chrf-delay': riseDelay }">
    <section class="chrf__stage" :aria-label="t.file.viewer.portrait">
      <div ref="canvas" class="chrf__canvas">
        <i class="chrf__back" :style="{ background: portraitBack(draft) }" />
        <span class="chrf__shot"><i class="pfit" :style="portraitFit(draft)" /></span>
      </div>
      <i class="chrf__edge" aria-hidden="true" />
      <div v-if="missingPortrait && tab !== 'test'" class="chrf__auto" role="status">
        <span>{{ draft.art ? imageText.auto : imageText.noPortrait }}</span>
        <button type="button" class="btn" @click="choosePortrait"><span>{{ imageText.reassign }}</span></button>
      </div>
      <button v-if="draft.art" type="button" class="btn chrf__framing" @click="adjustPortrait"><span>{{ t.file.viewer.adjust }}</span></button>
    </section>

    <!-- 右側沿斜邊排版後空出的右下三角形：放進立繪原圖最右側的那一條 -->
    <span class="chrf__spill" aria-hidden="true"><i :style="portraitEdge(draft)" /></span>

    <form ref="panel" class="chrf__panel" novalidate @submit.prevent="save">
      <!-- 捷徑：這個角色在其他功能裡的東西。新角色還沒有，先不顯示。 -->
      <header class="chrf__head">
        <div v-if="!isNew" class="chrf__jumps">
          <button v-for="item in jumps" :key="item.key" class="chrf__jump" type="button" @click="emit('jump', item.key)">
            <span>
              <b>{{ item.count }}</b>
              <span>
                <small>{{ t.file.jumps[item.key].label }}</small>
                <em>
                  {{ t.file.jumps[item.key].go }}
                  <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 6h7.5M6.5 2.5 10 6 6.5 9.5" /></svg>
                </em>
              </span>
            </span>
          </button>
        </div>

        <div class="chrf__acts">
          <!-- 儲存狀態、復原與儲存（Ctrl+Z／Ctrl+S） -->
          <div class="chrf__save" :class="`is-${saveState.kind}`">
            <div>
              <p class="chrf__state" role="status"><i />{{ saveState.text }}</p>
              <button class="btn" type="button" :disabled="!dirty" @click="revert"><span>{{ t.file.save.revert }}</span></button>
              <button class="btn btn--solid" type="submit" :disabled="!dirty"><span>{{ t.file.save.submit }}</span></button>
            </div>
          </div>
          <button
            v-if="!isNew"
            class="btn chrf__fav"
            type="button"
            :class="{ 'is-on': character.favorite }"
            :aria-pressed="character.favorite"
            :aria-label="character.favorite ? t.file.removeFav : t.file.addFav"
            :title="character.favorite ? t.file.removeFav : t.file.addFav"
            @click="toggleFavorite(character)"
          >
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" :fill="character.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
              </svg>
            </span>
          </button>
          <!-- 更多：刪除角色收在這裡，不和收藏、儲存並排。作品格沒有儲存需求，也從這裡刪 -->
          <template v-if="!isNew">
            <button ref="moreButton" class="btn chrf__more" type="button" :popovertarget="moreId" aria-haspopup="menu"
              :aria-label="t.file.more" :title="t.file.more">
              <span>
                <svg viewBox="0 0 14 14" width="13" height="13" fill="currentColor" aria-hidden="true">
                  <circle cx="2.5" cy="7" r="1.35" /><circle cx="7" cy="7" r="1.35" /><circle cx="11.5" cy="7" r="1.35" />
                </svg>
              </span>
            </button>
            <div :id="moreId" ref="moreMenu" class="chrf__menu" popover role="menu" :aria-label="t.file.more"
              @beforetoggle="onMoreBeforeToggle" @toggle="onMoreToggle" @keydown="onMoreKey" @focusout="onMoreFocusOut">
              <button class="is-danger" type="button" role="menuitem" @click="removeFromMenu">{{ t.file.delete }}</button>
            </div>
          </template>
        </div>
      </header>

      <div class="chrf__tabs" role="tablist" :aria-label="character.name || t.file.newTitle" @keydown.left.prevent="changeTab" @keydown.right.prevent="changeTab">
        <button v-for="item in tabs" :id="'chr-tab-'+item.key" :key="item.key" type="button" role="tab" :data-tab="item.key" :disabled="item.disabled"
          :title="item.disabled ? testText.needSave : undefined"
          :aria-controls="'chr-area-'+item.key" :aria-selected="tab === item.key" :tabindex="tab === item.key ? 0 : -1" @click="tab = item.key">
          {{ item.label }}
        </button>
      </div>
      <div v-show="tab === 'works'" id="chr-area-works" class="chrf__scroll" role="tabpanel" aria-labelledby="chr-tab-works">
        <CharacterWorks v-if="tab === 'works'" ref="works" :character="character" @portrait="setPortrait" @import="emit('jump','assets')" />
      </div>
      <div v-show="tab === 'test'" id="chr-area-test" class="chrf__scroll" role="tabpanel" aria-labelledby="chr-tab-test">
        <CharacterTestTab v-if="testVisited && !isNew" :character="character" :draft="testDraft" @apply="applyTestFixes" @notify="emit('notify', $event)" />
      </div>
      <div v-show="tab === 'settings'" id="chr-area-settings" class="chrf__scroll" role="tabpanel" aria-labelledby="chr-tab-settings">
        <!-- 基本設定 -->
        <section class="chrf__sec">
          <header class="chrf__h">
            <h3>{{ t.file.sections.basic }}</h3>
            <button type="button" class="btn chrf__autofill" @click="autofilling = true"><span>{{ t.autofill.open }}</span></button>
          </header>
          <div class="chrf__grid">
            <label class="chrf__field" :class="{ 'is-bad': problem('game') }">
              <span class="chrf__lbl">{{ t.file.fields.game }}<b>{{ t.file.required }}</b></span>
              <span class="chrf__box"><UiSelect v-model="draft.game" editable :options="games" :label="t.file.fields.game" :maxlength="60" data-field="game" aria-required="true" :aria-invalid="!!problem('game')" /></span>
              <small v-if="problem('game')" class="chrf__err">{{ problem('game') }}</small>
            </label>

            <label class="chrf__field" :class="{ 'is-bad': problem('name') }">
              <span class="chrf__lbl">{{ t.file.fields.name }}<b>{{ t.file.required }}</b></span>
              <span class="chrf__box"><input v-model="draft.name" data-field="name" type="text" maxlength="60" autocomplete="off" aria-required="true" :aria-invalid="!!problem('name')" /></span>
              <small v-if="problem('name')" class="chrf__err">{{ problem('name') }}</small>
            </label>

            <label class="chrf__field" :class="{ 'is-bad': problem('trigger') }">
              <span class="chrf__lbl">{{ t.file.fields.trigger }}<b>{{ t.file.required }}</b></span>
              <span class="chrf__box"><input v-model="draft.trigger" data-field="trigger" class="is-mono" type="text" maxlength="60" autocomplete="off" spellcheck="false" aria-required="true" :aria-invalid="!!problem('trigger')" /></span>
              <small v-if="problem('trigger')" class="chrf__err">{{ problem('trigger') }}</small>
            </label>

            <div class="chrf__field is-wide">
              <span id="chrf-tags-label" class="chrf__lbl">{{ t.file.fields.tags }}</span>
              <div class="chrf__tags" role="group" aria-labelledby="chrf-tags-label">
                <span v-for="tag in draft.tags" :key="tag" class="chrf__tag">
                  <span>
                    {{ tag }}
                    <button type="button" :aria-label="t.file.tagRemove(tag)" :title="t.file.tagRemove(tag)" @click="removeTag(tag)">
                      <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
                    </button>
                  </span>
                </span>
                <input v-model="tagInput" type="text" maxlength="20" autocomplete="off" :placeholder="t.file.tagAdd" :aria-label="t.file.tagAdd" @keydown="onTagKey" />
              </div>
              <p v-if="suggestions.length" class="chrf__suggest">
                <em>{{ t.file.tagExisting }}</em>
                <button v-for="item in suggestions" :key="item.tag" class="chip" type="button" @click="addTag(item.tag)">{{ item.tag }}<em>{{ item.count }}</em></button>
              </p>
            </div>

            <label class="chrf__field is-wide">
              <span class="chrf__lbl">{{ t.file.fields.corePrompt }}</span>
              <SlantText v-model="draft.corePrompt" mono :rows="3" :maxlength="1200" :aria-label="t.file.fields.corePrompt" />
            </label>

            <label class="chrf__field is-wide">
              <span class="chrf__lbl">{{ t.file.fields.negative }}</span>
              <SlantText v-model="draft.negative" mono :rows="2" :maxlength="800" :aria-label="t.file.fields.negative" />
            </label>
          </div>
        </section>

        <section class="chrf__sec">
          <header class="chrf__h">
            <h3>{{ t.file.outfits.title }}</h3>
            <button type="button" class="btn" @click="addOutfit"><span>{{ t.file.outfits.add }}</span></button>
          </header>
          <div class="chrf__grid">
            <div class="chrf__field">
              <span class="chrf__lbl">{{ t.file.outfits.selected }}</span>
              <UiSelect v-model="draft.outfitPresets.selected" :options="outfitChoices" :label="t.file.outfits.selected" />
            </div>
            <template v-if="outfit">
              <label class="chrf__field">
                <span class="chrf__lbl">{{ t.file.outfits.name }}</span>
                <span class="chrf__box"><input v-model="outfit.name" data-field="outfitName" maxlength="60" /></span>
              </label>
              <label class="chrf__field is-wide" data-outfit-prompt>
                <span class="chrf__lbl">{{ t.file.outfits.prompt }}</span>
                <SlantText v-model="outfit.prompt" :aria-label="t.file.outfits.prompt" :maxlength="600" mono />
              </label>
              <div><button type="button" class="btn" @click="removeOutfit"><span>{{ t.file.outfits.remove }}</span></button></div>
            </template>
          </div>
        </section>

        <CharacterLoraStack v-model="draft.kreaLoras" />

        <!-- 外觀細節 -->
        <section class="chrf__sec">
          <header class="chrf__h">
            <h3>{{ t.file.sections.appearance }}</h3>
            <em>{{ t.file.filled(filled, APPEARANCE_KEYS.length) }}</em>
          </header>
          <div class="chrf__grid">
            <label v-for="key in APPEARANCE_KEYS" :key="key" class="chrf__field" :class="`is-${key}`">
              <span class="chrf__lbl">{{ t.file.appearance[key] }}</span>
              <SlantText v-model="draft.appearance[key]" :rows="2" :maxlength="600" :aria-label="t.file.appearance[key]" />
            </label>
          </div>
        </section>

        <!-- 版權與來源 -->
        <section class="chrf__sec">
          <header class="chrf__h"><h3>{{ t.file.sections.source }}</h3></header>
          <label class="chrf__field">
            <SlantText v-model="draft.source" :rows="3" :maxlength="600" :placeholder="t.file.sourceHint" :aria-label="t.file.sections.source" />
          </label>
        </section>
      </div>

      <!-- 儲存列：有未儲存的變更時才亮起 -->
    </form>
      <CharacterAutofill
      v-if="autofilling"
      :game="draft.game"
      :name="draft.name"
      :current="{ trigger: draft.trigger, corePrompt: draft.corePrompt, negative: draft.negative, appearance: draft.appearance }"
      @apply="applyProfile"
      @close="autofilling = false"
    />
      <PortraitFramer
      v-if="framing"
      :src="framing.src"
      :hue="framing.hue"
      :art="framing.art"
      :ratio="framing.ratio"
      :focus="framing.focus"
      :stage-ratio="framing.stageRatio"
      :confirm-label="framing.replace ? t.file.viewer.setPortrait : t.file.viewer.apply"
      @confirm="applyPortrait"
      @cancel="framing = undefined"
    />
  </div>
</template>

<style>
.chrf {
  position: absolute;
  inset: 0;
  display: grid;
  /* 兩種寬度都寫成單一長度（不用 minmax），切到試產對照時欄寬才能補間 */
  grid-template-columns: max(340px, 38%) minmax(0, 1fr);
  transition: grid-template-columns var(--dur-move, 0.4s) var(--ease-out, ease);
  /* 立繪欄的斜邊會吃掉「高度 × tan(10°)」的寬度，右側用 cqh 跟著讓位 */
  container-type: size;
}

/* ---------- 左側：立繪檢視 ---------- */
.chrf__stage {
  position: relative;
  min-height: 0;
  container-type: size;
}

.chrf__canvas {
  --chrf-lean: 17.63cqh; /* 高度 × tan(10°) */
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: #fff;
  background: #0c0c10;
  /* 右緣往右傾斜 10 度，和陣容裡的立繪條同一個角度 */
  clip-path: polygon(0 0, 100% 0, calc(100% - var(--chrf-lean)) 100%, 0 100%);
}

/* 襯底：同一張圖放大模糊，素材比例和欄位不合時不會露出空白 */
.chrf__back {
  position: absolute;
  inset: -40px;
  filter: blur(30px) brightness(0.5) saturate(1.2);
}

/* 立繪：蓋滿整欄，依使用者選的位置擺放（見 style.css 的 .pfit） */
.chrf__shot {
  position: absolute;
  inset: 0;
  container-type: size;
}

.chrf__auto {
  position: absolute;
  top: 18px;
  left: 18px;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  max-width: calc(100% - 70px);
  padding: 9px 16px;
  color: white;
  background: rgb(10 10 14 / 0.8);
  border-left: 3px solid var(--accent);
  font-size: 13px;
}
.chrf__auto .btn { color: white; background: transparent; border-color: rgb(255 255 255 / 0.55) }
.chrf__auto .btn:is(:hover,:focus-visible) { background: var(--accent) }

/* 調整顯示範圍：立繪欄左下角 */
.chrf__framing {
  position: absolute;
  left: 18px;
  bottom: 18px;
  z-index: 2;
  color: #fff;
  background: rgb(10 10 14 / 0.55);
  border-color: rgb(255 255 255 / 0.45);
  opacity: 0.86;
  backdrop-filter: blur(6px);
}

.chrf__framing:is(:hover, :focus-visible) {
  opacity: 1;
}

/* 沿著斜邊的一條主色線 */
.chrf__edge {
  position: absolute;
  top: 0;
  /* 直接壓在立繪的斜邊上，不留縫 */
  right: -1px;
  bottom: 0;
  width: 2px;
  background: linear-gradient(var(--accent), color-mix(in srgb, var(--accent) 25%, transparent));
  transform: skewX(-10deg);
  transform-origin: top right;
  pointer-events: none;
  animation: chrf-edge 0.7s var(--ease-out) var(--chrf-delay, 0s) backwards;
}

@keyframes chrf-edge {
  from {
    scale: 1 0;
  }
}

/* 右側沿斜邊排版後空出的右下三角形，放立繪原圖最右側的一條 */
.chrf__spill {
  position: absolute;
  inset: 0;
  z-index: -1;
  /* 從捲動區頂端（--spill-top）開始、以 10 度往左下斜，和捲動區右緣的斜邊貼齊 */
  clip-path: polygon(100% var(--spill-top, 0px), 100% 100%, calc(100% - (100cqh - var(--spill-top, 0px)) * 0.1763) 100%);
  pointer-events: none;
  animation: chrf-spill var(--dur-move) var(--ease-out) var(--chrf-delay, 0s) backwards;
}

.chrf__spill > i {
  position: absolute;
  inset: 0;
}

@keyframes chrf-spill {
  from {
    opacity: 0;
  }
}

/* ---------- 右側：設定 ---------- */
.chrf__panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  /* 立繪展開到定位之後，表單再浮上來 */
  animation: chrf-rise var(--dur-move) var(--ease-out) var(--chrf-delay, 0s) backwards;
}

@keyframes chrf-rise {
  from {
    opacity: 0;
    translate: 0 28px;
  }
}

.chrf__tabs { flex:none; display:flex; gap:18px; padding:0 var(--gutter) 0 36px; border-bottom:1px solid var(--line) }

/* 沿著斜邊排版：上方列依所在高度往左退；捲動區整塊斜切 10 度，區塊再反向擺正，
   所以每一段內容都貼著斜邊，捲動時也一樣。--lean-at 由 CharacterFile 的 lean() 量出。 */
.chrf__head,
.chrf__tabs {
  margin-left: calc(-1 * var(--lean-at, 0px));
}

.chrf__scroll {
  margin-left: calc(-1 * var(--lean-at, 0px));
  transform: skewX(-10deg);
  transform-origin: 0 0;
}

/* 試產對照：立繪欄往左推窄，讓出空間給圖片與比對結果；切回其他分頁時再展開。
   內容一樣沿斜邊排版（見 CharacterTestTab 的樣式）。 */
.chrf.is-wide {
  grid-template-columns: clamp(220px, 16%, 280px) minmax(0, 1fr);
}
.chrf__framing {
  transition: opacity var(--dur-base, 0.25s);
}
.chrf.is-wide .chrf__framing {
  opacity: 0;
  pointer-events: none;
}

/* 以欄位為單位擺正：每個欄位、標題各自依自己的高度貼著斜邊 */
.chrf__scroll > :not(.chrworks):not(.ctest) > :not(.chrf__grid),
.chrf__scroll .chrf__grid > *,
.chrf__scroll .chrworks > section > :not(.chrworks__grid) {
  transform: skewX(10deg);
  transform-origin: 0 0;
}
.chrf__tabs button { padding:10px 4px; border-bottom:3px solid transparent; color:var(--text-2); font-weight:650 }
.chrf__tabs button[aria-selected="true"] { color:var(--accent); border-color:var(--accent) }
.chrf__tabs button:hover { color:var(--text) }
.chrf__tabs button:disabled { color:var(--text-3); opacity:.6; cursor:not-allowed }

.chrf__head {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  padding: 16px var(--gutter) 14px 36px;
  border-bottom: 1px solid var(--line);
}

.chrf__jumps {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.chrf__jump {
  height: 52px;
  padding: 0 16px 0 14px;
  border: 1px solid var(--line-strong);
  text-align: left;
  background: var(--card);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.chrf__jump > span {
  display: flex;
  align-items: center;
  gap: 11px;
  white-space: nowrap;
  transform: skewX(10deg);
}

.chrf__jump b {
  min-width: 24px;
  font-family: var(--font-display);
  font-size: 27px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-align: center;
}

.chrf__jump > span > span {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}

.chrf__jump small {
  font-size: 12px;
  color: var(--text-2);
}

.chrf__jump em {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-style: normal;
  font-weight: 700;
  color: var(--accent);
}

.chrf__jump svg {
  transition: translate 0.3s var(--ease-out);
}

.chrf__jump:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card-hover));
}

.chrf__jump:hover svg {
  translate: 4px 0;
}

.chrf__acts {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  margin-left: auto;
  padding-right: 4px;
}

.chrf__fav,
.chrf__more {
  padding: 0 11px;
}

/* 更多選單：原生 Popover 在最上層，座標由 onMoreBeforeToggle 寫入 top／right */
.chrf__menu {
  position: fixed;
  inset: auto;
  margin: 0;
  min-width: 170px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  color: var(--text);
  background: var(--card-hover);
  box-shadow: var(--lift);
}

.chrf__menu:popover-open {
  animation: chrf-menu-in 0.22s var(--ease-out);
}

@keyframes chrf-menu-in {
  from {
    opacity: 0;
    translate: 0 -6px;
  }
}

.chrf__menu button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.chrf__menu button.is-danger {
  color: color-mix(in srgb, var(--bad) 85%, var(--text));
}

.chrf__menu button:is(:hover, :focus-visible) {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.chrf__menu button.is-danger:is(:hover, :focus-visible) {
  background: color-mix(in srgb, var(--bad) 14%, transparent);
  color: color-mix(in srgb, var(--bad) 85%, var(--text));
}

.chrf__menu button:focus-visible {
  outline-offset: -2px;
}

.chrf__fav.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.chrf__scroll {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 30px;
  padding: 24px var(--gutter) 30px 36px;
  overflow-y: auto;
}

/* 區塊撐滿右側寬度，寬螢幕時右邊不會空出一大塊 */
.chrf__sec {
  flex: none;
  width: 100%;
}

.chrf__h {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 12px;
}

.chrf__h h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 18px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.chrf__h h3::before {
  content: '';
  width: 5px;
  height: 17px;
  background: var(--accent);
}

.chrf__h em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.chrf__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
}

.chrf__grid .is-wide {
  grid-column: 1 / -1;
}

.chrf__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

/* AI 填寫：基本設定標題右側 */
.chrf__autofill {
  margin-left: auto;
}

.chrf__lbl {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.chrf__lbl b {
  font-size: 11px;
  color: var(--accent);
}

.chrf__field > input,
.chrf__field > textarea,
.chrf__field > select,
.chrf__box :is(input, textarea),
.chrf__tags {
  width: 100%;
  min-height: 38px;
  padding: 7px 11px;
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

.chrf__field > textarea,
.chrf__box > textarea {
  resize: vertical;
  line-height: 1.7;
  /* 支援的瀏覽器會跟著內容長高，不用自己拉 */
  field-sizing: content;
  min-height: calc(1.7em * 2 + 16px);
}

.chrf__field .is-mono {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12.5px;
}

.chrf__field ::placeholder {
  color: var(--text-3);
}

.chrf__field > input:focus,
.chrf__field > select:focus,
.chrf__field > textarea:focus,
.chrf__tags:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.chrf__field.is-bad > input {
  border-color: var(--bad);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 18%, transparent);
}

/* 斜邊輸入框：外框往右傾斜 10 度、和立繪欄的斜邊平行；輸入的文字保持正立。
   框線與底色畫在 ::before，輸入元件本身透明。 */
.chrf__box,
.chrf__tags {
  position: relative;
  isolation: isolate;
}

.chrf__box {
  display: block;
}

.chrf__box::before,
.chrf__tags::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border: 1px solid var(--line-strong);
  background: var(--card);
  transform: skewX(-10deg);
  pointer-events: none;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.chrf__box :is(input, textarea),
.chrf .chrf__tags {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.chrf__box :is(input, textarea) {
  display: block;
  padding-inline: 16px;
}

.chrf__box:focus-within::before,
.chrf__tags:focus-within::before {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.chrf__field.is-bad .chrf__box::before {
  border-color: var(--bad);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 18%, transparent);
}

.chrf__field.is-core .slant-text__box {
  border-left: 3px solid var(--accent);
}

.chrf__field.is-pending .slant-text__box {
  border-left: 3px solid var(--warn);
}

/* 單行輸入框與標籤框高度約 38px，外框左右先內縮半個斜距（38 × tan10° ÷ 2）再斜切，才不會凸出欄位 */
.chrf__box::before,
.chrf__tags::before {
  inset: 0 3.4px;
}

.chrf__err {
  font-size: 12px;
  color: var(--bad);
}

/* 核心辨識特徵不能跑掉、待確認設定還沒定案：左緣用顏色標出來 */

/* 標籤編輯 */
.chrf__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 7px;
  padding: 5px 8px 5px 10px;
  cursor: text;
}

.chrf__tag {
  padding: 0 4px 0 10px;
  font-size: 12.5px;
  line-height: 24px;
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--card-hover));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 50%, transparent);
  transform: skewX(-10deg);
}

.chrf__tag > span {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  transform: skewX(10deg);
}

.chrf__tag button {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.chrf__tag button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.chrf__tags input {
  flex: 1;
  min-width: 130px;
  height: 26px;
  padding: 0 2px;
  border: 0;
  outline: none;
  background: none;
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
}

.chrf__suggest {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}

.chrf__suggest > em {
  margin-right: 4px;
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

/* ---------- 儲存狀態（在上方捷徑列右側） ---------- */
.chrf__save {
  position: relative;
  z-index: 2;
  flex: 0 1 auto;
  min-width: 0;
  height: 44px;
  margin-right: 6px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  transform: skewX(-10deg);
  transition:
    border-color 0.3s,
    background-color 0.3s,
    box-shadow 0.4s;
}

.chrf__save::before {
  content: '';
  position: absolute;
  inset: -1px auto -1px -1px;
  width: 7px;
  background: var(--accent);
  transform: scaleY(0);
  transform-origin: bottom;
  transition: transform 0.4s var(--ease-out);
}

.chrf__save > div {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 100%;
  padding: 0 10px 0 20px;
  transform: skewX(10deg);
}

.chrf__state {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  transition: color 0.3s;
}

.chrf__state i {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.6;
}

.chrf__save.is-dirty,
.chrf__save.is-bad {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, var(--card-hover));
  box-shadow: var(--lift);
}

.chrf__save.is-dirty::before,
.chrf__save.is-bad::before {
  transform: scaleY(1);
}

.chrf__save.is-dirty .chrf__state {
  font-weight: 700;
  color: var(--text);
}

.chrf__save.is-dirty .chrf__state i {
  background: var(--accent);
  opacity: 1;
  animation: badge-pulse 1.1s ease-in-out infinite;
}

.chrf__save.is-bad {
  border-color: var(--bad);
}

.chrf__save.is-bad::before {
  background: var(--bad);
}

.chrf__save.is-bad .chrf__state {
  font-weight: 700;
  color: var(--bad);
}

.chrf__save.is-bad .chrf__state i {
  opacity: 1;
}

@media (max-width: 900px) {
  /* 窄畫面：立繪在上、表單在下，整頁一起捲動 */
  .chrf {
    display: block;
    overflow-y: auto;
  }

  .chrf__stage {
    height: 56vh;
    min-height: 320px;
  }

  .chrf__edge {
    display: none;
  }

  .chrf__panel {
    display: block;
  }

  .chrf__head,
  .chrf__scroll {
    padding-left: var(--gutter);
  }

  /* 窄畫面沒有斜邊可以貼 */
  .chrf__head,
  .chrf__tabs,
  .chrf__scroll {
    margin-left: 0;
  }

  .chrf__scroll,
  .chrf__scroll > :not(.chrworks):not(.ctest) > :not(.chrf__grid),
  .chrf__scroll .chrf__grid > *,
  .chrf__scroll .chrworks > section > :not(.chrworks__grid) {
    transform: none;
  }

  .chrf__scroll {
    overflow: visible;
  }

  .chrf__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .chrf__acts {
    flex-wrap: wrap;
  }

  .chrf__spill {
    display: none;
  }
}
</style>
