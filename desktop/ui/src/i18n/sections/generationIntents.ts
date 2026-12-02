/**
 * 用途、保真度、新對話的預設提示詞清單與「重現原圖」的文字（四種語言）。
 * 工作內容與改編預設原有的名稱與開場白仍在 generate.ts（tasks、referencePresets、swap、chat.starters），這裡只放新增的部分。
 */
import { defineSection } from '../section'
import type { Fidelity, IntentId } from '../../data/generateStore'

export interface GenerationIntentText {
  /** 方案卡上的欄位名稱 */
  intent: string
  fidelity: string
  intents: Record<IntentId, string>
  fidelities: Record<Fidelity, { label: string; hint: string }>
  /** 模型做不到像素層級時的說明 */
  approxWhy: (model: string) => string
  presets: {
    title: string
    /** 分組標題 */
    reference: string
    general: string
    ideas: string
    /** 帶入參考作品時的兩筆新預設 */
    styleFrom: string
    poseFrom: string
    inpaint: string
    /** 清單下方的說明 */
    hint: string
    /** 沒有選用途時的預設 */
    defaultTag: string
  }
  /** 成品的快速調整：只在以來源圖為底的輪次出現 */
  tune: { closer: string; further: string; queued: (denoise: number) => string; hint: string }
  /** 套用助手回覆時工作站調整或略過的事 */
  planNotes: {
    workflowSwitched: string
    modeFallback: (mode: string) => string
    lorasDropped: (count: number) => string
    reissued: string
  }
  reproduce: {
    title: string
    exact: string
    approx: string
    run: string
    reseed: string
    queued: string
  }
}

