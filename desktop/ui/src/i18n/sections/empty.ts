/**
 * 清單的空狀態（四種語言）：分成「還沒有資料」與「篩選後沒有結果」。
 * 篩選無結果的標題沿用各功能原本的字串，這裡只放「還沒有資料」的說明與共用按鈕。
 */
import { defineSection } from '../section'

interface Block {
  title: string
  hint: string
  action: string
}

export interface EmptyText {
  /** 篩選無結果時：清掉搜尋字與所有篩選條件 */
  clearFilters: string
  /** 只有搜尋框的清單：清掉搜尋字 */
  clearSearch: string
  /** 跳到圖片生成 */
  goGenerate: string
  /** 角色管理：一個角色都沒有 */
  roster: Block
  /** 我的產出：一張產出都沒有 */
  outputs: { title: string; hint: string }
  /** 訓練素材：目前角色一張素材都沒有 */
  training: Block
  /** 訓練素材：一個角色都沒有（素材依角色整理） */
  trainingNoCharacter: Block
  /** 生成的對話清單：一場對話都沒有 */
  sessions: { title: string }
  /** LoRA 一覽：一個 LoRA 都沒有 */
  lora: Block
  /** 訓練工作台：一份資料集快照都沒有 */
  snapshots: Block
  /** 快照建立器：沒有任何可選的圖 */
  snapshotPool: { title: string; hint: string }
  /** 參考資源：一張作品都沒有；hint 是可以新增作品時（實際資料），folderHint 是只能從資料夾讀時 */
  refs: { title: string; hint: string; folderHint: string }
  /** 工作流庫：一個工作流都沒有 */
  workflows: Block
  /** 任務監控：沒有執行中的任務時的次要按鈕 */
  jobs: { history: string }
  /** 任務監控的歷史面板：一筆紀錄都沒有 */
  history: { title: string }
}

