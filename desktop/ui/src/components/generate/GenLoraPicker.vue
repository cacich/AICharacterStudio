<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { recipeLoraInfo, useGenerateStore } from '../../data/generateStore'
import { CHECKPOINT_BASE, compatible, familyLabel, isKnown } from '../../shared/modelFamilies'
import { text as checkpointText } from '../../i18n/sections/checkpointModels'
import { LORA_BASES, LORA_TYPES, useLorasStore, type Lora } from '../../data/lorasStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import { artwork } from '../refs/art'
import { genUi, notify } from './genUi'

const t = text
const m = messages
const gen = useGenerateStore()
const { state } = useLorasStore()

/* ---------- 篩選：類型、基底模型、搜尋；數量是套用其他條件之後的 ---------- */
const FACETS = ['type', 'base'] as const
type Facet = (typeof FACETS)[number]

/** 已下載的模型：LoRA 依家族判斷，不看目錄上的基底標籤 */
const byFamily = computed(() => gen.model.value.loraBase === CHECKPOINT_BASE)
const ck = checkpointText
/** 目前模型的架構家族名稱（篩選鈕上顯示）：LoRA 相不相容看架構，不看變體 */
const familyName = computed(() => familyLabel(gen.modelFamily.value))

const filters = reactive({
  q: '',
  type: [] as string[],
  // 一打開先只看目前模型能用的：內建模型看基底，已下載的模型看家族
  base: gen.model.value.loraBase && gen.model.value.loraBase !== CHECKPOINT_BASE ? [gen.model.value.loraBase] : ([] as string[]),
  compatible: true,
})

/** 這個 LoRA 能不能掛在目前選的已下載模型上（家族判斷不出來的算可以） */
const fits = (lora: Lora) => compatible(gen.modelFamily.value, lora.family)

const pick: Record<Facet, (lora: Lora) => string[]> = { type: (l) => (l.type ? [l.type] : []), base: (l) => (l.base ? [l.base] : []) }
/** 還沒整理的檔案沒有類型與基底，不放進來；已下載的模型只看家族，放在 LoRA 資料夾的都算 */
const pool = computed(() => state.loras.filter((l) => l.organized || byFamily.value))
const tokens = computed(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean))

function passes(lora: Lora, skip?: Facet) {
  if (tokens.value.length) {
    const hay = [lora.name, lora.author, lora.base, ...lora.triggers, ...lora.tags].filter(Boolean).join('\n').toLowerCase()
    if (!tokens.value.every((token) => hay.includes(token))) return false
  }
  if (byFamily.value && filters.compatible && !fits(lora)) return false
  return FACETS.every((key) => key === skip || !filters[key].length || pick[key](lora).some((v) => filters[key].includes(v)))
}

function facet(key: Facet) {
  const tally = new Map<string, number>()
  for (const lora of pool.value) {
    if (!passes(lora, key)) continue
    for (const v of pick[key](lora)) tally.set(v, (tally.get(v) ?? 0) + 1)
  }
  return tally
}

const typeCounts = computed(() => facet('type'))
const baseCounts = computed(() => facet('base'))
const list = computed(() => pool.value.filter((l) => passes(l)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.uses - a.uses))

function toggleIn(listOf: string[], value: string) {
  const i = listOf.indexOf(value)
  if (i < 0) listOf.push(value)
  else listOf.splice(i, 1)
}

/* ---------- 加入／移除 ---------- */
const inStack = (lora: Lora) => gen.settings.value.loras.find((l) => l.name === lora.name || recipeLoraInfo(l.name)?.id === lora.id)

function toggle(lora: Lora) {
  const existing = inStack(lora)
  if (existing) {
    gen.removeLora(existing.uid)
    notify(t.value.loraPicker.removedToast(lora.name))
  } else {
    gen.addLora(lora.name, lora.strength, gen.model.value.clip ? lora.clip : lora.strength)
    notify(t.value.loraPicker.addedToast(lora.name))
  }
}

const search = ref<HTMLInputElement>()
onMounted(async () => {
  await nextTick()
  search.value?.focus()
})
</script>

