<script setup lang="ts">
import '../../shared/loraRows.css'
import '../../shared/controls.css'
import MaskEditor from "./MaskEditor.vue"
import GenProgress from './GenProgress.vue'
import GenFailure from './GenFailure.vue'
import {live} from "../../data/workstation"
import { fail } from "../../data/production"
import { computed, ref, watch } from 'vue'
import { motionMs } from '../../composables/motion'
import { castOf, checkpointName, loraMismatch, MODELS, NAG_STRENGTH, MODEL_IDS, RATIOS, SAMPLERS, SCHEDULERS, SLOT_STRENGTH, joinTags, recipeLoraInfo, workflowModelName, splitTags, useGenerateStore, type GenMode, type ModelId, type RecipeLora, type SlotImage, type SlotKey } from '../../data/generateStore'
import { checkpointDefaults, variantLabel } from '../../shared/modelFamilies'
import { text as checkpointText } from '../../i18n/sections/checkpointModels'
import { capabilities } from '../../shared/generationCapabilities'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { issueText, text as issueWords } from '../../i18n/sections/generationIssues'
import { text as roleText } from '../../i18n/sections/generationRoles'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { text as characterText } from '../../i18n/sections/characters'
import { text as checkText } from '../../i18n/sections/genManualChecks'
import { artwork, tileArt } from '../refs/art'
import { useCharactersStore } from '../../data/charactersStore'
import GenBuilder from './GenBuilder.vue'
import GenCharacterOutfit from './GenCharacterOutfit.vue'
import { setRecipeCast } from '../../data/generateStore'
import GenLoraPicker from './GenLoraPicker.vue'
import GenSelect from './GenSelect.vue'
import GenSlider from './GenSlider.vue'
import GenSlot from './GenSlot.vue'
import { genUi, notify, openCharacters, openPicker, type DrawerKind } from './genUi'

const emit = defineEmits<{
  /** 回 AI 協作 */
  ai: []
}>()

const t = text
const m = messages
const r = roleText
const describe = issueText
const gen = useGenerateStore()
const { recipe, ws } = gen
const characters = useCharactersStore()

/* ---------- 左欄：模型、模式、角色、工作流 ---------- */
const workflow = computed({ get: () => recipe.value.workflow, set: (value) => gen.setWorkflow(value) })
/** 出場角色：多人場景時彼此沒有主次，第一位只是資料上的排序 */
const cast = computed(() => castOf(recipe.value).flatMap((id) => characters.find(id) ?? []))
function setCast(ids: string[]) {
  setRecipeCast(recipe.value, ids)
}
const addMember = () => openCharacters(null, (id) => id && setCast([...castOf(recipe.value), id]))
/** 點角色卡換人；在選擇面板按「不指定」等於移除 */
function changeMember(index: number) {
  const ids = castOf(recipe.value)
  openCharacters(ids[index], (id) => {
    if (id) ids[index] = id
    else ids.splice(index, 1)
    setCast(ids)
  })
}
const workflowOptions = computed(() => gen.workflows.value.map((label) => ({ value: label, label:label||extraText.value.manual.builtin, hint: workflowModelName(label, recipe.value).split(' ')[0] })))

/* ---------- 提示詞 ---------- */
const negativeOpen = ref(true)

function toggleDrawer(kind: DrawerKind) {
  genUi.drawer = genUi.drawer === kind ? null : kind
}

/* ---------- 圖片素材 ---------- */
function pickSlot(key: SlotKey, origin: HTMLElement) {
  openPicker(key, origin, (image) => (recipe.value.images[key] = image))
}

/** 姿勢圖有接上、而且這個模式用得到，才出現姿勢重繪幅度 */
const poseActive = computed(() => gen.slots.value.includes('pose') && !!recipe.value.images.pose)

/** 畫面上的模型對應到能力表（configs/generation-capabilities.json）的模型 */
const CAPABILITY_MODEL: Record<ModelId, string> = { anima: 'anima', krea: 'krea2-turbo', moss: 'moss-heal', checkpoint: 'checkpoint' }

/** 這個生成方式一定要放圖的圖片格；能力表的 reference 依生成方式是角色參考或來源圖 */
function requiredSlots(mode: GenMode): SlotKey[] {
  const cap = capabilities.models[CAPABILITY_MODEL[recipe.value.model]]?.modes[mode]
  if (!cap) return []
  return Object.entries(cap.inputs).flatMap(([name, need]) => (need === 'required' ? [(name === 'reference' ? cap.source ?? 'source' : name) as SlotKey] : []))
}

/** 生成方式旁的一行說明：需要哪些圖；不需要圖時是空字串 */
function needsText(mode: GenMode) {
  const slots = requiredSlots(mode)
  return slots.length ? checkText.value.needs(slots.map((key) => r.value.slots[key]).join(issueWords.value.separator)) : ''
}

const requiredNow = computed(() => new Set(requiredSlots(gen.settings.value.mode)))

/* ---------- 能不能生成：問題清單與一鍵修正 ---------- */
const issueRows = computed(() => gen.issues.value.map((issue) => ({ issue, fixes: gen.fixesFor(issue) })))
const blockRows = computed(() => issueRows.value.filter((row) => row.issue.level === 'block'))
const noticeRows = computed(() => issueRows.value.filter((row) => row.issue.level !== 'block'))
/** 會擋下生成的排前面，只提醒的排後面；沒有內容的那組不顯示 */
const issueGroups = computed(() =>
  [
    { key: 'block', title: r.value.blocked, rows: blockRows.value },
    { key: 'notice', title: r.value.notice, rows: noticeRows.value },
  ].filter((group) => group.rows.length),
)
const ISSUES_ID = 'gman-issues'

/** 必要但還空著的圖片格：對應到 input-missing 的問題 */
const missingSlots = computed(() => {
  const keys = new Set<string>()
  for (const { issue } of blockRows.value) {
    if (issue.code !== 'input-missing') continue
    const role = String(issue.params.role ?? issue.params.input)
    keys.add(role === 'reference' ? 'source' : role)
  }
  return keys
})