export const text = defineSection<EmptyText>({
  'zh-TW': {
    clearFilters: '清除篩選',
    clearSearch: '清除搜尋',
    goGenerate: '去圖片生成',
    roster: {
      title: '還沒有角色',
      hint: '建立角色後，就能為它生成圖片、整理訓練素材與訓練 LoRA。',
      action: '新增第一個角色',
    },
    outputs: {
      title: '還沒有產出',
      hint: '在圖片生成做出的圖會出現在這裡，可以挑片、加入訓練素材。',
    },
    training: {
      title: '這個角色還沒有訓練素材',
      hint: '匯入官方圖或他人作品，或從我的產出加入。也可以把圖片拖進這個畫面，或按 Ctrl+V 貼上。',
      action: '匯入圖片',
    },
    trainingNoCharacter: {
      title: '還沒有角色',
      hint: '訓練素材依角色整理，先建立角色再匯入圖片。',
      action: '去角色管理',
    },
    sessions: { title: '還沒有對話' },
    lora: {
      title: '還沒有 LoRA',
      hint: '把 .safetensors 放進 shared_models/loras 後按重新整理，或訓練自己的 LoRA。',
      action: '訓練新 LoRA',
    },
    snapshots: {
      title: '還沒有資料集快照',
      hint: '快照會固定這次訓練要用的圖片與 caption。',
      action: '建立新快照',
    },
    snapshotPool: {
      title: '還沒有已核准的訓練素材',
      hint: '先到訓練素材核准圖片並補上 caption。',
    },
    refs: {
      title: '還沒有參考作品',
      hint: '把圖片放進來源資料夾，再從「來源資料夾」選單按「重新整理」；也可以用「新增參考」一次加入一張。',
      folderHint: '把圖片放進來源資料夾，再從「來源資料夾」選單按「重新整理」。',
    },
    workflows: {
      title: '還沒有工作流',
      hint: '匯入 ComfyUI 的工作流 JSON，或從參考資源的作品另存。',
      action: '匯入工作流',
    },
    jobs: { history: '查看歷史紀錄' },
    history: { title: '還沒有任務紀錄' },
  },
  'zh-CN': {
    clearFilters: '清除筛选',
    clearSearch: '清除搜索',
    goGenerate: '去图片生成',
    roster: {
      title: '还没有角色',
      hint: '创建角色后，就能为它生成图片、整理训练素材和训练 LoRA。',
      action: '新增第一个角色',
    },
    outputs: {
      title: '还没有产出',
      hint: '在图片生成里做出的图会出现在这里，可以挑片、加入训练素材。',
    },
    training: {
      title: '这个角色还没有训练素材',
      hint: '导入官方图或他人作品，或从我的产出加入。也可以把图片拖进这个画面，或按 Ctrl+V 粘贴。',
      action: '导入图片',
    },
    trainingNoCharacter: {
      title: '还没有角色',
      hint: '训练素材按角色整理，请先创建角色再导入图片。',
      action: '去角色管理',
    },
    sessions: { title: '还没有对话' },
    lora: {
      title: '还没有 LoRA',
      hint: '把 .safetensors 放进 shared_models/loras 后点刷新，或训练自己的 LoRA。',
      action: '训练新 LoRA',
    },
    snapshots: {
      title: '还没有数据集快照',
      hint: '快照会固定这次训练要用的图片和 caption。',
      action: '建立新快照',
    },
    snapshotPool: {
      title: '还没有已核准的训练素材',
      hint: '先到训练素材核准图片并补上 caption。',
    },
    refs: {
      title: '还没有参考作品',
      hint: '把图片放进来源文件夹，再从“来源文件夹”菜单点“刷新”；也可以用“新增参考”一次加入一张。',
      folderHint: '把图片放进来源文件夹，再从“来源文件夹”菜单点“刷新”。',
    },
    workflows: {
      title: '还没有工作流',
      hint: '导入 ComfyUI 的工作流 JSON，或从参考资源的作品另存。',
      action: '导入工作流',
    },
    jobs: { history: '查看历史记录' },
    history: { title: '还没有任务记录' },
  },
  en: {
    clearFilters: 'Clear filters',
    clearSearch: 'Clear search',
    goGenerate: 'Go to Generate',
    roster: {
      title: 'No characters yet',
      hint: 'Once you create a character, you can generate images for it, collect training assets and train LoRAs.',
      action: 'Add your first character',
    },
    outputs: {
      title: 'No outputs yet',
      hint: 'Images you make in Generate show up here, ready to cull or add to training assets.',
    },
    training: {
      title: 'No training assets for this character yet',
      hint: 'Import official art or work by others, or add from My outputs. You can also drop images onto this screen or paste with Ctrl+V.',
      action: 'Import images',
    },
    trainingNoCharacter: {
      title: 'No characters yet',
      hint: 'Training assets are organized by character. Create a character first, then import images.',
      action: 'Go to Characters',
    },
    sessions: { title: 'No chats yet' },
    lora: {
      title: 'No LoRAs yet',
      hint: 'Put .safetensors files in shared_models/loras and press Refresh, or train your own LoRA.',
      action: 'Train a new LoRA',
    },
    snapshots: {
      title: 'No dataset snapshots yet',
      hint: 'A snapshot locks in the images and captions this training run will use.',
      action: 'New snapshot',
    },
    snapshotPool: {
      title: 'No approved training assets yet',
      hint: 'Approve images in Training assets and give them captions first.',
    },
    refs: {
      title: 'No references yet',
      hint: 'Put images in the source folder, then choose Refresh from the Source folder menu. You can also use Add reference to add one at a time.',
      folderHint: 'Put images in the source folder, then choose Refresh from the Source folder menu.',
    },
    workflows: {
      title: 'No workflows yet',
      hint: 'Import a ComfyUI workflow JSON, or save one from a reference image.',
      action: 'Import workflow',
    },
    jobs: { history: 'View history' },
    history: { title: 'No job history yet' },
  },
  ja: {
    clearFilters: '絞り込みを解除',
    clearSearch: '検索をクリア',
    goGenerate: '画像生成へ',
    roster: {
      title: 'キャラクターがまだありません',
      hint: 'キャラクターを作成すると、画像の生成、学習素材の整理、LoRA の学習ができるようになります。',
      action: '最初のキャラクターを追加',
    },
    outputs: {
      title: '生成物がまだありません',
      hint: '画像生成で作った画像がここに表示され、選別したり学習素材に加えたりできます。',
    },
    training: {
      title: 'このキャラクターの学習素材はまだありません',
      hint: '公式画像や他の人の作品を取り込むか、自分の生成物から追加します。画像をこの画面にドラッグするか、Ctrl+V で貼り付けることもできます。',
      action: '画像を取り込む',
    },
    trainingNoCharacter: {
      title: 'キャラクターがまだありません',
      hint: '学習素材はキャラクターごとに整理します。先にキャラクターを作成してから画像を取り込んでください。',
      action: 'キャラクター管理へ',
    },
    sessions: { title: '会話はまだありません' },
    lora: {
      title: 'LoRA がまだありません',
      hint: '.safetensors を shared_models/loras に置いて再読み込みするか、自分で LoRA を学習します。',
      action: '新しい LoRA を学習',
    },
    snapshots: {
      title: 'データセットのスナップショットがまだありません',
      hint: 'スナップショットは今回の学習に使う画像と caption を固定します。',
      action: '新しいスナップショット',
    },
    snapshotPool: {
      title: '承認済みの学習素材がまだありません',
      hint: '先に学習素材で画像を承認し、caption を付けてください。',
    },
    refs: {
      title: '参考作品がまだありません',
      hint: '画像を参照元フォルダに置き、「参照元フォルダ」メニューの「再読み込み」を押します。「参考画像を追加」から 1 枚ずつ追加することもできます。',
      folderHint: '画像を参照元フォルダに置き、「参照元フォルダ」メニューの「再読み込み」を押します。',
    },
    workflows: {
      title: 'ワークフローがまだありません',
      hint: 'ComfyUI のワークフロー JSON を取り込むか、参考資料の作品から保存します。',
      action: 'ワークフローを取り込む',
    },
    jobs: { history: '履歴を見る' },
    history: { title: 'ジョブの履歴はまだありません' },
  },
})