<!-- LoRA 挑選：已經在組合裡的會標示，再點一次就移除 -->
<template>
  <section class="gdrawer glora" role="dialog" :aria-label="t.loraPicker.title">
    <header class="gdrawer__head">
      <h2>{{ t.loraPicker.title }}</h2>
      <em>{{ t.loraPicker.count(list.length, pool.length) }}</em>
      <button class="gen-ibtn" type="button" :aria-label="t.common.close" :title="t.common.close" @click="genUi.drawer = null">
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </header>

    <div class="glora__filters">
      <label class="rsearch">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
        <input ref="search" v-model="filters.q" type="search" :placeholder="t.loraPicker.search" :aria-label="t.loraPicker.search" spellcheck="false" />
        <button v-if="filters.q" type="button" :aria-label="m.refs.clearSearch" :title="m.refs.clearSearch" @click="filters.q = ''">
          <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </label>

      <div v-if="byFamily && isKnown(gen.modelFamily.value)" class="glora__facet" role="group" :aria-label="ck.compatibleOnly(familyName)">
        <button class="tchip glora__fits" type="button" :class="{ 'is-on': filters.compatible }" :aria-pressed="filters.compatible" @click="filters.compatible = !filters.compatible">
          <span>{{ ck.compatibleOnly(familyName) }}</span>
        </button>
      </div>

      <div class="glora__facet" role="group" :aria-label="t.loraPicker.base">
        <em>{{ t.loraPicker.base }}</em>
        <button
          v-for="base in LORA_BASES"
          :key="base"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.base.includes(base), 'is-zero': !baseCounts.get(base) }"
          :aria-pressed="filters.base.includes(base)"
          @click="toggleIn(filters.base, base)"
        >
          <span>{{ base }}<em>{{ baseCounts.get(base) ?? 0 }}</em></span>
        </button>
      </div>

      <div class="glora__facet" role="group" :aria-label="t.loraPicker.type">
        <em>{{ t.loraPicker.type }}</em>
        <button
          v-for="type in LORA_TYPES"
          :key="type"
          class="tchip"
          type="button"
          :class="{ 'is-on': filters.type.includes(type), 'is-zero': !typeCounts.get(type) }"
          :aria-pressed="filters.type.includes(type)"
          @click="toggleIn(filters.type, type)"
        >
          <span>{{ m.lora.types[type] }}<em>{{ typeCounts.get(type) ?? 0 }}</em></span>
        </button>
      </div>
    </div>

    <ul class="gdrawer__body glora__list gen-scroll">
      <li v-for="lora in list" :key="lora.id" :class="{ 'is-in': inStack(lora) }">
        <!-- 封面示意圖；串接後換成 <img> -->
        <i class="glora__cover" :style="{ background: artwork(lora.hue, lora.seed, 'cover') }" />
        <div class="glora__text">
          <strong>{{ lora.name }}</strong>
          <p>
            <span v-if="lora.type">{{ m.lora.types[lora.type] }}</span>
            <span v-if="byFamily" :class="{ 'is-warn': !fits(lora) }">{{ lora.family && lora.family !== 'unknown' ? familyLabel(lora.family) : ck.familyUnknownTag }}</span>
            <span v-else :class="{ 'is-warn': lora.base !== gen.model.value.loraBase }">{{ lora.base }}</span>
            <span class="glora__num">{{ lora.strength.toFixed(2) }}</span>
          </p>
          <code v-if="lora.triggers.length">{{ lora.triggers.join(', ') }}</code>
        </div>
        <button class="btn" type="button" :class="{ 'btn--solid': !inStack(lora) }" :aria-pressed="!!inStack(lora)" @click="toggle(lora)">
          <span>
            <svg v-if="inStack(lora)" viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 7.5 5.5 10.500 11.500 3.500" /></svg>
            {{ inStack(lora) ? t.loraPicker.added : t.loraPicker.add }}
          </span>
        </button>
      </li>
      <li v-if="!list.length" class="glora__empty">{{ t.loraPicker.empty }}</li>
    </ul>
  </section>
</template>

<style>
.glora__filters {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 0 20px 12px 24px;
  border-bottom: 1px solid var(--line-strong);
}

.glora__filters .rsearch {
  flex: none;
  max-width: none;
  margin: 0 4px;
}

.glora__facet {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding-left: 3px;
}

.glora__facet > em {
  min-width: 34px;
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

.gdrawer__body.glora__list {
  gap: 6px;
  margin: 0;
  list-style: none;
}

.glora__list li {
  flex: none;
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding-right: 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  background: var(--card-hover);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.glora__list li.is-in {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--card-hover));
}

.glora__cover {
  align-self: stretch;
  min-height: 62px;
  clip-path: polygon(0 0, 100% 0, 78% 100%, 0 100%);
}

.glora__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 7px 0;
}

.glora__text strong {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.glora__text p {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  font-size: 12px;
  color: var(--text-2);
}

.glora__text p .is-warn {
  color: var(--warn);
}

.glora__num {
  font-family: var(--font-display);
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}

.glora__text code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.glora__list li.glora__empty {
  display: block;
  padding: 60px 20px;
  border: 0;
  background: none;
  font-size: 13px;
  text-align: center;
  color: var(--text-2);
}
</style>
