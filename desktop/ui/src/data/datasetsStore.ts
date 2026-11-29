import { live } from './workstation'
import { row } from './production'
/** 訓練工作台的快照狀態，包含選圖、分割與抽樣次數。 */
import { reactive } from 'vue'
import type { AssetSource, TrainAsset } from './assetsStore'
import type { LoraType } from './lorasStore'

/** 各來源的抽樣次數（1–100）：同一張圖在一個 epoch 裡重複幾次 */
export type Repeats = Record<AssetSource, number>

export interface DatasetSnapshot {
  id: string
  name: string
  /** 這份資料集要訓練的 LoRA 類型與對象（角色名稱、畫風名稱…） */
  kind: LoraType
  subject: string
  trigger: string
  createdAt: number
  train: number
  val: number
  repeats: Repeats
  /** 建立時檢查出的近似圖組數、低解析度張數（同一分割內，僅提醒） */
  nearDupes: number
  lowRes: number
}

const DAY = 86_400_000
const now = Date.now()
const one = (): Repeats => ({ official: 1, others: 1, own: 1, corrected: 1 })

const state = reactive({
  snapshots: [
    { id: 'ds-5', name: 'harune_2026-11-20_b7e2', kind: 'character', subject: '晴音・見習魔導士', trigger: 'harune_mage', createdAt: now - 6 * DAY, train: 51, val: 7, repeats: { ...one(), official: 2 }, nearDupes: 1, lowRes: 0 },
    { id: 'ds-4', name: 'style_flatpaint_2026-11-10_e3d1', kind: 'style', subject: 'flatpaint', trigger: 'flatpaint', createdAt: now - 16 * DAY, train: 60, val: 8, repeats: one(), nearDupes: 0, lowRes: 2 },
    { id: 'ds-3', name: 'byakuya_2026-11-03_9a20', kind: 'character', subject: '白夜・旅團斥候', trigger: 'byakuya_scout', createdAt: now - 23 * DAY, train: 36, val: 4, repeats: one(), nearDupes: 0, lowRes: 0 },
    { id: 'ds-2', name: 'harune_2026-10-28_c41f', kind: 'character', subject: '晴音・見習魔導士', trigger: 'harune_mage', createdAt: now - 29 * DAY, train: 42, val: 6, repeats: one(), nearDupes: 0, lowRes: 1 },
    { id: 'ds-1', name: 'geo_robot_2026-10-12_77be', kind: 'character', subject: '幾何機器人', trigger: 'geo_robot', createdAt: now - 45 * DAY, train: 28, val: 4, repeats: one(), nearDupes: 0, lowRes: 0 },
  ] as DatasetSnapshot[],
})

const stamp = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 能不能被選進資料集：已核准、沒有核心特徵錯誤 */
export const selectable = (asset: TrainAsset) => asset.status === 'approved' && !asset.coreError

export interface DatasetCheck {
  /** 近似的成對圖片；crossSplit 表示一張在訓練集、一張在驗證集，會擋下建立 */
  pairs: { a: TrainAsset; b: TrainAsset; distance: number; crossSplit: boolean }[]
  /** 較短邊小於 512 px 的圖 */
  lowRes: TrainAsset[]
}

/**
 * 對挑選的圖做資料檢查。
 * 示意：同一批匯入、編號相鄰的圖有機會被判成近似圖；實際要由後端比對雜湊與感知雜湊。
 */
export function checkSelection(assets: TrainAsset[], validation: Set<string>): DatasetCheck {
  if(live){
    const pairs:DatasetCheck['pairs']=[]
    const images = assets.flatMap(asset => {
      const data = row(asset.id)?.data
      return data ? [{asset, data, hash: /^[0-9a-f]{1,16}$/i.test(data.dhash) ? BigInt('0x'+data.dhash) : null}] : []
    })
    for (let i = 0; i < images.length; i++) {
      const a = images[i]
      for (let j = i + 1; j < images.length; j++) {
        const b = images[j]
        const distance = a.hash === null || b.hash === null ? Infinity : (a.hash ^ b.hash).toString(2).replaceAll('0','').length
        const identical = !!a.data.sha256 && a.data.sha256 === b.data.sha256
        if (distance <= 5 || identical || a.data.lineage?.some((key:string)=>b.data.lineage?.includes(key))) {
          pairs.push({a:a.asset, b:b.asset, distance, crossSplit:identical || validation.has(a.asset.id)!==validation.has(b.asset.id)})
        }
      }
    }
    return {pairs,lowRes:assets.filter(a=>Math.min(a.width,a.height)<512)}
  }
  const key = (asset: TrainAsset) => /^(.*)_(\d+)\./.exec(asset.file)
  const sorted = [...assets].sort((x, y) => x.file.localeCompare(y.file))
  const pairs: DatasetCheck['pairs'] = []
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]
    const b = sorted[i]
    const ka = key(a)
    const kb = key(b)
    if (!ka || !kb || ka[1] !== kb[1] || Number(kb[2]) - Number(ka[2]) !== 1) continue
    if ((a.art + b.art) % 5 !== 0) continue
    pairs.push({ a, b, distance: ((a.art + b.art) % 4) + 2, crossSplit: validation.has(a.id) !== validation.has(b.id) })
  }
  return { pairs, lowRes: assets.filter((asset) => Math.min(asset.width, asset.height) < 512) }
}

export function useDatasetsStore() {
  return {
    state,
    /** 建立新快照；名稱留白時由系統產生短識別碼 */
    createSnapshot(init: Pick<DatasetSnapshot, 'kind' | 'subject' | 'trigger' | 'train' | 'val' | 'repeats' | 'nearDupes' | 'lowRes'> & { name: string }) {
      const code = Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0')
      const snapshot: DatasetSnapshot = {
        ...init,
        id: `ds-${state.snapshots.length + 1}`,
        name: init.name.trim() || `${init.trigger}_${stamp()}_${code}`,
        repeats: { ...init.repeats },
        createdAt: Date.now(),
      }
      state.snapshots.unshift(snapshot)
      return snapshot
    },
  }
}