/* ---------- 只給助手看的圖 ---------- */
const OBSERVE_ORDER: SlotKey[] = ['style', 'source', 'character', 'outfit', 'pose']

/** 放了圖、但這個模型與生成方式不會送進採樣器的圖片格 */
const observed = computed(() =>
  OBSERVE_ORDER.flatMap((key) => {
    const image = recipe.value.images[key]
    return image && !gen.slots.value.includes(key) ? [{ key, image }] : []
  }),
)

/** 風格參考拿來生成：Anima 可以當圖生圖的來源圖，或在用得到動作參考的生成方式當動作參考 */
const canUseAsSource = computed(() => gen.model.value.modes.includes('img2img'))
const canUseAsPose = computed(() => recipe.value.model === 'anima' && gen.slots.value.includes('pose'))

function useStyleAs(target: 'source' | 'pose') {
  const image = recipe.value.images.style
  if (!image) return
  if (target === 'source') gen.setMode('img2img')
  // 複製一份，之後調整其中一格不會連動另一格；影響程度改用該格的預設值
  const copy: SlotImage = { ...image, tags: [...image.tags], strength: SLOT_STRENGTH[target] }
  recipe.value.images[target] = copy
}

/* ---------- LoRA ---------- */
const infoOf = (lora: RecipeLora) => recipeLoraInfo(lora.name)

/** 基底模型和目前的模型不同（已下載的模型看家族）：這種 LoRA 不能打開，已打開的仍可關掉 */
function mismatched(lora: RecipeLora) {
  return loraMismatch(recipe.value, lora)
}

/* ---------- 已下載的模型 ---------- */
const ck = checkpointText
const isCheckpoint = computed(() => recipe.value.model === 'checkpoint')
const selectedCheckpoint = computed(() => (isCheckpoint.value ? s.value.checkpoint : undefined))
/** 已下載模型按鈕下方的說明：家族（變體）與建議的 CFG（完整名稱與步數在按鈕的提示裡） */
function checkpointHint(family: string, variant: string | null) {
  const d = checkpointDefaults(family, variant)
  return `${family === 'unknown' ? ck.value.unknownFamily : variantLabel(family, variant)}・CFG ${d.cfg}`
}
/** LoRA 強度與 CLIP 強度的範圍：已下載的模型用能力表的範圍，其餘照舊 */
const checkpointLora = capabilities.models.checkpoint.lora!

/** 還沒寫進提示詞的觸發詞 */
function missingTriggers(lora: RecipeLora) {
  const have = splitTags(recipe.value.positive).map((tag) => tag.toLowerCase())
  return (infoOf(lora)?.triggers ?? []).filter((trigger) => !have.includes(trigger.toLowerCase()))
}

function insertTrigger(trigger: string) {
  recipe.value.positive = joinTags([trigger, ...splitTags(recipe.value.positive)])
}

function applyPreset() {
  gen.applyKreaPreset()
  notify(t.value.manual.kreaPresetDone)
}

/* ---------- 採樣與尺寸 ---------- */
const s = gen.settings
const samplerOptions = computed(() => [...new Set([...SAMPLERS, s.value.sampler])].map((value) => ({ value, label: value })))
const schedulerOptions = computed(() => [...new Set([...SCHEDULERS, s.value.scheduler])].map((value) => ({ value, label: value })))
const usesDenoise = computed(() => s.value.mode === 'img2img' || s.value.mode === 'inpaint')

/** 比例按鈕換算成這個模型的尺寸：長邊不超過上限、兩邊不小於 128，對齊 16 的倍數並盡量維持比例 */
const ratioOptions = computed(() => {
  const max = Math.max(128, Math.floor(gen.model.value.maxSize / 16) * 16)
  return RATIOS.map((ratio) => {
    const scale = Math.min(1, max / Math.max(ratio.width, ratio.height))
    const snap = (value: number) => Math.min(max, Math.max(128, Math.round((value * scale) / 16) * 16))
    return { label: ratio.label, width: snap(ratio.width), height: snap(ratio.height) }
  })
})

function setRatio(ratio: { width: number; height: number }) {
  s.value.width = ratio.width
  s.value.height = ratio.height
}

function swapSize() {
  const { width, height } = s.value
  s.value.width = height
  s.value.height = width
}

function onSeed(e: Event) {
  const input = e.target as HTMLInputElement
  const value = Math.round(Number(input.value))
  recipe.value.seed = input.value === '' || Number.isNaN(value) ? -1 : Math.min(4_294_967_295, Math.max(-1, value))
  input.value = String(recipe.value.seed)
}

/* ---------- 批次變體 ---------- */
const variantsOpen = ref(recipe.value.variants.length > 0)

const maskOpen=ref(false)
function addVariant() {
  variantsOpen.value = true
  gen.addVariant()
}

/* ---------- 右欄：成果 ---------- */
/** 使用者點選的那張；null 表示跟著最新的一輪 */
const selectedId = ref<string | null>(null)
const newestFirst = computed(() => [...gen.allImages.value].reverse())
const shown = computed(() => {
  const all = gen.allImages.value
  const latest = gen.ws.value.rounds[gen.ws.value.rounds.length - 1]
  return all.find((x) => x.image.id === selectedId.value) ?? all.find((x) => x.round.id === latest?.id) ?? null
})

// 送出新的一輪就回到最新
watch(
  () => [ws.value.id, ws.value.rounds.length],
  () => (selectedId.value = null),
)

/** 送出期間按鈕停用：連按不會把同一輪排進佇列兩次 */
const sending = ref(false)

async function submit() {
  if (sending.value || blockRows.value.length) return
  sending.value = true
  try {
    notify(t.value.manual.submitted(await gen.submitManual()))
  } catch (error) {
    fail(error)
  } finally {
    sending.value = false
  }
}

const drawerMs = computed(() => motionMs('slide'))
</script>

