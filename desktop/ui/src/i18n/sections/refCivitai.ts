/**
 * 參考圖 LoRA 在 Civitai 找同名來源並下載（四種語言）。
 */
import { defineSection } from '../section'

export interface RefCivitaiText {
  find: string
  finding: string
  none: string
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
    none: 'Civitai 找不到同名的 Krea 2 檔案',
    pick: '有多個同名版本，請選擇要下載的：',
    download: '下載',
    downloading: '下載中…',
    done: '已下載',
    open: '開啟 Civitai 頁面',
  },
  'zh-CN': {
    find: '找 Civitai 来源',
    finding: '搜索中…',
    none: 'Civitai 找不到同名的 Krea 2 文件',
    pick: '有多个同名版本，请选择要下载的：',
    download: '下载',
    downloading: '下载中…',
    done: '已下载',
    open: '打开 Civitai 页面',
  },
  en: {
    find: 'Find on Civitai',
    finding: 'Searching…',
    none: 'No Krea 2 file with this name on Civitai',
    pick: 'Several versions share this file name. Pick one to download:',
    download: 'Download',
    downloading: 'Downloading…',
    done: 'Downloaded',
    open: 'Open Civitai page',
  },
  ja: {
    find: 'Civitai で探す',
    finding: '検索中…',
    none: 'Civitai に同名の Krea 2 ファイルはありません',
    pick: '同名のバージョンが複数あります。ダウンロードするものを選んでください：',
    download: 'ダウンロード',
    downloading: 'ダウンロード中…',
    done: 'ダウンロード済み',
    open: 'Civitai のページを開く',
  },
})
