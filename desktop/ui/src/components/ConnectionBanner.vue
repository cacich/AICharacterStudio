<script setup lang="ts">
import { connection, retryConnection } from '../data/connection'
import { live } from '../data/workstation'
import { text } from '../i18n/sections/connection'

const t = text
</script>

<!-- 執行中與本機工作站斷線：固定在頂列下方，蓋在內容上不推擠版面；恢復連線後自動消失 -->
<template>
  <div v-if="live && !connection.online" class="conn-banner" role="status" aria-live="polite">
    <svg class="conn-banner__icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <path d="M8 1.8 15 14H1z" stroke-linejoin="round" />
      <path d="M8 6.2v3.6M8 11.4v.9" />
    </svg>
    <span class="conn-banner__text">{{ t.lost }}</span>
    <button class="conn-banner__retry" type="button" @click="retryConnection">
      <span>{{ t.retryNow }}</span>
    </button>
  </div>
</template>

<style>
.conn-banner {
  position: fixed;
  top: var(--bar-h);
  left: 0;
  right: 0;
  /* 高於子頁內容與轉場邊線，低於設定面板與右上角圓鈕；模態彈窗在最上層 */
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
  padding: 0 var(--gutter);
  border-top: 1px solid color-mix(in srgb, var(--warn) 55%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--warn) 55%, transparent);
  font-size: 12.5px;
  color: var(--text);
  background: color-mix(in srgb, var(--warn) 18%, var(--bg));
  box-shadow: 0 8px 18px -12px rgba(0, 0, 0, 0.45);
  animation: conn-banner-in 0.28s var(--ease-out, ease-out) both;
}

.conn-banner__icon {
  flex: none;
  color: var(--warn);
}

.conn-banner__text {
  min-width: 0;
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conn-banner__retry {
  flex: none;
  height: 22px;
  padding: 0 12px;
  border: 1px solid var(--warn);
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.conn-banner__retry > span {
  display: block;
  transform: skewX(10deg);
}

.conn-banner__retry:hover,
.conn-banner__retry:focus-visible {
  background: var(--warn);
  color: var(--bg);
}

@keyframes conn-banner-in {
  from {
    opacity: 0;
    translate: 0 -8px;
  }
}

:root[data-motion='reduced'] .conn-banner {
  animation: none;
}
</style>
