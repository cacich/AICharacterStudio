/**
 * 跨功能帶入的資料：例如從參考資源把一張圖的生成參數帶到圖片生成。
 * 來源畫面寫入後跳轉，目的畫面讀取並套用；串接時圖片生成頁從這裡取出參數填進表單。
 */
import { reactive } from 'vue'

export interface GenerateDraft {
  outputId?: string
  artworkId?: string
  /** 來源作品的檔名 */
  source: string
  model: string
  /** 原圖的模型對應到的已安裝 checkpoint（shared_models/checkpoints 底下的相對路徑）；沒有就照舊對應到內建模型 */
  checkpoint?: string
  /** 工作站產出的原始排程設定。workflowId 為 null 表示當時使用內建流程。 */
  baseModel?: string
  workflowId?: string | null
  refinement?: { width?: number; height?: number; steps?: number; seed?: number; denoise?: number }
  clipSkip?: number
  /** Krea 2 的 NAG 負向強度（工作站產出才有） */
  negativeStrength?: number
  workflow: string
  loras: { name: string; weight: number; clip: number; enabled?: boolean; extendWorkflow?: boolean }[]
  sampler: string
  scheduler: string
  steps: number
  cfg: number
  seed: number
  denoise: number
  width: number
  height: number
  positive: string
  negative: string
}

export interface LoraDraft {
  name: string
  weight: number
  clip: number
  triggers: string[]
}

/** 從圖片標記轉成的局部重繪：遮罩圖（透明處要重繪）與原圖的提示詞 */
export interface InpaintDraft {
  /** 上傳後的遮罩圖紀錄 ID */
  id: string
  label: string
  /** 寬 ÷ 高 */
  ratio: number
  /** 原圖所屬角色 */
  characterId?: string
  positive?: string
  negative?: string
}

export const handoff = reactive({
  /** 等待圖片生成頁套用的參數 */
  generate: null as GenerateDraft | null,
  /** 等待圖片生成頁加入 LoRA 組合的項目 */
  generateLora: null as LoraDraft | null,
  /** 等待參考資源套用的篩選：只看用到某個 LoRA 的作品 */
  referencesLora: null as string | null,
  /** 等待參考資源套用的篩選：只看某個工作流結構（結構指紋）的作品 */
  referencesWorkflow: null as string | null,
  /** 等待參考資源開啟詳情的參考圖 ID（例如從任務監控的下載列） */
  referencesArt: null as string | null,
  /** 等待圖片生成頁選用的角色（charactersStore 的 id） */
  generateCharacter: null as string | null,
  /** 等待圖片生成頁選用的工作流（名稱加版本，例如「Anima 文生圖 v3」） */
  generateWorkflow: null as string | null,
  /** 等待圖片生成頁開成手動配方局部重繪的遮罩圖 */
  generateInpaint: null as InpaintDraft | null,
  /** 等待訓練素材切換到的角色（實際模式是角色 ID，示意模式是角色名稱） */
  assetsCharacter: null as string | null,
  /** 等待訓練素材選中的圖：由產出加入的那一張素材的圖片 ID */
  assetsFocus: null as string | null,
  /** 等待訓練工作台直接開啟快照建立器並預選的角色（實際模式是角色 ID，示意模式是角色名稱） */
  trainSnapshot: null as { character: string } | null,
})
