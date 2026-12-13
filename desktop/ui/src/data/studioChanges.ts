import { nextTick } from 'vue'
import { fail } from './production'

// A remote read that overlapped a local edit needs a fresh snapshot after pending writes finish.
export let editEpoch = 0
const dirty = new Map<string, { timer: number; flush: () => void }>()
const saves = new Map<string, Promise<unknown>>()

export function cancelPendingEdit(key: string) {
  const entry = dirty.get(key)
  if (entry) {
    clearTimeout(entry.timer)
    dirty.delete(key)
  }
  editEpoch++
}

export function later(key: string, fn: () => Promise<unknown>) {
  cancelPendingEdit(key)
  const flush = () => {
    dirty.delete(key)
    void serialize(key, fn)
  }
  dirty.set(key, { timer: window.setTimeout(flush, 220), flush })
}

function flushChanges() {
  for (const item of [...dirty.values()]) {
    clearTimeout(item.timer)
    item.flush()
  }
}

window.addEventListener('visibilitychange', () => { if (document.hidden) flushChanges() })

export function serialize<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (saves.get(key) ?? Promise.resolve()).catch(() => {}).then(fn)
  saves.set(key, next)
  next.catch(fail).finally(() => { if (saves.get(key) === next) saves.delete(key) })
  return next
}

export async function flushStudioChanges() {
  do {
    await nextTick()
    flushChanges()
    await Promise.all([...saves.values()])
    await nextTick()
  } while (dirty.size || saves.size)
  return true
}