<!-- 手動配方：左邊選模型與模式，中間是配方，右邊是成果與送出 -->
<template>
  <div class="gman">
    <!-- 左欄 -->
    <aside class="gman__left gen-scroll">
      <p class="gman__ws" :class="{ 'is-draft': !gen.active.value }">
        <i />
        <span>{{ gen.active.value ? gen.active.value.title || t.tasks[gen.active.value.kind].title : t.manual.draft }}</span>
      </p>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.model }}</h3>
        <div class="gman__models" role="radiogroup" :aria-label="t.manual.model">
          <button v-for="id in MODEL_IDS" :key="id" type="button" role="radio" :aria-checked="recipe.model === id" :class="{ 'is-on': recipe.model === id }" @click="gen.setModel(id)">
            <span>
              <strong>{{ MODELS[id].name }}</strong>
              <small>{{ MODELS[id].defaults.steps }} steps・CFG {{ MODELS[id].defaults.cfg }}</small>
            </span>
          </button>
        </div>
        <!-- 已下載的模型（shared_models/checkpoints）：每個檔案一顆，下載完成後自動出現 -->
        <template v-if="gen.checkpoints.length">
          <h4 class="gman__subh">{{ ck.downloaded }}</h4>
          <div class="gman__models gman__checkpoints" role="radiogroup" :aria-label="ck.downloaded">
            <button v-for="file in gen.checkpoints" :key="file.id" type="button" role="radio" :aria-checked="selectedCheckpoint === file.id" :class="{ 'is-on': selectedCheckpoint === file.id }" :title="`${checkpointName(file)}・${checkpointDefaults(file.family, file.variant).steps} steps`" @click="gen.selectCheckpoint(file)">
              <span>
                <strong>{{ file.name }}</strong>
                <small>{{ checkpointHint(file.family, file.variant) }}</small>
              </span>
            </button>
          </div>
        </template>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.mode }}</h3>
        <div class="gman__modes" role="radiogroup" :aria-label="t.manual.mode">
          <button v-for="mode in gen.model.value.modes" :key="mode" class="tchip" type="button" role="radio" :aria-checked="s.mode === mode" :class="{ 'is-on': s.mode === mode }" :title="needsText(mode) || undefined" @click="gen.setMode(mode)">
            <span>{{ t.manual.modes[mode] }}</span>
          </button>
        </div>
        <!-- 這個生成方式需要哪些圖；不需要圖的方式不顯示 -->
        <p v-if="needsText(s.mode)" class="gman__needs">{{ needsText(s.mode) }}</p>
        <!-- Krea：第二階段精修 -->
        <label v-if="recipe.model === 'krea'" class="lform__check gman__stage2">
          <input v-model="s.stage2" type="checkbox" />
          <i />
          <span>{{ t.manual.stage2 }}</span>
        </label>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.brief.character }}</h3>
        <!-- 出場角色：多人場景時排成一列列，彼此沒有主次 -->
        <div v-for="(member, index) in cast" :key="member.id" class="gman__member">
          <div class="gman__member-card">
          <button class="gman__char" type="button" :title="t.dialog.change" @click="changeMember(index)">
            <i :style="{ background: tileArt(member.hue, member.art, 'cover') }" />
            <span>
              <strong>{{ member.name }}</strong>
              <code>{{ member.trigger }}</code>
            </span>
          </button>
          <button v-if="cast.length > 1" class="gman__x" type="button" :aria-label="`${t.common.remove} ${member.name}`" :title="t.common.remove" @click="setCast(castOf(recipe).filter((_, i) => i !== index))">
            <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
          </div>
          <GenCharacterOutfit :character="member" :choices="recipe.castOutfits"
            @choose="outfit => setRecipeCast(recipe, castOf(recipe), { ...recipe.castOutfits, [member.id]: outfit })" />
        </div>
        <button v-if="!cast.length" class="gman__char is-empty" type="button" @click="addMember">
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3v14M3 10h14" /></svg>
          <strong>{{ t.brief.pickCharacter }}</strong>
        </button>
        <button v-else-if="cast.length < 6" class="gman__cast-add" type="button" @click="addMember">+ {{ t.dialog.addCharacter }}</button>
      </section>

      <section class="gen-sec">
        <h3 class="gen-h">{{ t.brief.workflow }}</h3>
        <div class="gman__pad">
          <GenSelect v-model="workflow" :options="workflowOptions" :label="t.brief.workflow" />
        </div>
      </section>
    </aside>

    <!-- 中欄：配方 -->
    <section class="gman__recipe gen-scroll">
      <!-- 提示詞 -->
      <section class="gen-sec">
        <h3 class="gen-h">
          {{ t.manual.prompt }}
          <b v-if="ws.current" class="gside__v">{{ t.manual.version(ws.current) }}</b>
          <em v-if="ws.current && gen.edited.value" class="gside__edited">{{ t.side.edited }}</em>
          <button class="btn gman__builderbtn" type="button" :aria-pressed="genUi.drawer === 'builder'" :class="{ 'btn--solid': genUi.drawer === 'builder' }" @click="toggleDrawer('builder')">
            <span>
              <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 3h10M2 7h10M2 11h6" /></svg>
              Prompt Builder
            </span>
          </button>
        </h3>

        <label class="gen-field">
          <span>Positive</span>
          <textarea v-model="recipe.positive" class="gen-area gman__positive" rows="6" spellcheck="false" />
        </label>
        <p v-if="cast.length === 1 && gen.character.value?.appearance.body" class="gen-field"><span>{{ gen.character.value.bodyPromptPosition === 'front' ? characterText.file.appearance.body + ' · ' + extraText.manual.bodyFront : characterText.file.appearance.body + ' · ' + extraText.manual.bodyApplied }}</span>{{ gen.character.value.appearance.body }}</p>

        <div v-if="gen.usesNegative.value" class="gman__neg" :class="{ 'is-open': negativeOpen }">
          <button class="gman__fold" type="button" :aria-expanded="negativeOpen" @click="negativeOpen = !negativeOpen">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
            Negative
            <small v-if="!negativeOpen">{{ recipe.negative }}</small>
          </button>
          <textarea v-if="negativeOpen" v-model="recipe.negative" class="gen-area" rows="3" spellcheck="false" aria-label="Negative" />
        </div>
        <p v-else class="gman__negoff">{{ t.manual.negativeOff }}</p>
      </section>

      <!-- 圖片素材：送進生成的圖片格依模型與模式出現；其他格裡的圖只給助手看 -->
      <section v-if="gen.slots.value.length || observed.length" class="gen-sec">
        <h3 class="gen-h">{{ t.manual.images }}</h3>
        <button v-if="live && s.mode==='inpaint' && recipe.images.source?.url" type="button" class="btn" @click="maskOpen=true">{{ extraText.manual.drawMask }}</button>
        <Teleport to="body"><MaskEditor v-if="maskOpen && recipe.images.source" :image="recipe.images.source" @close="maskOpen=false" @save="image=>{recipe.images.source=image;maskOpen=false}" /></Teleport>
        <div v-if="gen.slots.value.length" class="gman__slots">
          <div v-for="key in gen.slots.value" :key="key" class="gman__slot" :class="{ 'is-missing': missingSlots.has(key) }">
            <p class="gman__slottag">
              <span>{{ r.inputTag }}</span>
              <b v-if="requiredNow.has(key)">{{ r.required }}</b>
            </p>
            <GenSlot :name="key" :image="recipe.images[key]" :mask="s.mode === 'inpaint'" @pick="pickSlot(key, $event)" @clear="recipe.images[key] = null" />
          </div>
        </div>

        <!-- 只給助手看的圖：唯讀，Anima 的風格參考可以改拿來生成 -->
        <div v-if="observed.length" class="gman__observe">
          <h4 class="gman__subh">{{ r.observes }}</h4>
          <ul class="gman__obslist">
            <li v-for="{ key, image } in observed" :key="key">
              <i class="gman__obsthumb" :style="{ background: tileArt(image.hue, image.seed, 'cover') }" />
              <div class="gman__obsbody">
                <p class="gman__obsname">
                  <strong :title="image.label">{{ image.label }}</strong>
                  <small>{{ r.slots[key] }}</small>
                </p>
                <p class="gman__obshint">{{ r.observeHint }}</p>
                <p v-if="key === 'style' && (canUseAsSource || canUseAsPose)" class="gman__useas">
                  <span>{{ r.useAs }}</span>
                  <button v-if="canUseAsSource" class="chip" type="button" @click="useStyleAs('source')">{{ r.asSource }}</button>
                  <button v-if="canUseAsPose" class="chip" type="button" @click="useStyleAs('pose')">{{ r.asPose }}</button>
                </p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <!-- LoRA 組合：MOSS 不能掛 LoRA，整區不顯示 -->
      <section v-if="gen.model.value.loraBase" class="gen-sec">
        <h3 class="gen-h">
          {{ t.manual.loras }}
          <em v-if="s.loras.length" class="gman__count">{{ s.loras.filter((l) => l.on).length }} / {{ s.loras.length }}</em>
        </h3>

        <ul v-if="s.loras.length" class="gman__loras" :class="{ 'has-clip': gen.model.value.clip }">
          <li class="gman__lorahead" aria-hidden="true">
            <span />
            <span />
            <span>{{ m.lora.strength }}</span>
            <span v-if="gen.model.value.clip">CLIP</span>
            <span />
          </li>
          <li v-for="lora in s.loras" :key="lora.uid" :class="{ 'is-off': !lora.on }">
            <!-- 基底不同的 LoRA 不能打開；已打開的仍可關掉 -->
            <label class="lform__check" :class="{ 'is-locked': !lora.on && mismatched(lora) }" :title="mismatched(lora) ? t.manual.baseMismatch : undefined">
              <input v-model="lora.on" type="checkbox" :aria-label="lora.name" :disabled="!lora.on && mismatched(lora)" />
              <i />
            </label>
            <div class="gman__loraname">
              <strong :title="lora.name">{{ lora.name }}</strong>
              <p>
                <template v-if="infoOf(lora)">
                  <span v-if="infoOf(lora)!.type">{{ m.lora.types[infoOf(lora)!.type!] }}</span>
                  <span v-if="mismatched(lora)" class="is-warn">{{ t.manual.baseMismatch }}</span>
                </template>
                <button v-for="trigger in missingTriggers(lora)" :key="trigger" class="chip" type="button" :title="t.manual.insertTrigger" @click="insertTrigger(trigger)">
                  <svg viewBox="0 0 12 12" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2v8M2 6h8" /></svg>
                  {{ trigger }}
                </button>
              </p>
            </div>
            <GenSlider v-if="isCheckpoint" v-model="lora.weight" inline :min="checkpointLora.strength![0]" :max="checkpointLora.strength![1]" :step="0.05" :label="`${lora.name} ${m.lora.strength}`" />
            <GenSlider v-else v-model="lora.weight" inline :min="infoOf(lora)?.strengthRange?.[0] ?? -3" :max="infoOf(lora)?.strengthRange?.[1] ?? 3" :step="0.05" :label="`${lora.name} ${m.lora.strength}`" />
            <GenSlider v-if="gen.model.value.clip" v-model="lora.clip" inline :min="isCheckpoint ? checkpointLora.clipStrength![0] : -3" :max="isCheckpoint ? checkpointLora.clipStrength![1] : 3" :step="0.05" :label="`${lora.name} CLIP`" />
            <button class="gen-ibtn" type="button" :aria-label="`${t.common.remove} ${lora.name}`" :title="t.common.remove" @click="gen.removeLora(lora.uid)">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
            </button>
          </li>
        </ul>

        <div class="gman__btns">
          <button class="btn" type="button" :aria-pressed="genUi.drawer === 'loras'" :class="{ 'btn--solid': genUi.drawer === 'loras' }" @click="toggleDrawer('loras')">
            <span>
              <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
              {{ t.manual.addLora }}
            </span>
          </button>
          <button v-if="recipe.model === 'krea'" class="btn" type="button" @click="applyPreset"><span>{{ t.manual.kreaPreset }}</span></button>
        </div>
      </section>

      <!-- 採樣與尺寸 -->
      <section class="gen-sec">
        <h3 class="gen-h">{{ t.manual.sampling }}</h3>

        <div class="gman__ratios" role="group" :aria-label="t.manual.ratio">
          <button v-for="ratio in ratioOptions" :key="ratio.label" class="tchip" type="button" :class="{ 'is-on': s.width === ratio.width && s.height === ratio.height }" :aria-pressed="s.width === ratio.width && s.height === ratio.height" @click="setRatio(ratio)">
            <span><i class="gman__ratio" :style="{ aspectRatio: `${ratio.width} / ${ratio.height}` }" />{{ ratio.label }}</span>
          </button>
          <button class="gen-ibtn" type="button" :aria-label="t.manual.swap" :title="t.manual.swap" @click="swapSize">
            <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5h9M8.500 2.500 11 5 8.500 7.500M12 9H3M5.500 6.500 3 9l2.500 2.500" /></svg>
          </button>
        </div>

        <div class="gman__grid">
          <GenSlider v-model="s.width" :min="128" :max="gen.model.value.maxSize" :step="16" :label="t.manual.width" />
          <GenSlider v-model="s.height" :min="128" :max="gen.model.value.maxSize" :step="16" :label="t.manual.height" />
          <GenSlider v-model="s.steps" :min="1" :max="150" :step="1" label="Steps" />
          <GenSlider v-model="s.cfg" :min="0" :max="30" :step="0.1" label="CFG" />
          <!-- Krea 2 在 CFG 1 時以 NAG 套用負向提示詞；其他 CFG 照一般方式使用，不需要這個強度 -->
          <GenSlider v-if="gen.usesNag.value && Math.abs(s.cfg - 1) < 1e-6" :model-value="s.negativeStrength ?? NAG_STRENGTH" :min="0" :max="20" :step="0.1" :label="t.manual.negativeStrength" :title="t.manual.negativeStrengthHint" @update:model-value="(value: number) => (s.negativeStrength = value)" />
          <GenSlider v-if="isCheckpoint" :model-value="s.clipSkip ?? 1" :min="1" :max="12" :step="1" :label="ck.clipSkip" :title="ck.clipSkipHint" @update:model-value="(value: number) => (s.clipSkip = value)" />
          <GenSlider v-if="usesDenoise" v-model="s.denoise" :min="0" :max="1" :step="0.01" label="Denoise" />
          <template v-if="s.mode === 'reference'">
            <GenSlider v-model="s.guidance" :min="0" :max="20" :step="0.1" label="Guidance" />
            <GenSlider v-model="s.referenceStrength" :min="0" :max="3" :step="0.05" label="Reference strength" />
          </template>
          <GenSlider v-if="poseActive" v-model="recipe.images.pose!.strength" :min="0" :max="1" :step="0.01" :label="t.manual.poseDenoise" />
          <GenSlider v-model="recipe.batch" :min="1" :max="8" :step="1" :label="t.manual.batch" />

          <div class="gen-field">
            <span>Seed</span>
            <div class="gman__seed">
              <input class="gsl__num" type="number" min="-1" max="4294967295" step="1" :value="recipe.seed" aria-label="Seed" @change="onSeed" />
              <button class="tchip" type="button" :class="{ 'is-on': recipe.seed === -1 }" :aria-pressed="recipe.seed === -1" @click="recipe.seed = -1">
                <span>{{ t.common.random }}</span>
              </button>
            </div>
          </div>

          <div class="gen-field">
            <span>Sampler</span>
            <div class="gman__pad"><GenSelect v-model="s.sampler" :options="samplerOptions" label="Sampler" /></div>
          </div>
          <div class="gen-field">
            <span>Scheduler</span>
            <div class="gman__pad"><GenSelect v-model="s.scheduler" :options="schedulerOptions" label="Scheduler" /></div>
          </div>
        </div>
      </section>

      <!-- 批次變體：平常收著 -->
      <section class="gen-sec gman__variants" :class="{ 'is-open': variantsOpen }">
        <button class="gman__fold gman__fold--sec" type="button" :aria-expanded="variantsOpen" @click="variantsOpen = !variantsOpen">
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
          {{ t.manual.variants }}
          <em v-if="recipe.variants.length">{{ recipe.variants.length }}</em>
        </button>
        <template v-if="variantsOpen">
          <ul v-if="recipe.variants.length" class="gman__varlist">
            <li v-for="(variant, i) in recipe.variants" :key="variant.uid">
              <input v-model="variant.text" class="gen-input gen-input--mono" type="text" maxlength="300" spellcheck="false" :placeholder="t.manual.variantPlaceholder" :aria-label="`${t.manual.variants} ${i + 1}`" />
              <label>
                <span>{{ t.manual.tasks }}</span>
                <input v-model.number="variant.count" class="gsl__num" type="number" min="1" max="20" step="1" @change="variant.count = Math.min(20, Math.max(1, Math.round(Number(variant.count)) || 1))" />
              </label>
              <button class="gen-ibtn" type="button" :aria-label="`${t.common.remove} ${i + 1}`" :title="t.common.remove" @click="recipe.variants.splice(i, 1)">
                <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
              </button>
            </li>
          </ul>
          <div class="gman__btns">
            <button class="btn" type="button" @click="addVariant">
              <span>
                <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
                {{ t.manual.addVariant }}
              </span>
            </button>
          </div>
        </template>
      </section>
    </section>

    <!-- 右欄：成果 -->
    <section class="gman__result">
      <div class="gman__stage gen-fit">
        <template v-if="shown">
          <button v-if="shown.image.done" :key="shown.image.id" class="gman__big gen-fit__img" type="button" :style="{ '--ar': shown.image.ratio }" :aria-label="t.round.zoom" @click="genUi.lightbox = shown.image.id">
            <!-- 示意圖；串接後換成 <img> -->
            <i :style="{ background: artwork(shown.image.hue, shown.image.art) }" />
          </button>
          <div v-else-if="shown.image.failure" class="gman__failure">
            <GenFailure :message="shown.image.failure" :status="shown.image.jobStatus" :context="t.round.title(shown.round.no) + ' · ' + shown.round.model" />
          </div>
          <div v-else class="gman__big gen-fit__img" :style="{ '--ar': shown.image.ratio }" role="status">
            <GenProgress :image="shown.image" />
          </div>
        </template>
        <!-- 還沒有成果：先看這個尺寸的畫布比例 -->
        <div v-else class="gman__canvas gen-fit__img" :style="{ '--ar': s.width / s.height }">
          <b>{{ s.width }} × {{ s.height }}</b>
        </div>
      </div>

      <p v-if="shown" class="gman__meta">
        <b>{{ t.round.title(shown.round.no) }} #{{ shown.index + 1 }}</b>
        <span v-if="shown.round.version">v{{ shown.round.version }}</span>
        <span>{{ shown.round.width }} × {{ shown.round.height }}</span>
        <span>seed {{ shown.image.seed }}</span>
        <button v-if="gen.active.value" class="gen-link" type="button" @click="emit('ai')">{{ t.manual.askAi }}</button>
      </p>

      <div v-if="newestFirst.length" class="gman__strip gen-scroll" role="group" :aria-label="t.manual.results">
        <button
          v-for="x in newestFirst"
          :key="x.image.id"
          type="button"
          :aria-pressed="x.image.id === shown?.image.id"
          :class="{ 'is-on': x.image.id === shown?.image.id, 'is-wait': !x.image.done && !x.image.failure }"
          :aria-label="`${t.round.title(x.round.no)} #${x.index + 1}`"
          :title="`${t.round.title(x.round.no)} #${x.index + 1}`"
          @click="selectedId = x.image.id"
        >
          <i v-if="x.image.done" :style="{ background: tileArt(x.image.hue, x.image.art) }" />
          <b v-else-if="x.image.failure" class="gman__error-mark">!</b>
          <GenProgress v-else :image="x.image" thumbnail />
        </button>
      </div>

      <!-- 還不能生成的原因與提醒，附一鍵修正；沒有問題時整塊不出現 -->
      <div v-if="issueRows.length" :id="ISSUES_ID" class="gman__issues gen-scroll" role="status">
        <section v-for="group in issueGroups" :key="group.key" class="gman__issuegroup" :class="{ 'is-block': group.key === 'block' }">
          <h4>{{ group.title }}</h4>
          <ul>
            <li v-for="(row, i) in group.rows" :key="`${row.issue.code}-${i}`">
              <p>{{ describe(row.issue) }}</p>
              <span v-if="row.fixes.length" class="gman__fixes">
                <button v-for="fix in row.fixes" :key="fix" class="btn" type="button" @click="gen.applyFix(fix, row.issue)">
                  <span>{{ r.fixes[fix] }}</span>
                </button>
              </span>
            </li>
          </ul>
        </section>
      </div>

      <!-- 固定在底部的送出列 -->
      <footer class="gman__submit">
        <p>
          <b>{{ gen.model.value.name }}</b>
          <span>{{ s.width }} × {{ s.height }}<i />{{ t.manual.summary(gen.totals.value.images, gen.totals.value.tasks) }}</span>
        </p>
        <button class="btn btn--solid" type="button" :disabled="sending || blockRows.length > 0" :aria-busy="sending" :aria-describedby="issueRows.length ? ISSUES_ID : undefined" @click="submit">
          <span>
            {{ t.manual.submit }}
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h7.500M6.500 2.500 10 6 6.500 9.500" /></svg>
          </span>
        </button>
      </footer>
    </section>

    <!-- 抽屜：從配方欄的右緣滑出來，蓋在成果欄上 -->
    <div class="gman__drawers">
      <Transition name="gdrawer" :duration="drawerMs">
        <GenBuilder v-if="genUi.drawer === 'builder'" key="builder" />
        <GenLoraPicker v-else-if="genUi.drawer === 'loras'" key="loras" />
      </Transition>
    </div>
  </div>
