import { reactive } from 'vue'
import { desk } from './production'
import { refreshCatalog } from './catalog'
import { useRefsStore, type RefArt } from './refsStore'

export const downloads = reactive({
  busy: false, art: '', current: '', done: 0, total: 0,
  errors: {} as Record<string, string>,
})

export async function installSelected(art: RefArt, selected: string[]) {
  if (downloads.busy) return
  const available = art.meta?.availability?.lora ?? {}
  const names = [...new Set(selected)].filter(name => available[name]?.installable && !available[name].paths.length)
  if (!names.length) return
  Object.assign(downloads, { busy: true, art: art.id, done: 0, total: names.length, errors: {} })
  try {
    for (const name of names) {
      downloads.current = name
      try {
        // 每個檔案的進度顯示在各自的列上（下載紀錄）；這裡只記整批完成幾個
        const result = await desk('installReferenceLora', { art: art.id, name, acceptCandidate: available[name].action === 'candidate' })
        if (result?.cancelled) continue
        const current = useRefsStore().state.arts.find(a => a.id === art.id)?.meta?.availability?.lora[name]
        if (current) current.paths = [result.path]
        downloads.done++
      } catch (error) {
        downloads.errors[name] = String(error)
      }
    }
    downloads.current = ''
    if (downloads.done) await refreshCatalog()
  } finally {
    downloads.current = ''
    downloads.busy = false
  }
}
