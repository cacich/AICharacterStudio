import { postAction } from './http'
export { read, StudioRequestError } from './http'
import { published } from './catalogSync'

export interface RecordRow {
  id: string
  character: string
  kind: string
  status: string
  created: number
  data: Record<string, any>
}
export interface CatalogSnapshot {
  cursor: string
  reset: boolean
  records: RecordRow[]
  deleted: string[]
}
export function mergeCatalogRows(current: RecordRow[], snapshot: CatalogSnapshot): RecordRow[] {
  if (snapshot.reset) return snapshot.records
  if (!snapshot.records.length && !snapshot.deleted.length) return current
  if (!snapshot.deleted.length) {
    const updates = new Map(snapshot.records.map(record => [record.id, record]))
    const merged = current.map(record => {
      const next = updates.get(record.id)
      if (!next || next.created !== record.created) return record
      updates.delete(record.id)
      return next
    })
    if (!updates.size) return merged
  }
  const replaced = new Set([...snapshot.deleted, ...snapshot.records.map(r => r.id)])
  return [...current.filter(r => !replaced.has(r.id)), ...snapshot.records].sort((a,b) => b.created-a.created || a.id.localeCompare(b.id))
}

export async function act(op: string, payload: Record<string, unknown>, notify = true) {
  const result = await postAction<any>(op, payload)
  if (notify && !result?.authRequired) published(op, payload)
  return result
}

export function fileBytes(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("讀取圖片失敗"));
    reader.readAsDataURL(file);
  });
}
