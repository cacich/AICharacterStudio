import type { GenerateDraft } from './handoff'
import type { SlotImage } from './generateStore'
import { useRefsStore, type RefArt } from './refsStore'
import { externalUrl } from './production'
import { live } from './workstation'
import { checkpointForPaths } from './catalog'

export const endReference = '[/Studio Reference]'

export function copiedArtwork(text: string) {
  const arts = useRefsStore().state.arts
  const marker = /^\[Studio Reference: (.+)\]\r?$/m.exec(text)
  if (marker) return arts.find(art => art.id === marker[1].trimEnd())
  // Older copies identified the artwork by its file name and pixel dimensions.
  const line = /^([^\r\n]+) \((\d+)×(\d+)\)\r?$/m.exec(text)
  if (!line) return
  const matches = arts.filter(art => art.file === line[1] && art.width === +line[2] && art.height === +line[3])
  return matches.length === 1 ? matches[0] : undefined
}

export function artworkImage(art: RefArt): SlotImage {
  return { label: art.file, hue: art.hue, seed: art.seed, from: 'refs', strength: 0.6, tags: [],
    ratio: art.width / art.height, url: live ? externalUrl(art.id) : undefined, artworkId: art.id }
}

/** 原圖用的模型已經裝在 shared_models/checkpoints：完全相符的檔案優先，其次是替它下載的發布檔 */
function installedCheckpoint(x: NonNullable<RefArt['meta']>) {
  for (const name of x.models ?? []) {
    const found = x.availability?.model?.[name]
    const match = found && checkpointForPaths(found.paths, [])
    if (match) return match.id
  }
  for (const name of x.models ?? []) {
    const found = x.availability?.model?.[name]
    const match = found && checkpointForPaths([], found.alternates ?? [])
    if (match) return match.id
  }
  return undefined
}

export function artworkDraft(art: RefArt, fallback = ''): GenerateDraft {
  const x = art.meta!
  const state = useRefsStore().state
  const saved = state.library.find(w => w.fingerprint === x.workflow && w.setting === x.setting)
  return {
    artworkId: art.id, source: art.file, model: x.model, checkpoint: installedCheckpoint(x),
    workflow: saved ? saved.name + ' ' + saved.version : fallback,
    loras: x.loras.map(l => ({ name: l.name, weight: l.weight ?? 1, clip: l.clip ?? 1 })),
    sampler: x.sampler, scheduler: x.scheduler, steps: x.steps, cfg: x.cfg, seed: x.seed, denoise: x.denoise,
    width: x.sampleWidth || art.width, height: x.sampleHeight || art.height, positive: x.positive, negative: x.negative,
  }
}
