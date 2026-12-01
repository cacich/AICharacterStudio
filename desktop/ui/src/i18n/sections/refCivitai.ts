/**
 * 參考圖 LoRA 的 Civitai 來源查詢與下載。
 */
import { defineSection } from '../section'

export interface RefCivitaiText {
  find: string
  finding: string
  none: string
  hashMatch: string
  nameMatch: string
  pick: string
  download: string
  downloading: string
  done: string
  open: string
}

export const text = defineSection<RefCivitaiText>({
  'zh-TW': {
    find: '找 Civitai 來源',
    finding: '搜尋中…',
    none: '找不到相符的 Civitai 來源',
    hashMatch: '雜湊吻合',
    nameMatch: '名稱相符',
    pick: '找到多個可能的版本',
    download: '下載',
    downloading: '下載中…',
    done: '已下載',
    open: '開啟 Civitai 頁面',
  },
  'zh-CN': {
    find: '找 Civitai 来源',
    finding: '搜索中…',
    none: '找不到匹配的 Civitai 来源',
    hashMatch: '哈希匹配',
    nameMatch: '名称匹配',
    pick: '找到多个可能的版本',
    download: '下载',
    downloading: '下载中…',
    done: '已下载',
    open: '打开 Civitai 页面',
  },
  en: {
    find: 'Find on Civitai',
    finding: 'Searching…',
    none: 'No matching source found on Civitai',
    hashMatch: 'Hash match',
    nameMatch: 'Name match',
    pick: 'Multiple possible versions',
    download: 'Download',
    downloading: 'Downloading…',
    done: 'Downloaded',
    open: 'Open Civitai page',
  },
  ja: {
    find: 'Civitai で探す',
    finding: '検索中…',
    none: '一致する Civitai の配布元が見つかりません',
    hashMatch: 'ハッシュ一致',
    nameMatch: '名前一致',
    pick: '複数のバージョン候補があります',
    download: 'ダウンロード',
    downloading: 'ダウンロード中…',
    done: 'ダウンロード済み',
    open: 'Civitai のページを開く',
  },
})