</template>

<style>
.gman {
  display: grid;
  grid-template-columns: clamp(240px, 17vw, 290px) minmax(0, 1fr) minmax(340px, 34%);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}

/* ---------- 左欄 ---------- */
.gman__left {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-height: 0;
  padding: 18px 14px 32px var(--gutter);
  overflow-y: auto;
  border-right: 1px solid var(--line-strong);
  background: var(--card);
}

/* 正在編輯哪一份：某一場對話的配方，或還沒開對話的草稿 */
.gman__ws {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: -8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.gman__ws i {
  flex: none;
  width: 7px;
  height: 7px;
  background: var(--accent);
  transform: skewX(-10deg);
}

.gman__ws.is-draft i {
  background: none;
  box-shadow: inset 0 0 0 1.5px var(--text-3);
}

.gman__ws span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__models {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 5px;
}

.gman__models button {
  padding: 8px 12px 9px;
  border: 1px solid var(--line-strong);
  text-align: left;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.gman__models button > span {
  display: flex;
  flex-direction: column;
  transform: skewX(10deg);
}

.gman__models strong {
  font-family: var(--font-display);
  font-size: 14.5px;
  line-height: 1.3;
  color: var(--text);
}

.gman__models small {
  font-family: var(--font-display);
  font-size: 11.5px;
  color: var(--text-3);
}

.gman__models button:hover {
  border-color: var(--accent);
}

.gman__models button.is-on {
  border-color: var(--accent);
  background: var(--accent);
}

.gman__models button.is-on strong,
.gman__models button.is-on small {
  color: var(--on-accent);
}

/* 已下載的模型：檔名可能很長，單行截斷，完整名稱在提示裡 */
.gman__models + .gman__subh {
  margin: 12px 0 6px;
  padding-left: 5px;
}

.gman__checkpoints button > span {
  min-width: 0;
}

.gman__checkpoints strong,
.gman__checkpoints small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__modes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.gman__stage2 {
  margin-top: 11px;
  padding-left: 4px;
}

/* 選定的生成方式需要哪些圖 */
.gman__needs {
  margin-top: 8px;
  padding-left: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-2);
}

.gman__char {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  text-align: left;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.gman__char:hover,
.gman__char:focus-visible {
  border-color: var(--accent);
}

.gman__char.is-empty {
  justify-content: center;
  border-style: dashed;
  background: color-mix(in srgb, var(--text) 4%, transparent);
  font-size: 13px;
  color: var(--text-2);
}

.gman__char.is-empty:hover {
  color: var(--accent);
}

.gman__char i {
  flex: none;
  align-self: stretch;
  width: 44px;
  clip-path: polygon(0 0, 100% 0, 74% 100%, 0 100%);
}

.gman__char span {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 6px 8px 6px 0;
}

.gman__char strong {
  overflow: hidden;
  font-size: 13.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__char code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

/* 出場角色：每位一列，可移除 */
.gman__member-card {
  position: relative;
}

.gman__member:has(.gman__x) .gman__char {
  padding-right: 36px;
}

.gman__member + .gman__member {
  margin-top: 6px;
}

.gman__x {
  position: absolute;
  top: 50%;
  right: 8px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--text-3);
  translate: 0 -50%;
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}

.gman__x:hover {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}

.gman__cast-add {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 30px;
  margin-top: 6px;
  border: 1px dashed var(--line-strong);
  font-size: 12.5px;
  color: var(--text-2);
}

.gman__cast-add:hover {
  border-color: var(--accent);
  color: var(--accent);
}

/* 斜向的控制項左右各留一點空間 */
.gman__pad {
  padding: 0 4px;
}

/* ---------- 中欄：配方 ---------- */
.gman__recipe {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 26px;
  min-width: 0;
  min-height: 0;
  padding: 18px 18px 56px 26px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  border-right: 1px solid var(--line-strong);
  background: var(--bg);
}

.gman__recipe > * {
  flex: none;
}

.gman__builderbtn {
  height: 30px;
  margin: -4px 4px -4px auto;
  font-family: var(--font-display);
  font-weight: 600;
}

.gen-area.gman__positive {
  min-height: 132px;
  max-height: 340px;
}

.gman__neg {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 10px;
}

/* 可收合區塊的標題列 */
.gman__fold {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12.5px;
  text-align: left;
  color: var(--text-2);
  transition: color 0.15s;
}

.gman__fold:hover {
  color: var(--accent);
}

.gman__fold svg {
  flex: none;
  transition: rotate 0.25s var(--ease-out);
}

.gman__fold[aria-expanded='true'] svg {
  rotate: 90deg;
}

.gman__fold small {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.gman__fold--sec {
  font-size: 14px;
  font-weight: 900;
  color: var(--text);
}

.gman__fold--sec em {
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  line-height: 18px;
  color: var(--on-accent);
  background: var(--accent);
}

.gman__negoff {
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-3);
}

.gman__slots {
  --gslot-h: 150px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 150px));
  gap: 10px;
}

