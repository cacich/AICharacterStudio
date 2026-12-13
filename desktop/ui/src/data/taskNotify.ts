import { computed, reactive, watch } from 'vue'
import { settings } from '../composables/useSettings'
import { text } from '../i18n/sections/notify'
import { state as g } from './generationState'
import { useJobsStore, type Job } from './jobsStore'

/**
 * 背景任務完成通知：生成、訓練、標註任務，以及 AI 比對、AI 填寫、生成對話的助手回覆。
 * 應用程式右下角跳出幾秒後淡出（TaskToasts.vue）；桌面殼另外跳出 Windows 通知。
 * 每一類都能在設定面板關閉。
 */
export type NotifyKind = 'generate' | 'train' | 'tag' | 'ai'
export interface TaskToast { id: number; kind: NotifyKind; ok: boolean; title: string; body: string; href?: string }
export interface TaskNotice {
  /** 去重用：同一件事在多個分頁都偵測到時，Windows 通知只跳一次 */
  keys: string[]
  kind: NotifyKind
  ok: boolean
  title: string
  body: string
  href?: string
  /** 使用者正在看著這件事時不跳應用程式內通知（Windows 通知仍依設定） */
  quiet?: boolean
}

export const toasts = reactive<TaskToast[]>([])
const MAX_TOASTS = 4
let serial = 0

export function notifyTask(notice: TaskNotice) {
  const prefs = settings.notify
  if (!prefs[notice.kind]) return
  if (prefs.app && !notice.quiet) {
    toasts.push({ id: ++serial, kind: notice.kind, ok: notice.ok, title: notice.title, body: notice.body, href: notice.href })
    while (toasts.length > MAX_TOASTS) toasts.shift()
  }
  if (prefs.windows) postWindows(notice)
}

export function dismissToast(id: number) {
  const i = toasts.findIndex((toast) => toast.id === id)
  if (i >= 0) toasts.splice(i, 1)
}

/** 桌面殼（WebView2）收到後以 Windows 通知顯示；一般瀏覽器沒有這個通道就略過 */
function postWindows(notice: TaskNotice) {
  const bridge = (window as unknown as { chrome?: { webview?: { postMessage(message: string): void } } }).chrome?.webview
  if (!bridge) return
  bridge.postMessage('notify:' + JSON.stringify({
    keys: notice.keys, title: notice.title, body: notice.body, error: !notice.ok, backgroundOnly: settings.notify.backgroundOnly,
  }))
}

/* ---------- 任務：queued／running → done／failed ---------- */
const startedAt = Date.now()
const seen = new Map<string, Job['status']>()
const handled = new Set<string>()
const ACTIVE: Job['status'][] = ['queued', 'running']

function scanJobs(list: Job[]) {
  const t = text.value.jobs
  const finished: Job[] = []
  for (const job of list) {
    const before = seen.get(job.id)
    seen.set(job.id, job.status)
    if (handled.has(job.id) || (job.status !== 'done' && job.status !== 'failed')) continue
    // 之前看到它在排隊或執行，或是開啟工作室之後才建立、在兩次更新之間就跑完的任務
    if ((before && ACTIVE.includes(before)) || (!before && job.createdAt >= startedAt)) {
      handled.add(job.id)
      finished.push(job)
    }
  }
  const groups = new Map<string, Job[]>()
  for (const job of finished) {
    const key = `${job.type}|${job.status}|${job.character}`
    groups.set(key, [...(groups.get(key) ?? []), job])
  }
  for (const group of groups.values()) {
    const { type, status, character } = group[0]
    const ok = status === 'done'
    const title = { generate: ok ? t.generateDone : t.generateFailed, train: ok ? t.trainDone : t.trainFailed, tag: ok ? t.tagDone : t.tagFailed }[type]
    notifyTask({
      keys: group.map((job) => 'job:' + job.id),
      kind: type,
      ok,
      title,
      body: `${character || t.general} · ${ok ? t.count(group.length) : t.failedCount(group.length)}`,
      href: !ok ? '#/jobs' : type === 'generate' ? '#/assets/outputs' : type === 'train' ? '#/lora' : '#/assets/training',
    })
  }
}

/* ---------- 生成對話：助手回覆完成 ---------- */
const thinking = new Map<string, boolean>()
function scanSessions() {
  for (const session of [...g.sessions, g.draft].filter(Boolean)) {
    const was = thinking.get(session.id)
    thinking.set(session.id, session.thinking)
    if (!was || session.thinking) continue
    // 正看著這個對話時不跳應用程式內通知
    const watching = location.hash.startsWith('#/generate') && g.activeId === session.id && document.hasFocus() && !document.hidden
    notifyTask({
      keys: [`reply:${session.id}:${session.updatedAt}`],
      kind: 'ai',
      ok: true,
      title: text.value.ai.replyDone,
      body: session.title || text.value.ai.untitled,
      href: '#/generate',
      quiet: watching,
    })
  }
}

let started = false
export function startTaskNotifications() {
  if (started) return
  started = true
  const jobs = useJobsStore().state
  const history = computed(() => jobs.history.map(job => job.id + ':' + job.status).join(','))
  watch(
    [() => jobs.running?.id, () => jobs.queue.map(job => job.id).join(','), history],
    ([, , next], [, , previous]) => {
      const list = [jobs.running, ...jobs.queue, ...jobs.history].filter((job): job is Job => !!job)
      if (next !== previous && seen.size) {
        const present = new Set(list.map(job => job.id))
        for (const id of seen.keys()) if (!present.has(id)) { seen.delete(id); handled.delete(id) }
      }
      scanJobs(list)
    },
    { immediate: true },
  )
  watch(
    () => [...g.sessions, g.draft].filter(Boolean).map((session) => `${session.id}:${session.thinking}`).join(','),
    scanSessions,
    { immediate: true },
  )
}
