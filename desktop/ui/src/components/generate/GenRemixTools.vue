<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import ReferenceGallery, { type GallerySelection } from '../../shared/components/ReferenceGallery.vue'
import { maxChatAttachments } from '../../data/chatAttachment'
import { closeDialog } from '../../composables/motion'
import { useCharactersStore } from '../../data/charactersStore'
import { gallerySlot, type Recipe, type SlotImage, type SwapOutfit } from '../../data/generateStore'
import { live as workstation } from '../../data/workstation'
import { text, type ReferencePreset } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import GenCharacterPicker from './GenCharacterPicker.vue'

/**
 * 參考圖的改編快速提示：「保留構圖、替換角色」（換角視窗）與三個討論方向。
 * 點選後把提示詞放進輸入框開頭，使用者可以再編輯；送出時由 take() 判斷要不要套用所選的方向或換角設定。
 * 進行中的對話與新對話畫面共用。
 */
const props = defineProps<{
  draft: string
  /** 輸入框的附件；換角選的服裝圖會直接放進這個陣列 */
  attach: SlotImage[]
  recipe: Recipe
  /** 有參考原圖：顯示「保留構圖、替換角色」 */
  swap: boolean
  /** 顯示三個討論方向 */
  discuss: boolean
}>()
const emit = defineEmits<{
  'update:draft': [value: string]
  focus: []
  /** 選了一個方向：保留構圖的（換角、重設光影）以原圖為底，其餘借風格 */
  intent: [intent: 'on-image' | 'style', detail?: 'swap' | 'relight']
}>()

const t = text
const characters = useCharactersStore()

type DraftPreset =
  | { kind: 'discussion'; preset: ReferencePreset; title: string; prompt: string }
  | { kind: 'swap'; characterId: string; characterName: string; outfit: SwapOutfit; wardrobe: string; image?: SlotImage; prompt: string }
const draftPreset = ref<DraftPreset>()
const draftOutfit = computed(() => draftPreset.value?.kind === 'swap' ? draftPreset.value.image : undefined)
const outfitWouldOverflow = computed(() => props.attach.length >= maxChatAttachments
  && !(draftOutfit.value && props.attach.includes(draftOutfit.value)))

function insertPreset(next: DraftPreset) {
  const oldImage = draftOutfit.value
  const oldIndex = oldImage ? props.attach.indexOf(oldImage) : -1
  const newImage = next.kind === 'swap' ? next.image : undefined
  if (oldIndex >= 0) props.attach.splice(oldIndex, 1)
  if (newImage) props.attach.splice(oldIndex >= 0 ? oldIndex : props.attach.length, 0, newImage)
  const previous = draftPreset.value?.prompt
  let remaining = props.draft
  if (previous && remaining.startsWith(previous)) remaining = remaining.slice(previous.length).replace(/^\n/, '')
  emit('update:draft', remaining ? next.prompt + '\n' + remaining : next.prompt)
  draftPreset.value = next
  if (next.kind === 'swap') emit('intent', 'on-image', 'swap')
  else if (next.preset === 'light') emit('intent', 'on-image', 'relight')
  else emit('intent', 'style')
  void nextTick(() => emit('focus'))
}

function prepareDiscussion(preset: ReferencePreset) {
  const labels = t.value.referencePresets
  insertPreset({ kind: 'discussion', preset, title: labels[preset], prompt: labels[preset] + '\n' + labels.discuss })
}

/* ---------- 換角視窗 ---------- */
const swapDialog = ref<HTMLDialogElement>()
const swapOpen = ref(false)
const swapCharacterId = ref('')
const swapOutfit = ref<SwapOutfit>('reference')
const browsingOutfits = ref(false)
const selectedOutfit = ref<SlotImage>()
const browseButton = ref<HTMLButtonElement>()

function openSwap() {
  const previous = draftPreset.value?.kind === 'swap' ? draftPreset.value : undefined
  swapCharacterId.value = previous?.characterId ?? props.recipe.characterId ?? ''
  swapOutfit.value = previous?.outfit ?? 'reference'
  selectedOutfit.value = previous?.image && props.attach.includes(previous.image) ? previous.image : undefined
  browsingOutfits.value = false
  swapOpen.value = true
  void nextTick(() => swapDialog.value?.showModal())
}
async function browseOutfits() {
  browsingOutfits.value = true
  await nextTick()
  swapDialog.value?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
}
function leaveGallery() {
  browsingOutfits.value = false
  void nextTick(() => browseButton.value?.focus())
}
function pickOutfit(item: GallerySelection) {
  selectedOutfit.value = gallerySlot('outfit', item)
  leaveGallery()
}
function dismissSwap() {
  if (browsingOutfits.value) leaveGallery()
  else closeSwap()
}
function closeSwap(afterClose?: () => void) {
  closeDialog(swapDialog.value, () => {
    swapOpen.value = false
    afterClose?.()
  })
}
function prepareSwap() {
  const character = characters.find(swapCharacterId.value)
  const image = swapOutfit.value === 'gallery' ? selectedOutfit.value : undefined
  if (!character || (swapOutfit.value === 'gallery' && (!image || outfitWouldOverflow.value))) return
  const wardrobe = [t.value.swap[swapOutfit.value], image?.label].filter(Boolean).join(' · ')
  const preset: DraftPreset = {
    kind: 'swap', characterId: character.id, characterName: character.name, outfit: swapOutfit.value, wardrobe, image,
    prompt: t.value.swap.request(character.name, wardrobe),
  }
  closeSwap(() => insertPreset(preset))
}

