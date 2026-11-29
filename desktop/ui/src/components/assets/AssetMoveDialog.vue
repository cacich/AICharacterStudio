<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { closeDialog } from '../../composables/motion'
import { ASSET_SOURCES, type AssetSource, type TrainAsset } from '../../data/assetsStore'
import { messages } from '../../i18n'
import { text as tt } from '../../i18n/sections/training'
import { artwork } from '../refs/art'
import CharacterPicker, { type PickItem } from './CharacterPicker.vue'

/** 把選取的素材移到其他角色，或改放到另一個來源分類 */
const props = defineProps<{
  assets: Pick<TrainAsset, 'id' | 'hue' | 'art' | 'thumbnailUrl' | 'source'>[]
  /** 我的產出：整批生成產出移到其他角色，不能改來源分類 */
  outputs?: boolean
  /** 生成產出不能直接移動，這裡只用來提示略過幾張 */
  skipped: number
  items: PickItem[]
  current: string
  recent: string[]
  move: (target: string, source: AssetSource | undefined) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()

const m = messages
const dialog = ref<HTMLDialogElement>()
const target = ref(props.current)
const source = ref<AssetSource | ''>('')
const busy = ref(false)
const MAX = 8
const targetName = computed(() => props.items.find((c) => c.key === target.value)?.name ?? '')
const changes = computed(() => target.value !== props.current || (!!source.value && props.assets.some((a) => a.source !== source.value)))

onMounted(() => dialog.value?.showModal())
const finish = () => closeDialog(dialog.value, () => emit('close'))
function leave() {
  if (!busy.value) finish()
}
async function confirm() {
  if (!changes.value || !props.assets.length || busy.value) return
  busy.value = true
  try {
    await props.move(target.value, source.value || undefined)
  } finally {
    await finish()
  }
}
</script>

<template>
  <dialog ref="dialog" class="tamove" :aria-label="outputs ? tt.move.outputsOpen : tt.move.title(assets.length)" @cancel.prevent="leave">
    <header class="tamove__head">
      <h2>{{ outputs ? tt.move.outputsOpen : tt.move.title(assets.length) }}</h2>
      <div class="tamove__thumbs">
        <i v-for="a in assets.slice(0, MAX)" :key="a.id" :style="a.thumbnailUrl ? { backgroundImage: `url(${a.thumbnailUrl})` } : { background: artwork(a.hue, a.art) }" />
        <b v-if="assets.length > MAX">+{{ assets.length - MAX }}</b>
      </div>
    </header>

    <div class="tamove__body">
      <section class="tamove__chars">
        <h3>{{ tt.move.character }}</h3>
        <CharacterPicker v-model="target" :items="items" :recent="recent" autofocus />
      </section>
      <section v-if="outputs" class="tamove__side">
        <p class="tamove__to">
          <span>{{ tt.importer.target }}</span>
          <b>{{ targetName }}</b>
        </p>
        <p class="tamove__note">{{ tt.move.outputsNote(assets.length) }}</p>
      </section>
      <section v-else class="tamove__side">
        <h3>{{ tt.move.source }}</h3>
        <div class="ta__chips" role="radiogroup" :aria-label="tt.move.source">
          <button class="tchip" type="button" role="radio" :class="{ 'is-on': !source }" :aria-checked="!source" @click="source = ''"><span>{{ tt.move.keepSource }}</span></button>
          <button v-for="s in ASSET_SOURCES" :key="s" class="tchip" type="button" role="radio" :class="{ 'is-on': source === s }" :aria-checked="source === s" @click="source = s">
            <span>{{ m.assets.sources[s] }}</span>
          </button>
        </div>
        <p class="tamove__to">
          <span>{{ tt.importer.target }}</span>
          <b>{{ targetName }}</b>
          <i>›</i>
          <b>{{ source ? m.assets.sources[source] : tt.move.keepSource }}</b>
        </p>
        <p class="tamove__note">{{ tt.move.note }}</p>
        <p v-if="target !== current" class="tamove__note">{{ tt.move.triggerNote }}</p>
        <p v-if="skipped" class="tamove__warn">{{ tt.move.generated(skipped) }}</p>
      </section>
    </div>

    <footer class="tamove__foot">
      <button class="btn" type="button" :disabled="busy" @click="leave"><span>{{ tt.move.cancel }}</span></button>
      <button class="btn btn--solid" type="button" :disabled="!changes || !assets.length || busy" @click="confirm"><span>{{ assets.length ? tt.move.confirm : tt.move.nothing }}</span></button>
    </footer>
  </dialog>
</template>

<style>
.tamove { margin: auto; padding: 18px 20px 0; width: min(760px, 94vw); height: min(620px, 90vh); display: flex; flex-direction: column; gap: 14px; color: var(--text); background: var(--card); border: 1px solid var(--line-strong); border-top: 3px solid var(--accent) }
.tamove:not([open]) { display: none }
.tamove::backdrop { background: #0a0d14cc }
.tamove h2 { font-size: 20px; font-weight: 900; transform: skewX(-8deg); transform-origin: left bottom }
.tamove h3 { margin: 0 0 8px; font-size: 12.5px; font-weight: 400; color: var(--text-2) }
.tamove__thumbs { display: flex; gap: 5px; margin-top: 10px }
.tamove__thumbs i, .tamove__thumbs b { flex: none; width: 46px; height: 46px; background-size: cover; background-position: center }
.tamove__thumbs b { display: grid; place-items: center; font-family: var(--font-display); font-size: 13px; color: var(--text-2); background: var(--card-hover) }
.tamove__body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px }
.tamove__chars { display: flex; flex-direction: column; min-height: 0 }
.tamove__chars .chpick { flex: 1 }
.tamove__side { display: flex; flex-direction: column; gap: 10px }
.tamove__side h3 { margin: 0 }
.tamove__to { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-top: 6px; padding: 10px 12px; border-left: 3px solid var(--accent); background: color-mix(in srgb, var(--accent) 7%, transparent); font-size: 13px }
.tamove__to span { width: 100%; font-size: 11.5px; color: var(--text-3) }
.tamove__to i { font-style: normal; color: var(--text-3) }
.tamove__note { font-size: 12.5px; line-height: 1.6; color: var(--text-2) }
.tamove__warn { padding: 8px 10px; border-left: 3px solid var(--warn); font-size: 12.5px; line-height: 1.6; background: color-mix(in srgb, var(--warn) 10%, transparent) }
.tamove__foot { display: flex; justify-content: flex-end; gap: 8px; margin: 0 -20px; padding: 12px 20px 16px; border-top: 1px solid var(--line) }
@media (max-width: 700px) { .tamove { height: 92vh } .tamove__body { grid-template-columns: 1fr; grid-template-rows: minmax(200px, 1fr) auto } }
</style>
