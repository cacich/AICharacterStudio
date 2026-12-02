/**
 * 已下載的模型（checkpoint）與模型家族的文字（四種語言）：
 * 手動配方的模型清單、CLIP 跳過層數、LoRA 挑選的家族篩選、帶入時改用的模型，以及參考資源的家族提示。
 */
import { defineSection } from '../section'

export interface CheckpointModelsText {
  /** 手動配方模型清單裡，已下載模型那一組的小標 */
  downloaded: string
  /** 已下載的模型按鈕下方的說明：家族與變體 */
  familyOf: (family: string) => string
  /** 家族判斷不出來時的說明 */
  unknownFamily: string
  /** CLIP 跳過層數的滑桿名稱 */
  clipSkip: string
  /** CLIP 跳過層數的說明 */
  clipSkipHint: string
  /** LoRA 挑選：只看和目前模型相容的 LoRA */
  compatibleOnly: (family: string) => string
  /** LoRA 挑選：LoRA 的家族判斷不出來 */
  familyUnknownTag: string
  /** 帶入時改用的已下載模型 */
  carriedModel: (name: string) => string
  /** 參考資源 LoRA：沒有任何已安裝的生成模型和它相容 */
  noModel: (family: string) => string
  noModelHint: (family: string) => string
}

export const text = defineSection<CheckpointModelsText>({
  'zh-TW': {
    downloaded: '已下載的模型',
    familyOf: (family) => `${family}・已下載`,
    unknownFamily: '家族未知',
    clipSkip: 'CLIP 跳過層數',
    clipSkipHint: '1 表示不跳過；SD 1.5 的動漫模型與 Pony 建議 2。',
    compatibleOnly: (family) => `只看相容於 ${family} 的`,
    familyUnknownTag: '家族未知',
    carriedModel: (name) => `改用已下載的模型 ${name}`,
    noModel: (family) => `${family} 的 LoRA・沒有相容的模型`,
    noModelHint: (family) => `這是 ${family} 的 LoRA。檔案已下載，但工作站目前沒有安裝 ${family} 的生成模型（內建或已下載的 checkpoint），帶入圖片生成時會自動停用。安裝一個 ${family} 的模型後就能使用。`,
  },
  'zh-CN': {
    downloaded: '已下载的模型',
    familyOf: (family) => `${family}・已下载`,
    unknownFamily: '家族未知',
    clipSkip: 'CLIP 跳过层数',
    clipSkipHint: '1 表示不跳过；SD 1.5 的动漫模型与 Pony 建议 2。',
    compatibleOnly: (family) => `只看兼容 ${family} 的`,
    familyUnknownTag: '家族未知',
    carriedModel: (name) => `改用已下载的模型 ${name}`,
    noModel: (family) => `${family} 的 LoRA・没有兼容的模型`,
    noModelHint: (family) => `这是 ${family} 的 LoRA。文件已下载，但工作站目前没有安装 ${family} 的生成模型（内置或已下载的 checkpoint），带入图片生成时会自动停用。安装一个 ${family} 的模型后就能使用。`,
  },
  en: {
    downloaded: 'Downloaded models',
    familyOf: (family) => `${family} · downloaded`,
    unknownFamily: 'Unknown family',
    clipSkip: 'CLIP skip',
    clipSkipHint: '1 skips nothing; SD 1.5 anime models and Pony recommend 2.',
    compatibleOnly: (family) => `Only ${family}-compatible`,
    familyUnknownTag: 'Unknown family',
    carriedModel: (name) => `Using downloaded model ${name}`,
    noModel: (family) => `${family} LoRA · no matching model`,
    noModelHint: (family) => `This LoRA was made for ${family}. The file is downloaded, but no ${family} generation model is installed (built-in or downloaded checkpoint), so it is turned off when you carry this artwork into Generate. Install a ${family} model to use it.`,
  },
  ja: {
    downloaded: 'ダウンロード済みのモデル',
    familyOf: (family) => `${family}・ダウンロード済み`,
    unknownFamily: 'ファミリー不明',
    clipSkip: 'CLIP スキップ',
    clipSkipHint: '1 はスキップなし。SD 1.5 のアニメ系モデルと Pony は 2 が推奨です。',
    compatibleOnly: (family) => `${family} 対応のみ`,
    familyUnknownTag: 'ファミリー不明',
    carriedModel: (name) => `ダウンロード済みのモデル ${name} を使用`,
    noModel: (family) => `${family} 用 LoRA・対応モデルなし`,
    noModelHint: (family) => `${family} 用の LoRA です。ファイルはダウンロード済みですが、${family} の生成モデル（内蔵またはダウンロード済みの checkpoint）が入っていないため、画像生成に取り込むとオフになります。${family} のモデルを入れると使えます。`,
  },
})