/**
 * 送出時呼叫：草稿仍保留所選方向的標題才套用討論方向；仍保留角色名稱與服裝說明（或服裝附件）才附上換角設定。
 * 整段改寫成其他要求時，什麼都不套用。呼叫後清掉這次的選擇。
 */
function take(message: string) {
  const preset = draftPreset.value
  draftPreset.value = undefined
  if (!preset) return { touched: false as const }
  const referencePreset = preset.kind === 'discussion' && message.includes(preset.title) ? preset.preset : undefined
  const swap = preset.kind === 'swap' && message.includes(preset.characterName)
    && (preset.image ? props.attach.includes(preset.image) : message.includes(preset.wardrobe))
    ? { characterId: preset.characterId, swapOutfit: preset.outfit, galleryOutfit: preset.image } : {}
  return { touched: true as const, referencePreset, swap }
}

/** 輸入框裡的服裝圖被標記後換成新的一張，換角設定也跟著換 */
function replaced(original: SlotImage, updated: SlotImage) {
  if (draftPreset.value?.kind === 'swap' && draftPreset.value.image === original) draftPreset.value.image = updated
}

defineExpose({ take, replaced, openSwap, prepareDiscussion })
</script>

<template>
  <button v-if="swap" type="button" class="chip gthread__swap" @click="openSwap">{{ t.swap.title }}</button>
  <template v-if="discuss">
    <button v-for="key in ['style', 'camera', 'light'] as const" :key="key" class="chip" type="button" @click="prepareDiscussion(key)">{{ t.referencePresets[key] }}</button>
  </template>

  <!-- 視窗掛在 body：放在輸入框裡的話，視窗內的按鍵與點擊會傳到輸入框 -->
  <Teleport to="body">
  <dialog ref="swapDialog" class="swap-dialog" :class="{ 'is-browsing': browsingOutfits }" :aria-label="browsingOutfits ? t.swap.gallery : t.swap.title" @keydown.esc.stop.prevent="dismissSwap" @cancel.prevent="dismissSwap">
    <template v-if="browsingOutfits">
      <header><h2>{{ t.swap.gallery }}</h2><button class="btn" type="button" @click="leaveGallery"><span>{{ t.common.cancel }}</span></button></header>
      <ReferenceGallery kind="outfit" picker @pick="pickOutfit" />
    </template>
    <form v-if="swapOpen" v-show="!browsingOutfits" class="swap-form" @submit.prevent="prepareSwap">
      <h2>{{ t.swap.title }}</h2>
      <div class="swap-options">
        <GenCharacterPicker embedded :selected-id="swapCharacterId" @select="swapCharacterId = $event" />
        <fieldset><legend>{{ t.swap.outfit }}</legend>
          <label v-for="mode in ['reference', 'character'] as const" :key="mode">
            <input v-model="swapOutfit" name="swap-outfit" type="radio" :value="mode" /> {{ t.swap[mode] }}
          </label>
          <label v-if="workstation">
            <input v-model="swapOutfit" name="swap-outfit" type="radio" value="gallery" @change="browseOutfits" /> {{ t.swap.gallery }}
          </label>
          <button v-if="swapOutfit === 'gallery'" ref="browseButton" class="swap-outfit-choice" type="button" @click="browseOutfits">
            <img v-if="selectedOutfit" :src="selectedOutfit.url" alt="" />
            {{ selectedOutfit?.label || t.swap.gallery }}
          </button>
          <p v-if="swapOutfit === 'gallery' && outfitWouldOverflow" role="status">{{ extraText.attachments.full }}</p>
        </fieldset>
      </div>
      <footer>
        <button class="btn" type="button" @click="dismissSwap"><span>{{ t.common.cancel }}</span></button>
        <button class="btn btn--solid" type="submit" :disabled="!swapCharacterId || (swapOutfit === 'gallery' && (!selectedOutfit || outfitWouldOverflow))"><span>{{ t.swap.insert }}</span></button>
      </footer>
    </form>
  </dialog>
  </Teleport>
</template>

<style>
/* 換角視窗 */
.swap-dialog { margin: auto; width: min(1480px, 95vw); height: min(880px, 90dvh); max-height: 96dvh; padding: clamp(12px, 1.6vw, 24px); border: 1px solid var(--line-strong); border-top: 3px solid var(--accent); background: var(--card); color: var(--text); box-shadow: var(--lift); }
.swap-dialog::backdrop { background: #10121999; }
.swap-dialog.is-browsing[open] { display: flex; flex-direction: column; width: 96vw; height: 94dvh }
.swap-dialog.is-browsing header { display: flex; align-items: center; justify-content: space-between; gap: 12px }
.swap-dialog .swap-outfit-choice { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 4px 8px; border: 1px solid var(--line-strong) }
.swap-outfit-choice img { width: 48px; height: 48px; object-fit: contain }
.swap-form { display: grid; grid-template-rows: auto minmax(0,1fr) auto; height: 100%; gap: 16px }
.swap-options { display: grid; grid-template-columns: minmax(0,1fr) minmax(210px,25%); gap: 16px; min-height: 0 }
.swap-dialog h2 { font-size: 20px; }
.swap-form fieldset { margin: 0; padding: 12px; min-width: 0; overflow: auto; border: 1px solid var(--line) }
.swap-dialog fieldset label { display: flex; align-items: center; gap: 8px; padding-top: 8px; cursor: pointer; }
.swap-dialog input { accent-color: var(--accent); }
.swap-form > footer { display: flex; justify-content: flex-end; gap: 8px; }
@media(max-width: 720px) {
  .swap-options { grid-template-columns: 1fr; grid-template-rows: minmax(0,1fr) auto }
  .swap-form fieldset { max-height: 25dvh }
}
</style>
