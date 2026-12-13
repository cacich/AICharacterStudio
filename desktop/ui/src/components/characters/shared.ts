import {live} from '../../data/workstation'
import {photo, row, rows} from '../../data/production'
import { artwork } from '../refs/art'
/**
 * 角色管理各畫面共用的小工具：每個角色連到的素材、LoRA、快照數量，以及轉場用的形狀量測。
 */
import { computed, reactive } from 'vue'
import { useAssetsStore } from '../../data/assetsStore'
import type { Character } from '../../data/charactersStore'
import { useDatasetsStore } from '../../data/datasetsStore'
import { useLorasStore, type Lora } from '../../data/lorasStore'

/** 角色檔案頂部的捷徑要跳去哪裡 */
export type JumpTarget = 'assets' | 'lora' | 'train' | 'generate'

export interface CharacterStats {
  /** 角色作品（這個角色的生成圖）張數，和角色檔案「角色作品」分頁同一個算法 */
  works: number
  /** 訓練素材張數 */
  assets: number
  /** 以這個角色的 Trigger 命名的自製 LoRA */
  lora: Lora | null
  versions: number
  /** 資料集快照數 */
  snapshots: number
}

/**
 * 還沒存過的新角色：三個必填欄位都是空的。
 * 存檔時這三欄一定要填，所以存過的角色不會符合；陣容不顯示它，離開時也會把它移除。
 */
export const isUnsaved = (character: Character) => !character.name && !character.game && !character.trigger

/** 正式目錄依角色 ID 彙總，原型預覽使用示範資料的名稱。 */
export function useCharacterStats() {
  const assets = useAssetsStore().state
  const loras = useLorasStore().state
  const datasets = useDatasetsStore().state

  const tally = (names: string[]) => {
    const out = new Map<string, number>()
    for (const name of names) out.set(name, (out.get(name) ?? 0) + 1)
    return out
  }

  const assetCount = computed(() => tally(assets.assets.map((asset) => asset.character)))
  const workCount = computed(() => tally(assets.batches.flatMap((batch) => batch.images.map(() => batch.character))))
  const outputIds = computed(() => new Set(assets.batches.flatMap((batch) => batch.images.map((image) => image.id))))
  const snapshotCount = computed(() => tally(datasets.snapshots.map((snapshot) => snapshot.subject)))
  const ownLoras = computed(() => new Map(loras.loras.filter((lora) => lora.own).map((lora) => [lora.name, lora])))

  const emptyStats = (): CharacterStats => ({works:0,assets:0,versions:0,snapshots:0,lora:null})
  const byCharacter = computed(() => {
    const groups = new Map<string,CharacterStats>()
    const assetIds = new Set(assets.assets.map(a => a.id))
    for (const record of rows.value) {
      let stats = groups.get(record.character)
      if (!stats) { stats = emptyStats(); groups.set(record.character,stats) }
      if (record.kind === 'image') {
        if (outputIds.value.has(record.id)) stats.works++
        if (assetIds.has(record.id)) stats.assets++
      } else if (record.kind === 'model') stats.versions++
      else if (record.kind === 'snapshot') stats.snapshots++
    }
    for (const lora of loras.loras) for (const version of lora.versions) {
      const model = row(version.id)
      if (model?.kind === 'model') {
        const stats = groups.get(model.character)
        if (stats && !stats.lora) stats.lora = lora
      }
    }
    return groups
  })

  function statsOf(character: Character): CharacterStats {
    if (live) return byCharacter.value.get(character.id) ?? emptyStats()
    const lora = (character.trigger && ownLoras.value.get(character.trigger)) || null
    return {
      works: (character.name && workCount.value.get(character.name)) || 0,
      assets: (character.name && assetCount.value.get(character.name)) || 0,
      lora,
      versions: lora?.versions.length ?? 0,
      snapshots: (character.name && snapshotCount.value.get(character.name)) || 0,
    }
  }

  return { statsOf }
}

/* ---------- 立繪的顯示範圍 ---------- */