/* 送進生成的圖片格：上方一行標出角色，必要而空著時用警示色框起來 */
.gman__slot {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.gman__slottag {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 7px;
  min-height: 18px;
  padding: 0 12px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--text-3);
}

.gman__slottag b {
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  font-size: 10.5px;
  font-weight: 700;
  line-height: 16px;
  color: var(--text-2);
}

.gman__slot.is-missing .gman__slottag b {
  border-color: var(--warn);
  color: var(--warn);
}

.gman__slot.is-missing .gslot__card {
  border-color: var(--warn);
  background: color-mix(in srgb, var(--warn) 8%, transparent);
  color: var(--warn);
}

.gman__slot.is-missing .gslot__card:hover,
.gman__slot.is-missing .gslot__card:focus-visible {
  border-color: var(--accent);
  color: var(--accent);
}

/* 只給助手看的圖：唯讀的小列 */
.gman__observe {
  margin-top: 16px;
}

.gman__subh {
  margin-bottom: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-2);
}

.gman__obslist {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gman__obslist li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 6px 10px 7px 6px;
  border-left: 2px solid var(--line-strong);
  background: var(--card);
}

.gman__obsthumb {
  flex: none;
  width: 40px;
  height: 52px;
  background: var(--bg-raise);
}

.gman__obsbody {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gman__obsname {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.gman__obsname strong {
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__obsname small {
  flex: none;
  font-size: 11.5px;
  color: var(--text-3);
}

.gman__obshint {
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--text-3);
}

.gman__useas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 6px;
  margin-top: 5px;
  font-size: 12px;
  color: var(--text-2);
}

/* 基底不同而不能打開的 LoRA */
.gman__loras .lform__check.is-locked {
  cursor: not-allowed;
}

.gman__loras .lform__check.is-locked i {
  border-style: dashed;
  opacity: 0.6;
}

.gman__count {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

/* 採樣與尺寸 */
.gman__ratios {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 14px;
  padding-left: 3px;
}

/* 比例的小圖示 */
.tchip i.gman__ratio {
  width: auto;
  height: 12px;
  border: 1.5px solid currentColor;
  border-radius: 0;
  background: none;
}

.gman__ratios .gen-ibtn {
  margin-left: 6px;
}

.gman__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 14px 22px;
}

.gman__seed {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 4px;
}

.gman__seed .gsl__num {
  flex: 1;
  min-width: 0;
  height: 32px;
}

/* 批次變體 */
.gman__variants {
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.gman__varlist {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 12px 0 10px;
  padding: 0;
  list-style: none;
}

.gman__varlist li {
  display: flex;
  align-items: center;
  gap: 10px;
}

.gman__varlist .gen-input {
  flex: 1;
  min-width: 0;
}

.gman__varlist label {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--text-3);
}

.gman__varlist .gsl__num {
  width: 58px;
  height: 32px;
}

.gman__variants.is-open > .gman__btns {
  margin-top: 12px;
}

.gman__variants.is-open > .gman__varlist + .gman__btns {
  margin-top: 0;
}

/* ---------- 右欄：成果 ---------- */
.gman__result {
  grid-column: 3;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--card);
}

