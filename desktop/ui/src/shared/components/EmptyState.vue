<script setup lang="ts">
/**
 * 清單的空狀態：標題、說明與下一步按鈕。
 * 「還沒有資料」與「篩選後沒有結果」由呼叫的清單判斷，傳入不同的文字與按鈕。
 * 按鈕放在預設插槽：主要的一顆用 .btn.btn--solid，次要的用 .btn，按鈕內層包 <span>。
 */
withDefaults(
  defineProps<{
    title: string
    hint?: string
    /** 側欄或小區塊用的較小版本 */
    compact?: boolean
    /** 標題層級，配合所在區塊的標題結構 */
    level?: 2 | 3 | 4
  }>(),
  { hint: undefined, compact: false, level: 3 },
)
</script>

<template>
  <div class="estate" :class="{ 'is-compact': compact }">
    <component :is="`h${level}`" class="estate__title">{{ title }}</component>
    <p v-if="hint" class="estate__hint">{{ hint }}</p>
    <div v-if="$slots.default" class="estate__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.estate {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 90px 20px;
  text-align: center;
}

.estate__title {
  margin: 0;
  font-size: 22px;
  font-weight: 900;
  transform: skewX(-10deg);
}

.estate__hint {
  max-width: 34em;
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
  text-wrap: pretty;
}

.estate__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 10px;
}

/* 側欄、歷史面板、快照清單這類小區塊 */
.estate.is-compact {
  gap: 4px;
  padding: 36px 14px;
}

.estate.is-compact .estate__title {
  font-size: 15px;
}

.estate.is-compact .estate__hint {
  font-size: 12px;
}

.estate.is-compact .estate__actions {
  margin-top: 8px;
}
</style>