export const text = defineSection<GenerationIntentText>({
  'zh-TW': {
    intent: '用途',
    fidelity: '保真度',
    intents: { free: '只用文字描述', character: '指定角色生成', edit: '修改既有的圖', reproduce: '重現原圖', 'on-image': '以原圖為底修改', style: '借風格', pose: '借姿勢' },
    fidelities: {
      pixel: { label: '逐像素', hint: '構圖由原圖的像素帶過去' },
      skeleton: { label: '骨架', hint: '姿勢大致保留，細節重畫' },
      approx: { label: '近似', hint: '靠文字描述，每次結果會不同' },
    },
    approxWhy: (model) => `${model} 只支援文生圖，構圖要靠提示詞描述。想逐像素保留構圖，請改用支援圖生圖的模型。`,
    presets: {
      title: '預設提示詞',
      reference: '參考這張圖',
      general: '從這裡開始',
      ideas: '靈感',
      styleFrom: '用這個風格畫別的',
      poseFrom: '借這個姿勢',
      inpaint: '局部重繪',
      hint: '選一筆會把提示詞填進輸入框並設定生成方式，可以再改；按「開始對話」才送出。',
      defaultTag: '預設',
    },
    tune: { closer: '更接近原圖', further: '差異更大', queued: (denoise) => `已用重繪幅度 ${denoise} 再排入 1 張`, hint: '以同一份配方再生成一張，只調整重繪幅度' },
    planNotes: {
      workflowSwitched: '切換工作流後，LoRA 與採樣設定改用該工作流範本的值。',
      modeFallback: (mode) => `助手選了「${mode}」但沒有指定需要的圖，已改回文生圖。`,
      lorasDropped: (count) => `助手的 LoRA 建議有 ${count} 項不相容或資料不完整，已略過。`,
      reissued: '助手第一次給的數值超出模型範圍，已請它重出。',
    },
    reproduce: {
      title: '重現原圖',
      exact: '工作流庫裡有同結構的工作流，會照原配方生成，不經過助手。',
      approx: '原圖的流程不在工作流庫，會用內建配方近似，不經過助手。要完全相同，請先到參考資源把原圖的工作流另存。',
      run: '照原配方生成',
      reseed: '同配方換種子',
      queued: '已排入 1 張',
    },
  },
  'zh-CN': {
    intent: '用途',
    fidelity: '保真度',
    intents: { free: '只用文字描述', character: '指定角色生成', edit: '修改已有的图', reproduce: '重现原图', 'on-image': '以原图为底修改', style: '借风格', pose: '借姿势' },
    fidelities: {
      pixel: { label: '逐像素', hint: '构图由原图的像素带过去' },
      skeleton: { label: '骨架', hint: '姿势大致保留，细节重画' },
      approx: { label: '近似', hint: '靠文字描述，每次结果会不同' },
    },
    approxWhy: (model) => `${model} 只支持文生图，构图要靠提示词描述。想逐像素保留构图，请改用支持图生图的模型。`,
    presets: {
      title: '预设提示词',
      reference: '参考这张图',
      general: '从这里开始',
      ideas: '灵感',
      styleFrom: '用这个风格画别的',
      poseFrom: '借这个姿势',
      inpaint: '局部重绘',
      hint: '选一条会把提示词填进输入框并设置生成方式，可以再改；按“开始对话”才发送。',
      defaultTag: '默认',
    },
    tune: { closer: '更接近原图', further: '差异更大', queued: (denoise) => `已用重绘幅度 ${denoise} 再排入 1 张`, hint: '以同一份配方再生成一张，只调整重绘幅度' },
    planNotes: {
      workflowSwitched: '切换工作流后，LoRA 与采样设置改用该工作流模板的值。',
      modeFallback: (mode) => `助手选了“${mode}”但没有指定需要的图，已改回文生图。`,
      lorasDropped: (count) => `助手的 LoRA 建议有 ${count} 项不兼容或资料不完整，已略过。`,
      reissued: '助手第一次给的数值超出模型范围，已请它重出。',
    },
    reproduce: {
      title: '重现原图',
      exact: '工作流库里有同结构的工作流，会照原配方生成，不经过助手。',
      approx: '原图的流程不在工作流库，会用内置配方近似，不经过助手。要完全相同，请先到参考资源把原图的工作流另存。',
      run: '照原配方生成',
      reseed: '同配方换种子',
      queued: '已排入 1 张',
    },
  },
  en: {
    intent: 'Purpose',
    fidelity: 'Fidelity',
    intents: { free: 'Text only', character: 'With a character', edit: 'Edit an image', reproduce: 'Reproduce the original', 'on-image': 'Edit on top of the original', style: 'Borrow the style', pose: 'Borrow the pose' },
    fidelities: {
      pixel: { label: 'Pixel-level', hint: 'The composition is carried by the original pixels' },
      skeleton: { label: 'Skeleton', hint: 'The pose is roughly kept, details are redrawn' },
      approx: { label: 'Approximate', hint: 'Described in words, so each result differs' },
    },
    approxWhy: (model) => `${model} only does text to image, so the composition has to be described in the prompt. To keep it pixel for pixel, use a model that supports image to image.`,
    presets: {
      title: 'Prompt presets',
      reference: 'From this image',
      general: 'Start here',
      ideas: 'Ideas',
      styleFrom: 'Draw something else in this style',
      poseFrom: 'Borrow this pose',
      inpaint: 'Inpaint',
      hint: 'Picking one fills the prompt box and sets the mode. Edit it freely; nothing is sent until you start the chat.',
      defaultTag: 'Default',
    },
    tune: { closer: 'Closer to the original', further: 'More different', queued: (denoise) => `Queued 1 more image at denoise ${denoise}`, hint: 'Generates one more image with the same recipe, changing only the denoise' },
    planNotes: {
      workflowSwitched: 'Switching the workflow replaced the LoRAs and sampler settings with that workflow\'s template values.',
      modeFallback: (mode) => `The assistant chose “${mode}” without the image it needs, so this went back to text to image.`,
      lorasDropped: (count) => `${count} of the assistant\'s LoRA suggestions were incompatible or incomplete and were skipped.`,
      reissued: 'The assistant\'s first values were outside the model\'s range, so it was asked to redo them.',
    },
    reproduce: {
      title: 'Reproduce the original',
      exact: 'A workflow with the same structure is saved, so this runs the original recipe without the assistant.',
      approx: 'The original workflow is not saved, so this approximates it with the built-in recipe, without the assistant. For an exact match, save the workflow from the reference first.',
      run: 'Generate with the original recipe',
      reseed: 'Same recipe, new seed',
      queued: 'Queued 1 image',
    },
  },
  ja: {
    intent: '用途',
    fidelity: '再現度',
    intents: { free: '文章だけで生成', character: 'キャラクターを指定', edit: '既存の画像を修正', reproduce: '元画像を再現', 'on-image': '元画像をベースに修正', style: '画風を借りる', pose: 'ポーズを借りる' },
    fidelities: {
      pixel: { label: 'ピクセル単位', hint: '構図は元画像のピクセルから引き継がれます' },
      skeleton: { label: '骨格', hint: 'ポーズはおおむね保ち、細部は描き直します' },
      approx: { label: '近似', hint: '文章で説明するため、毎回結果が変わります' },
    },
    approxWhy: (model) => `${model} はテキストからの生成のみのため、構図はプロンプトで説明します。ピクセル単位で構図を保つには、画像から生成できるモデルを使ってください。`,
    presets: {
      title: 'プリセットプロンプト',
      reference: 'この画像を参考に',
      general: 'ここから始める',
      ideas: 'アイデア',
      styleFrom: 'この画風で別の絵を描く',
      poseFrom: 'このポーズを借りる',
      inpaint: '部分描き直し',
      hint: '選ぶとプロンプトが入力欄に入り、生成方式が設定されます。自由に編集でき、「対話を始める」を押すまで送信されません。',
      defaultTag: '既定',
    },
    tune: { closer: '元画像に近づける', further: '違いを大きくする', queued: (denoise) => `描き直しの強さ ${denoise} で 1 枚を追加しました`, hint: '同じレシピで描き直しの強さだけを変えて 1 枚生成します' },
    planNotes: {
      workflowSwitched: 'ワークフローを切り替えたため、LoRA とサンプラー設定はそのワークフローのテンプレート値になりました。',
      modeFallback: (mode) => `アシスタントは「${mode}」を選びましたが必要な画像を指定しなかったため、テキストから生成に戻しました。`,
      lorasDropped: (count) => `アシスタントの LoRA 提案のうち ${count} 件は互換性がないか情報が不足していたため、スキップしました。`,
      reissued: 'アシスタントの最初の数値がモデルの範囲を超えていたため、出し直してもらいました。',
    },
    reproduce: {
      title: '元画像を再現',
      exact: '同じ構造のワークフローが保存されているので、アシスタントを通さず元のレシピで生成します。',
      approx: '元のワークフローは保存されていないため、アシスタントを通さず内蔵レシピで近似します。完全に同じにするには、先に参考資料から元のワークフローを保存してください。',
      run: '元のレシピで生成',
      reseed: '同じレシピで別のシード',
      queued: '1 枚をキューに追加しました',
    },
  },
})