.gman__stage {
  flex: 1;
  min-height: 0;
  margin: 18px var(--gutter) 0 20px;
}
.gman__failure { width: 100%; max-height: 100%; overflow: auto; }
.gman__error-mark { color: var(--bad) }

.gman__big {
  position: relative;
  overflow: hidden;
  background: var(--bg-raise);
}

button.gman__big {
  cursor: zoom-in;
}

.gman__big > i {
  position: absolute;
  inset: 0;
  animation: ground-reveal 0.45s var(--ease-out);
}

/* 空的畫布：只有這個尺寸的外框 */
.gman__canvas {
  display: grid;
  place-items: center;
  border: 1px dashed var(--line-strong);
  background: repeating-linear-gradient(-45deg, transparent 0 11px, var(--line) 11px 12px);
  transition: aspect-ratio 0.3s;
}

.gman__canvas b {
  padding: 2px 12px;
  font-family: var(--font-display);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
  background: var(--card);
}

.gman__meta {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  padding: 10px var(--gutter) 0 20px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gman__meta b {
  font-family: var(--font-sans);
  font-size: 13.5px;
  color: var(--text);
}

.gman__meta .gen-link {
  margin-left: auto;
  font-family: var(--font-sans);
}

.gman__strip {
  flex: none;
  display: flex;
  gap: 4px;
  margin: 10px var(--gutter) 0 20px;
  padding-bottom: 6px;
  overflow-x: auto;
}

.gman__strip button {
  position: relative;
  flex: none;
  width: 50px;
  height: 66px;
  overflow: hidden;
  outline: 0 solid var(--accent);
  outline-offset: -3px;
  background: var(--bg-raise);
  transition: outline-width 0.12s;
}

.gman__strip button.is-on,
.gman__strip button:focus-visible {
  outline-width: 3px;
}

.gman__strip button.is-wait {
  background: repeating-linear-gradient(-45deg, transparent 0 6px, var(--line) 6px 7px);
  animation: badge-pulse 1.1s ease-in-out infinite;
}

.gman__strip i {
  position: absolute;
  inset: 0;
}

/* 送出列上方的問題清單：細的左側色條、一般字色，不搶畫面 */
.gman__issues {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 40%;
  margin: 12px var(--gutter) 0 20px;
  overflow-y: auto;
}

.gman__issuegroup {
  --tone: var(--text-3);
  padding: 8px 12px 9px;
  border-left: 3px solid var(--tone);
  background: color-mix(in srgb, var(--tone) 6%, transparent);
}

.gman__issuegroup.is-block {
  --tone: var(--warn);
}

.gman__issuegroup h4 {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}

.gman__issuegroup ul {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.gman__issuegroup li {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-2);
}

.gman__fixes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-left: 3px;
}

