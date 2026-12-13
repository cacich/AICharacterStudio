import { computed, shallowReactive } from 'vue'
import type { OutputBatch, OutputImage, OutputState } from './assetsStore'
import { desk, owner } from './production'
import { live } from './workstation'

interface Mark {
  id: string
  character: string
  version: string
  state: OutputState
}
type Result = { id: string; status: 'saved'; version: string } | { id: string; status: 'missing' | 'conflict' | 'invalid' }

export function createOutputMarks(batches: () => OutputBatch[]) {
  const byId = computed(() => {
    const index = new Map<string, OutputImage>()
    for (const batch of batches()) for (const image of batch.images) index.set(image.id, image)
    return index
  })
  const pending = shallowReactive(new Map<string, Promise<Result>>())
  const failed = shallowReactive(new Map<string, Mark>())
  const conflicts = shallowReactive(new Set<string>())

  function mark(image: OutputImage, state: OutputState): Mark {
    return { id: image.id, character: owner(image.id), version: image.cullVersion ?? '', state }
  }

  function apply(change: Mark, result: Result) {
    const image = byId.value.get(change.id)
    if (!image) return false
    if (result.status !== 'saved') {
      conflicts.add(change.id)
      return false
    }
    // A later change from a different tab may already have reached the catalog.
    if ((image.cullVersion ?? '') === change.version && owner(change.id) === change.character) {
      image.state = change.state
      image.cullVersion = result.version
    }
    return true
  }

  // Single and bulk edits use the same guarded API, including when an older Studio
  // process still has a legacy single-image handler in its pool during an update.
  async function submit(items: Mark[], state: OutputState) {
    const rows: Result[] = live
      ? await desk('cullBatch', { items: items.map(({ id, character, version }) => ({ id, character, version })), state })
      : items.map(({ id }) => ({ id, status: 'saved', version: '' }))
    const results = new Map(rows.map(row => [row.id, row]))
    return (id: string) => {
      const receipt = results.get(id)
      if (!receipt || (live && receipt.status === 'saved' && !receipt.version)) throw Error('Missing mark result')
      return receipt
    }
  }

  async function track(change: Mark, request: Promise<Result>) {
    const { id } = change
    pending.set(id, request)
    failed.delete(id)
    conflicts.delete(id)
    try { return apply(change, await request) }
    catch {
      if (pending.get(id) === request) failed.set(id, change)
      return false
    } finally {
      if (pending.get(id) === request) pending.delete(id)
    }
  }

  function single(change: Mark) {
    const prior = pending.get(change.id)
    return track(change, (async () => {
      // Only serialize successive edits on the same image, carrying the acknowledged version forward.
      if (prior) {
        const previous = await prior
        if (previous.status !== 'saved') return previous
        change.version = previous.version
      }
      const receipt = await submit([change], change.state)
      return receipt(change.id)
    })())
  }

  async function batch(changes: Mark[], state: OutputState) {
    const items = changes.filter(item => !pending.has(item.id))
    if (!items.length) return
    const receipts = submit(items, state)
    // All writes share one HTTP transaction. A later keystroke can wait for just its own receipt.
    await Promise.all(items.map(item => track(item, receipts.then(get => get(item.id)))))
  }

  function retry(id?: string) {
    const changes = [...failed.values()].filter(mark => !id || mark.id === id)
    // Never replace the failed version with a newer one during retries.
    return Promise.all((['new', 'keep', 'trash'] as const).map(state =>
      batch(changes.filter(item => item.state === state), state)))
  }

  return {
    byId, pending, failed, conflicts, retry,
    setState: (image: OutputImage, state: OutputState) => single(mark(image, state)),
    setMany: (images: OutputImage[], state: OutputState) => batch(images.map(image => mark(image, state)), state),
    dismiss() { failed.clear(); conflicts.clear() },
  }
}
