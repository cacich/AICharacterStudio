import type { GenerateDraft } from './handoff'
import type { SlotImage } from './generateStore'
import { useRefsStore, type RefArt } from './refsStore'
import { externalUrl, row } from './production'
import { live } from './workstation'
import { checkpointForPaths } from './catalog'

export const endReference = '[/Studio Reference]'

/** 產出保留送進排程的配方；工作流版本由 ID 辨認，顯示名稱可能重複。 */
export function outputDraft(id: string): GenerateDraft | undefined {
  const image = row(id)?.data
  const p = image?.parameters ?? (image?.job && row(image.job)?.data)
  return recipeDraft(p, image?.name, id)
}

export function recipeDraft(p: Record<string, any> | undefined, source: string, outputId?: string): GenerateDraft | undefined {
  if (!p || p._catalogSummary || !['anima', 'moss-heal', 'krea2-turbo', 'checkpoint'].includes(p.baseModel)) return
  return {
    outputId, source, model: p.baseModel, baseModel: p.baseModel, checkpoint: p.checkpoint, clipSkip: p.clipSkip,
    workflow: p.workflowLabel ?? '', workflowId: p.workflowId || null, refinement: p.refinement,
    loras: (p.loras ?? []).map((l: { name: string; strength?: number; clipStrength?: number; enabled?: boolean; extendWorkflow?: boolean }) =>
      ({ name: l.name, weight: l.strength ?? 1, clip: l.clipStrength ?? 1, enabled: l.enabled, extendWorkflow: l.extendWorkflow })),
    sampler: p.sampler, scheduler: p.scheduler || 'simple', steps: p.steps, cfg: p.cfg,
    seed: p.seed ?? -1, denoise: p.denoise ?? 0.65, width: p.width, height: p.height,
    positive: p.prompt ?? '', negative: p.negative ?? '',
  }
}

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