.gman__fixes .btn {
  height: 26px;
  padding: 0 10px;
  font-size: 12px;
}

.gman__submit {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 12px;
  padding: 12px calc(var(--gutter) + 4px) 14px 20px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.gman__submit p {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.gman__submit b {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gman__submit p span {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.gman__submit p i {
  width: 1px;
  height: 10px;
  background: var(--line-strong);
  transform: skewX(-10deg);
}

.gman__submit .btn {
  flex: none;
  height: 40px;
  padding: 0 22px;
  font-size: 14.5px;
}

/* ---------- 抽屜 ---------- */

/* 疊在成果欄上、超出的部分裁掉：抽屜看起來就是從配方欄的右緣後面滑出來 */
.gman__drawers {
  grid-column: 3;
  grid-row: 1;
  position: relative;
  z-index: 2;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  pointer-events: none;
}

.gdrawer {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--line-strong);
  background: var(--bg-raise);
  box-shadow: var(--lift);
  pointer-events: auto;
}

.gdrawer__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px 12px 24px;
}

.gdrawer__head h2 {
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 700;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gdrawer__head em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.gdrawer__head .gen-ibtn {
  margin-left: auto;
}

.gdrawer__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 14px 20px 24px 24px;
  overflow-y: auto;
}

.gdrawer__body > * {
  flex: none;
}

.gdrawer__foot {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px calc(var(--gutter) + 4px) 14px 24px;
  border-top: 1px solid var(--line-strong);
  background: var(--card-hover);
}

.gdrawer-enter-active,
.gdrawer-leave-active {
  transition:
    translate var(--dur-slide) var(--ease-out),
    opacity var(--dur-base);
}

.gdrawer-leave-active {
  transition-timing-function: var(--ease-io), linear;
}

.gdrawer-enter-from,
.gdrawer-leave-to {
  translate: -100% 0;
}

/* 兩個抽屜互換時，離開的那個直接淡掉，不要兩片一起滑 */
.gdrawer-leave-active:not(:only-child) {
  opacity: 0;
  translate: 0 0;
}

@media (max-width: 1180px) {
  .gman {
    grid-template-columns: 228px minmax(0, 1fr) minmax(300px, 32%);
  }
}

@media (max-width: 900px) {
  /* 窄畫面：三欄上下排，整頁一起捲；抽屜蓋滿整個畫面 */
  .gman {
    display: block;
    overflow-y: auto;
  }

  .gman__left,
  .gman__recipe {
    overflow: visible;
    padding: 18px var(--gutter);
    border-right: 0;
    border-bottom: 1px solid var(--line-strong);
  }

  .gman__stage {
    height: 420px;
    flex: none;
  }

  .gman__drawers {
    position: fixed;
    inset: var(--bar-h) 0 0;
    z-index: 12;
  }
}
</style>
