import { watch, type WatchStopHandle } from 'vue'
import { catalogText } from '../i18n/sections/catalog'
import { state as g, submitting, type Session, type RoundImage } from './generationState'
import { desk, metadata } from './production'
import { cancelPendingEdit, later, serialize } from './studioChanges'
import { StudioRequestError } from './workstation'

type Document = { session: Session } | { items: unknown[] }
type Preferences = Record<string, Record<string, any>>
const remote = new Map<string, Document>()
const observing = new Map<string, { subject: object; stop: WatchStopHandle }>()
const runtimeFields = new Set(['id', 'art', 'done', 'progress', 'kept', 'jobStatus', 'failure'])

// Avoid subscribing the document to sampling progress and image handles that the catalog reconstructs.
function savedImage(image: RoundImage) {
  if (!image.jobId) return image
  const saved: Record<string, unknown> = { id: image.jobId, art: 0, done: false, progress: 0, kept: false }
  for (const key of Object.keys(image) as (keyof RoundImage)[]) {
    if (!runtimeFields.has(key)) saved[key] = image[key]
  }
  return saved
}

function sessionJSON(session: Session) {
  const rounds = session.rounds.map(round => ({ ...round, images: round.images.map(savedImage) }))
  return JSON.stringify({ session: { ...session, thinking: false, rounds } })
}

function save(key: string, json: string) {
  const [kind, id] = key.split('/')
  later(key, async () => {
    const patch = JSON.parse(json)
    try {
      await metadata(kind, id, patch, { base: remote.get(key) ?? {} })
      remote.set(key, patch)
    } catch (error) {
      if (error instanceof StudioRequestError && error.status === 409) {
        // A deleted ID stays deleted. A conflict copy cannot enqueue an existing submission again.
        if (kind === 'sessions') {
          const copy: Session = patch.session
          copy.id = crypto.randomUUID()
          copy.title = (copy.title || catalogText.value.conversation) + catalogText.value.conflict
          delete copy.pendingRound
          g.sessions.push(copy)
        }
        window.dispatchEvent(new Event('studio-refresh'))
      }
      throw error
    }
  })
}

function unobserve(key: string) {
  observing.get(key)?.stop()
  observing.delete(key)
}

function observe(key: string, subject: object, snapshot: () => string, added = false) {
  unobserve(key)
  const stop = watch(snapshot, json => save(key, json), { immediate: added })
  observing.set(key, { subject, stop })
}

function observeSession(session: Session, added = false) {
  const key = 'sessions/' + session.id
  observe(key, session, () => sessionJSON(session), added)
}

function reconcileSessions(sessions: Session[]) {
  const keys = new Set<string>()
  for (const session of sessions) {
    const key = 'sessions/' + session.id
    keys.add(key)
    if (observing.get(key)?.subject !== session) observeSession(session, true)
  }
  for (const key of observing.keys()) {
    if (!key.startsWith('sessions/') || keys.has(key)) continue
    unobserve(key)
    cancelPendingEdit(key)
    void serialize(key, async () => {
      try {
        await desk('removeSession', { id: key.slice(9), base: remote.get(key) ?? {} })
        remote.delete(key)
      } catch (error) {
        remote.delete(key)
        window.dispatchEvent(new Event('studio-refresh'))
        throw error
      }
    }).catch(() => {})
  }
}

/** A state response can omit unchanged sessions. The complete hash list also detects removals. */
export function mergePreferences(previous: Preferences, incoming: Preferences): Preferences {
  const hashes = incoming.sessionHashes
  if (!hashes) return { ...previous, ...incoming, ...(incoming.sessions ? { sessionHashes: {} } : {}) }
  const sessions = Object.fromEntries(Object.keys(hashes).map(id => [
    id, incoming.sessions[id] ?? previous.sessions?.[id],
  ]))
  return { ...previous, ...incoming, sessions }
}

export function applyDocuments(prefs: Preferences, initial = false) {
  const sessions = new Map([g.draft, ...g.sessions].map(s => [s.id, s]))
  for (const [id, value] of Object.entries(prefs.sessions ?? {})) {
    const key = 'sessions/' + id
    const previous = remote.get(key)
    if (previous === value) continue
    if (previous && JSON.stringify(previous) === JSON.stringify(value)) {
      remote.set(key, value)
      continue
    }
    let session = sessions.get(id)
    if (session?.thinking || submitting.has(id)) continue
    const saved: Session = structuredClone(value.session)
    saved.thinking = false
    if (session) {
      unobserve(key)
      for (const field of Object.keys(session)) if (!(field in saved)) Reflect.deleteProperty(session, field)
      Object.assign(session, saved)
    } else {
      g.sessions.push(saved)
      session = g.sessions[g.sessions.length - 1]
    }
    remote.set(key, value)
    observeSession(session)
  }
  if (prefs.sessions) for (const session of sessions.values()) {
    const key = 'sessions/' + session.id
    if (session === g.draft || !remote.has(key) || prefs.sessions?.[session.id]) continue
    unobserve(key)
    remote.delete(key)
    g.sessions = g.sessions.filter(x => x !== session)
    if (g.activeId === session.id) g.activeId = null
  }
  for (const kind of ['assistants', 'templates'] as const) {
    const key = kind + '/all'
    const value = prefs[kind]?.all
    if (value && JSON.stringify(remote.get(key)) !== JSON.stringify(value)) {
      g[kind] = structuredClone(value.items)
      remote.set(key, value)
    } else if (!initial) continue
    else if (!value && kind === 'assistants') g.assistants = g.assistants.map(a => ({ ...a, connected: false }))
    observe(key, g[kind], () => JSON.stringify({ items: g[kind] }))
  }
}

export function trackSessions(prefs: Preferences) {
  applyDocuments(prefs, true)
  if (!observing.has('sessions/draft')) observeSession(g.draft)
  const selected = sessionStorage.getItem('studio-generation-session')
  if (g.sessions.some(s => s.id === selected)) g.activeId = selected
  watch(() => g.activeId, id => {
    if (id) sessionStorage.setItem('studio-generation-session', id)
    else sessionStorage.removeItem('studio-generation-session')
  })
  watch(() => [g.draft, ...g.sessions], reconcileSessions)
}
