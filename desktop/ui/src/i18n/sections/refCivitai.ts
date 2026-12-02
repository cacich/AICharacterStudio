/**
 * 參考圖 LoRA 的 Civitai 來源查詢與下載。
 */
import { defineSection } from '../section'

export interface RefCivitaiText {
  compareHashes: (original: string, published: string) => string
  downloadAlternate: string
  alternateInstalled: string
  /** 模型列收合時的狀態：只裝了雜湊不同的發布檔 */
  alternateStatus: string
  alternateHint: string
  /** 展開後列出發布檔的本機路徑 */
  alternatePath: (path: string) => string
  modelAdded: string
  sourcePage: string
  hashMismatch: string
  settings: string
  versionMatch: string
  authHint: string
  retry: string
  catalogOnly: string
  coverUnavailable: string
  added: string
  details: string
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
    compareHashes: (original, published) => `原圖記錄 ${original}，發布檔 SHA-256 為 ${published}…。可能是不同版本或重新打包，無法只靠雜湊判定原因。`,
    downloadAlternate: '下載此發布檔',
    alternateInstalled: '此發布檔已安裝',
    alternateStatus: '已安裝發布檔',
    alternateHint: '已下載的是 Civitai 上的發布版本，它的雜湊和參考圖記錄的模型雜湊不同。生成結果可能和原圖有差異。',
    alternatePath: (path) => `發布檔：${path}`,
    sourcePage: '來源頁',
    modelAdded: '已下載到本機模型資料夾',
    hashMismatch: '與原圖的模型雜湊不符',
    settings: '開啟 Civitai 設定',
    coverUnavailable: '未取得來源封面，可在 LoRA 一覽自行指定。',
    versionMatch: '版本吻合',
    authHint: 'Civitai 未授權。請在「設定 → Civitai」儲存有效的 API Key，並確認帳號有權下載此版本。',
    retry: '重試',
    catalogOnly: '已加入 LoRA 一覽。這個檔案尚未支援在目前生成器套用。',
    added: '已下載並加入 LoRA 一覽',
    details: '安裝狀態與來源',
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
    compareHashes: (original, published) => `原图记录 ${original}，发布文件的 SHA-256 为 ${published}…。可能是不同版本或重新打包，仅凭哈希无法确定原因。`,
    downloadAlternate: '下载此发布文件',
    alternateInstalled: '此发布文件已安装',
    alternateStatus: '已安装发布文件',
    alternateHint: '已下载的是 Civitai 上的发布版本，它的哈希与参考图记录的模型哈希不同。生成结果可能与原图有差异。',
    alternatePath: (path) => `发布文件：${path}`,
    sourcePage: '来源页',
    modelAdded: '已下载到本机模型文件夹',
    hashMismatch: '与原图的模型哈希不符',
    settings: '打开 Civitai 设置',
    coverUnavailable: '未取得来源封面，可在 LoRA 列表中自行指定。',
    versionMatch: '版本匹配',
    authHint: 'Civitai 未授权。请在“设置 → Civitai”保存有效的 API Key，并确认账号有权下载此版本。',
    retry: '重试',
    catalogOnly: '已加入 LoRA 列表。当前生成器暂不支持应用此文件。',
    added: '已下载并加入 LoRA 列表',
    details: '安装状态与来源',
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
    compareHashes: (original, published) => `The image records ${original}. The published SHA-256 is ${published}…. A different version or a repack could explain this. The hashes alone cannot establish the cause.`,
    downloadAlternate: 'Download this published file',
    alternateInstalled: 'This published file is installed',
    alternateStatus: 'Published file installed',
    alternateHint: 'The downloaded file is the version published on Civitai. Its hash differs from the model hash recorded in the image, so results may differ from the original.',
    alternatePath: (path) => `Published file: ${path}`,
    sourcePage: 'Source page',
    modelAdded: 'Downloaded to the local model folder',
    hashMismatch: 'Hash differs from the reference image',
    settings: 'Open Civitai settings',
    coverUnavailable: 'Source cover unavailable. You can choose a cover in the LoRA library.',
    versionMatch: 'Version match',
    authHint: 'Civitai denied access. Save a valid API key in Settings → Civitai and check that your account can download this version.',
    retry: 'Retry',
    catalogOnly: 'Added to the LoRA library. This file is unavailable in the current generator.',
    added: 'Downloaded and added to the LoRA library',
    details: 'Installation status and source',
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
    compareHashes: (original, published) => `元画像の記録は ${original}、公開ファイルの SHA-256 は ${published}… です。別バージョンや再パッケージの可能性がありますが、ハッシュだけでは判断できません。`,
    downloadAlternate: 'この公開ファイルをダウンロード',
    alternateInstalled: 'この公開ファイルはインストール済み',
    alternateStatus: '公開ファイルをインストール済み',
    alternateHint: 'ダウンロードしたのは Civitai の公開版で、参照画像に記録されたモデルハッシュとは異なります。生成結果が元画像と違う場合があります。',
    alternatePath: (path) => `公開ファイル：${path}`,
    sourcePage: '配布元ページ',
    modelAdded: 'モデルフォルダーに保存しました',
    hashMismatch: '参照画像のモデルハッシュと一致しません',
    settings: 'Civitai 設定を開く',
    coverUnavailable: '配布元の表紙を取得できませんでした。LoRA 一覧で設定できます。',
    versionMatch: 'バージョン一致',
    authHint: '「設定 → Civitai」で有効な API キーを保存し、このバージョンへのアクセス権を確認してください。',
    retry: '再試行',
    catalogOnly: 'LoRA 一覧に追加しました。現在の生成機能ではこのファイルは使えません。',
    added: 'ダウンロードして LoRA 一覧に追加しました',
    details: 'インストール状況と配布元',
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
