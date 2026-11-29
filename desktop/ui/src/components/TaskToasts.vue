<script setup lang="ts">
import { dismissToast, toasts, type TaskToast } from '../data/taskNotify'
import { text } from '../i18n/sections/notify'

/**
 * 右下角的任務完成通知：滑入後停留幾秒再淡出；滑鼠停在上面時暫停計時。
 * 點通知前往相關頁面。
 */
const t = text

function open(toast: TaskToast) {
  if (toast.href) location.hash = toast.href
  dismissToast(toast.id)
}
/** 停留動畫播完就移除（淡出是動畫的最後一段） */
function ended(e: AnimationEvent, toast: TaskToast) {
  if (e.animationName === 'task-toast-life') dismissToast(toast.id)
}
</script>

<template>
  <section class="task-toasts" :aria-label="t.toast.region" aria-live="polite">
    <TransitionGroup name="task-toast">
      <article v-for="toast in toasts" :key="toast.id" class="task-toast" :class="[`is-${toast.kind}`, toast.ok ? 'is-ok' : 'is-bad']" @animationend="ended($event, toast)">
        <i class="task-toast__mark" aria-hidden="true">
          <svg v-if="toast.ok" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8.5 6.5 12 13 4.5" /></svg>
          <svg v-else viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3.5v5.5M8 11.6v.9" /></svg>
        </i>
        <button type="button" class="task-toast__body" :disabled="!toast.href" @click="open(toast)">
          <strong>{{ toast.title }}</strong>
          <span>{{ toast.body }}</span>
          <em v-if="toast.href">{{ t.toast.open }} →</em>
        </button>
        <button type="button" class="task-toast__close" :aria-label="t.toast.close" :title="t.toast.close" @click="dismissToast(toast.id)">×</button>
      </article>
    </TransitionGroup>
  </section>
</template>

<style>
.task-toasts {
  position: fixed;
  right: 22px;
  bottom: 22px;
  z-index: 80;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

.task-toast {
  position: relative;
  display: flex;
  align-items: stretch;
  width: min(360px, calc(100vw - 44px));
  color: var(--text);
  background: var(--bg-raise, var(--card));
  border: 1px solid var(--line-strong);
  border-left: 0;
  box-shadow: 0 14px 40px -16px rgb(0 0 0 / 0.55);
  pointer-events: auto;
  /* 停留約 6 秒，最後一段淡出；滑過時暫停 */
  animation: task-toast-life 6.5s linear forwards;
}

.task-toast:hover,
.task-toast:focus-within {
  animation-play-state: paused;
}

/* 左側斜切色條：完成用主色，失敗用警示色 */
.task-toast::before {
  content: '';
  position: absolute;
  top: -1px;
  bottom: -1px;
  left: -6px;
  width: 10px;
  background: var(--accent);
  transform: skewX(-10deg);
}

.task-toast.is-bad::before {
  background: var(--bad);
}

.task-toast__mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  padding-left: 6px;
  color: var(--accent);
}

.task-toast.is-bad .task-toast__mark {
  color: var(--bad);
}

.task-toast__body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
  padding: 11px 4px 11px 0;
  text-align: left;
  color: inherit;
}

.task-toast__body:not(:disabled) {
  cursor: pointer;
}

.task-toast__body strong {
  font-size: 14px;
  font-weight: 800;
}

.task-toast__body span {
  overflow: hidden;
  font-size: 12.5px;
  color: var(--text-2);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.task-toast__body em {
  font-style: normal;
  font-size: 12px;
  color: var(--accent);
}

.task-toast__body:not(:disabled):hover strong {
  color: var(--accent);
}

.task-toast__close {
  flex: none;
  width: 34px;
  font-size: 18px;
  color: var(--text-3);
}

.task-toast__close:hover {
  color: var(--text);
}

@keyframes task-toast-life {
  0%,
  88% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* 進場：從右側滑入；手動關閉時往右滑出 */
.task-toast-enter-active {
  transition:
    translate var(--dur-base, 0.25s) var(--ease-out, ease),
    opacity var(--dur-base, 0.25s);
}

.task-toast-leave-active {
  transition:
    translate var(--dur-fast, 0.15s) ease-in,
    opacity var(--dur-fast, 0.15s);
}

.task-toast-enter-from,
.task-toast-leave-to {
  translate: 40px 0;
  opacity: 0;
}

.task-toast-move {
  transition: transform var(--dur-base, 0.25s) var(--ease-out, ease);
}
</style>