/**
 * 角色陣容裡一條收合立繪條的實際尺寸（px）：外框寬、高，以及外框裡圖層的寬度。
 * 陣容顯示時由 CharacterRoster 量出；選立繪範圍的預覽用它畫出和實際一樣的形狀。
 */
export const rosterGeometry = reactive({ frame: 0, height: 0, art: 0 })

/** 立繪寬度只隨視窗切換，陣容與立繪預覽共用同一組尺寸。 */
export function rosterSize(width: number) {
  const compact = width <= 900
  const frame = compact ? 144 : 208
  const wide = compact ? Math.min(280, width * 0.72) : Math.min(400, Math.max(300, width * 0.23))
  return { frame, wide, gap: 10 }
}

/**
 * 立繪圖層的樣式：配合 style.css 的 `.pfit`，把選定的位置擺到容器中央，又不露出圖外的空白。
 * 需要圖的寬高比；不知道比例或是預覽的示意圖時，退回置中裁切。
 */
/**
 * 立繪這類整欄、整條鋪滿的大圖改用後端的顯示版（/files/<id>?field=display，長寬不超過 4K 的 JPEG）。
 * 原圖多是十幾 MB 的 4K PNG，轉場時立繪一縮放，瀏覽器就要重新解一次（一次約 70ms），畫面會停格。
 * 不是工作站圖片（預覽模式上傳的封面等）時照用原網址。
 */
export function portraitPhoto(art: number) {
  const url = photo(art)
  return url && /^\/files\/[^/?]+$/.test(url) ? url + '?field=display' : url
}

/** 立繪欄後面那層模糊的底圖 */
export function portraitBack(c: Pick<Character, 'hue' | 'art'>): string {
  const src = live ? portraitPhoto(c.art) : undefined
  return src ? `center / cover no-repeat url(${JSON.stringify(src)})` : artwork(c.hue, c.art, 'cover')
}

export function portraitFit(c: Pick<Character, 'hue' | 'art' | 'portraitRatio' | 'portraitFocus'>, src = live ? portraitPhoto(c.art) : undefined): Record<string, string> {
  if (!src || !c.portraitRatio) return { background: artwork(c.hue, c.art, 'cover') }
  const focus = c.portraitFocus ?? { x: 0.5, y: 0.5 }
  return {
    backgroundImage: `url(${JSON.stringify(src)})`,
    '--ar': String(c.portraitRatio),
    '--fx': String(focus.x),
    '--fy': String(focus.y),
  }
}

/** 圖片縮放到容器同高、靠右對齊，顯示原圖最右側的那一條 */
export function portraitEdge(c: Pick<Character, 'hue' | 'art'>, src = live ? portraitPhoto(c.art) : undefined): Record<string, string> {
  return { background: src ? `right center / auto 100% no-repeat url(${JSON.stringify(src)})` : artwork(c.hue, c.art, 'cover') }
}

/* ---------- 轉場用的形狀 ---------- */

/** 與 CSS 的 skewX(-10deg) 對應 */
export const SKEW_TAN = Math.tan((10 * Math.PI) / 180)

/** 一張立繪在畫面上的樣子：外框的四個角（左上、右上、右下、左下）與裡面那張圖的矩形，都是視窗座標 */
export interface Shape {
  quad: [number, number][]
  art: { left: number; top: number; width: number; height: number }
}

/**
 * 量出斜向外框（skewX(-10deg)）在畫面上的平行四邊形。
 * 外框裡的圖是反向擺正、置中的，所以圖的矩形用外框中線加上圖本身的寬度算；
 * 沒有傳圖就當作圖剛好蓋滿外框的外接矩形。
 */
export function slantedShape(frame: HTMLElement, art?: HTMLElement | null): Shape {
  const r = frame.getBoundingClientRect()
  const lean = r.height * SKEW_TAN
  const width = art?.offsetWidth ?? r.width
  return {
    quad: [
      [r.left + lean, r.top],
      [r.right, r.top],
      [r.right - lean, r.bottom],
      [r.left, r.bottom],
    ],
    art: { left: (r.left + r.right) / 2 - width / 2, top: r.top, width, height: r.height },
  }
}
