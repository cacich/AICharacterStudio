/**
 * 圖片生成的補充文字（四種語言）：方案卡的細節與 LoRA 調整建議、手動配方與配方側欄的零星標籤、
 * 對話附件，以及生成資料層丟出的錯誤與助手通知。
 * 「角色」「服裝」「模型強度」「身材比例」「動作一覽」等已有的字，畫面直接從原本的語言檔取。
 */
import { defineSection } from '../section'

export interface GenerateExtraText {
  plan: {
    title: string
    direction: { preserved: string; changed: string; expanded: string }
    /** 生成按鈕群組的名稱 */
    count: string
    zoomReference: (label: string) => string
    referenceAlt: string
    /** 「30 步」的單位 */
    steps: string
    workflowDefault: string
    toSamplers: (nodes: string[]) => string
    noSampler: string
    fullPrompt: string
  }
  loraReview: {
    title: string
    status: { pending: string; accepted: string; dismissed: string }
    adjust: string
    enable: string
    add: string
    confirm: string
    dismiss: string
  }
  round: {
    review: string
    /** 填進輸入框、請助手檢視這一輪的要求 */
    reviewRequest: string
  }
  attachments: { full: string; saveToDraft: string }
  manual: { builtin: string; bodyFront: string; bodyApplied: string; drawMask: string }
  recipe: { bodyFront: string }
  assistantLogin: string
  /** 生成資料層丟出的錯誤與助手通知 */
  store: {
    loraIncompatible: string
    loraRecipeChanged: string
    workflowRemoved: string
    characterRemoved: string
    positiveRequired: string
    roundLimit: string
    planWorkflowUnknown: string
    roundRange: string
    loraPending: string
    pendingRound: string
    noPlan: string
    pickPlan: string
    recipeDiffers: string
    assistantNotConnected: string
    referenceMissing: string
    outfitMissing: string
    swapWorkflowLocked: string
    builtinModeUnavailable: string
    planWorkflowUnavailable: string
  }
}

export const text = defineSection<GenerateExtraText>({
  'zh-TW': {
    plan: {
      title: '生成方案',
      direction: { preserved: '沿用的風格', changed: '依你要求改動', expanded: 'AI 自主補足' },
      count: '生成張數',
      zoomReference: (label) => `放大檢視參考圖 · ${label}`,
      referenceAlt: '本方案參考原圖',
      steps: '步',
      workflowDefault: '工作流預設',
      toSamplers: (nodes) => '連到採樣節點 ' + nodes.join('、'),
      noSampler: '未追蹤到通往成品的採樣節點',
      fullPrompt: '查看完整提示詞',
    },
    loraReview: {
      title: 'LoRA 調整建議',
      status: { pending: '待確認', accepted: '已套用', dismissed: '已略過' },
      adjust: '調整',
      enable: '啟用',
      add: '新增',
      confirm: '確認套用 LoRA',
      dismiss: '略過建議',
    },
    round: {
      review: '一起檢視這一輪',
      reviewRequest: '請比較這一輪與方案的參考圖、實際執行設定，分析結果與問題。',
    },
    attachments: { full: '附件已滿，請先移除一張草稿圖片。', saveToDraft: '加入對話草稿' },
    manual: { builtin: '內建配方', bodyFront: '生成時放在提示詞前段', bodyApplied: '生成時套用', drawMask: '繪製遮罩' },
    recipe: { bodyFront: '提示詞前段' },
    assistantLogin: '登入助手',
    store: {
      loraIncompatible: 'LoRA 建議裡有檔案已不相容或被移除，請重新要求調整。',
      loraRecipeChanged: '此 LoRA 的配方已變更，請重新要求調整。',
      workflowRemoved: '工作流版本已移除，請重新選擇工作流',
      characterRemoved: '所選角色已移除，請重新選擇角色',
      positiveRequired: '請填寫 Positive Prompt',
      roundLimit: '每輪上限為 128 張',
      planWorkflowUnknown: '無法確認此方案的工作流版本，請重新取得方案。',
      roundRange: '每輪可生成 1 至 128 張',
      loraPending: '請先在方案卡確認或略過 LoRA 建議。',
      pendingRound: '上一輪送出狀態尚未確認，請重新整理以同步任務。',
      noPlan: '目前還沒有生成方案。請先告訴我想畫什麼，或請我依目前配方建立方案。',
      pickPlan: '請先指定剛才討論的方案，或直接使用方案卡的生成按鈕。',
      recipeDiffers: '目前配方和最近的方案版本不同，請點選要使用的方案卡生成。',
      assistantNotConnected: '請先在助手設定測試並儲存連線',
      referenceMissing: '找不到帶入的參考原圖，請重新帶入圖片。',
      outfitMissing: '請從服裝庫重新選擇服裝參考圖。',
      swapWorkflowLocked: '換角方案不可自行更換工作流，請另行指定。',
      builtinModeUnavailable: '無法採用指定的內建模式',
      planWorkflowUnavailable: '方案指定的工作流已無法使用',
    },
  },
  'zh-CN': {
    plan: {
      title: '生成方案',
      direction: { preserved: '沿用的风格', changed: '按你的要求改动', expanded: 'AI 自主补充' },
      count: '生成张数',
      zoomReference: (label) => `放大查看参考图 · ${label}`,
      referenceAlt: '本方案参考原图',
      steps: '步',
      workflowDefault: '工作流默认',
      toSamplers: (nodes) => '连到采样节点 ' + nodes.join('、'),
      noSampler: '未追踪到通往成品的采样节点',
      fullPrompt: '查看完整提示词',
    },
    loraReview: {
      title: 'LoRA 调整建议',
      status: { pending: '待确认', accepted: '已应用', dismissed: '已跳过' },
      adjust: '调整',
      enable: '启用',
      add: '新增',
      confirm: '确认应用 LoRA',
      dismiss: '跳过建议',
    },
    round: {
      review: '一起检视这一轮',
      reviewRequest: '请比较这一轮与方案的参考图、实际执行设置，分析结果与问题。',
    },
    attachments: { full: '附件已满，请先移除一张草稿图片。', saveToDraft: '加入对话草稿' },
    manual: { builtin: '内置配方', bodyFront: '生成时放在提示词前段', bodyApplied: '生成时应用', drawMask: '绘制遮罩' },
    recipe: { bodyFront: '提示词前段' },
    assistantLogin: '登录助手',
    store: {
      loraIncompatible: 'LoRA 建议里有文件已不兼容或被移除，请重新要求调整。',
      loraRecipeChanged: '此 LoRA 的配方已变更，请重新要求调整。',
      workflowRemoved: '工作流版本已移除，请重新选择工作流',
      characterRemoved: '所选角色已移除，请重新选择角色',
      positiveRequired: '请填写 Positive Prompt',
      roundLimit: '每轮上限为 128 张',
      planWorkflowUnknown: '无法确认此方案的工作流版本，请重新获取方案。',
      roundRange: '每轮可生成 1 至 128 张',
      loraPending: '请先在方案卡确认或跳过 LoRA 建议。',
      pendingRound: '上一轮提交状态尚未确认，请刷新以同步任务。',
      noPlan: '目前还没有生成方案。请先告诉我想画什么，或让我按当前配方建立方案。',
      pickPlan: '请先指定刚才讨论的方案，或直接使用方案卡的生成按钮。',
      recipeDiffers: '当前配方和最近的方案版本不同，请点击要使用的方案卡生成。',
      assistantNotConnected: '请先在助手设置中测试并保存连接',
      referenceMissing: '找不到带入的参考原图，请重新带入图片。',
      outfitMissing: '请从服装库重新选择服装参考图。',
      swapWorkflowLocked: '换角方案不能自行更换工作流，请另行指定。',
      builtinModeUnavailable: '无法采用指定的内置模式',
      planWorkflowUnavailable: '方案指定的工作流已无法使用',
    },
  },
  en: {
    plan: {
      title: 'Generation plan',
      direction: { preserved: 'Style kept', changed: 'Changed as requested', expanded: 'Filled in by AI' },
      count: 'Number of images',
      zoomReference: (label) => `Enlarge reference image · ${label}`,
      referenceAlt: 'Reference image for this plan',
      steps: 'steps',
      workflowDefault: 'Workflow default',
      toSamplers: (nodes) => `Feeds sampler ${nodes.join(', ')}`,
      noSampler: 'No sampler leading to the output was found',
      fullPrompt: 'Show full prompt',
    },
    loraReview: {
      title: 'LoRA suggestions',
      status: { pending: 'Pending', accepted: 'Applied', dismissed: 'Skipped' },
      adjust: 'Adjust',
      enable: 'Turn on',
      add: 'Add',
      confirm: 'Apply LoRA',
      dismiss: 'Skip suggestion',
    },
    round: {
      review: 'Review this round',
      reviewRequest: 'Compare this round with the plan’s reference image and the settings actually used, then analyze the results and any problems.',
    },
    attachments: { full: 'Attachments are full. Remove a draft image first.', saveToDraft: 'Add to message draft' },
    manual: { builtin: 'Built-in recipe', bodyFront: 'placed at the start of the prompt', bodyApplied: 'applied when generating', drawMask: 'Draw mask' },
    recipe: { bodyFront: 'start of prompt' },
    assistantLogin: 'Sign in to assistant',
    store: {
      loraIncompatible: 'A suggested LoRA file is no longer compatible or was removed. Ask for the adjustment again.',
      loraRecipeChanged: 'The recipe for this LoRA has changed. Ask for the adjustment again.',
      workflowRemoved: 'This workflow version was removed. Choose a workflow again.',
      characterRemoved: 'A selected character was removed. Choose the characters again.',
      positiveRequired: 'Enter a positive prompt',
      roundLimit: 'Up to 128 images per round',
      planWorkflowUnknown: 'Can’t confirm the workflow version for this plan. Get the plan again.',
      roundRange: 'Each round can generate 1 to 128 images',
      loraPending: 'Confirm or skip the LoRA suggestions on the plan card first.',
      pendingRound: 'The previous round’s submission isn’t confirmed yet. Refresh to sync tasks.',
      noPlan: 'There’s no generation plan yet. Tell me what you’d like to draw, or ask me to build a plan from the current recipe.',
      pickPlan: 'Point to the plan we just discussed, or use the generate button on its plan card.',
      recipeDiffers: 'The current recipe differs from the latest plan. Generate from the plan card you want to use.',
      assistantNotConnected: 'Test and save the connection in assistant settings first',
      referenceMissing: 'Can’t find the reference image that was brought in. Bring in the image again.',
      outfitMissing: 'Choose the outfit reference from the outfit library again.',
      swapWorkflowLocked: 'A character swap plan can’t change the workflow on its own. Choose the workflow separately.',
      builtinModeUnavailable: 'Can’t use the specified built-in mode',
      planWorkflowUnavailable: 'The workflow specified by the plan is no longer available',
    },
  },
  ja: {
    plan: {
      title: '生成プラン',
      direction: { preserved: '引き継ぐスタイル', changed: 'リクエストに応じた変更', expanded: 'AI が補ったもの' },
      count: '生成枚数',
      zoomReference: (label) => `参照画像を拡大 · ${label}`,
      referenceAlt: 'このプランの参照元画像',
      steps: 'ステップ',
      workflowDefault: 'ワークフローの既定値',
      toSamplers: (nodes) => `サンプラーノード ${nodes.join('、')} に接続`,
      noSampler: '出力につながるサンプラーノードが見つかりません',
      fullPrompt: 'プロンプト全文を表示',
    },
    loraReview: {
      title: 'LoRA の調整提案',
      status: { pending: '確認待ち', accepted: '適用済み', dismissed: 'スキップ済み' },
      adjust: '調整',
      enable: 'オン',
      add: '追加',
      confirm: 'LoRA を適用',
      dismiss: '提案をスキップ',
    },
    round: {
      review: 'このラウンドを一緒に確認',
      reviewRequest: 'このラウンドをプランの参照画像と実際の実行設定と比べて、結果と問題点を分析してください。',
    },
    attachments: { full: '添付がいっぱいです。先に下書きの画像を 1 枚外してください。', saveToDraft: 'メッセージの下書きに追加' },
    manual: { builtin: '内蔵レシピ', bodyFront: '生成時はプロンプトの前半に配置', bodyApplied: '生成時に適用', drawMask: 'マスクを描く' },
    recipe: { bodyFront: 'プロンプト前半' },
    assistantLogin: 'アシスタントにログイン',
    store: {
      loraIncompatible: '提案された LoRA に、互換性がなくなったか削除されたファイルがあります。もう一度調整を依頼してください。',
      loraRecipeChanged: 'この LoRA のレシピが変更されました。もう一度調整を依頼してください。',
      workflowRemoved: 'ワークフローのバージョンが削除されました。ワークフローを選び直してください',
      characterRemoved: '選択したキャラクターが削除されました。キャラクターを選び直してください',
      positiveRequired: 'Positive Prompt を入力してください',
      roundLimit: '1 ラウンドの上限は 128 枚です',
      planWorkflowUnknown: 'このプランのワークフローのバージョンを確認できません。プランを取得し直してください。',
      roundRange: '1 ラウンドで生成できるのは 1〜128 枚です',
      loraPending: '先にプランカードで LoRA の提案を確定するかスキップしてください。',
      pendingRound: '前のラウンドの送信状態がまだ確認できていません。再読み込みしてタスクを同期してください。',
      noPlan: 'まだ生成プランがありません。描きたいものを教えるか、現在のレシピからプランを作るよう依頼してください。',
      pickPlan: '先ほど話したプランを指定するか、プランカードの生成ボタンを使ってください。',
      recipeDiffers: '現在のレシピは最新のプランと異なります。使いたいプランカードから生成してください。',
      assistantNotConnected: '先にアシスタント設定で接続をテストして保存してください',
      referenceMissing: '取り込んだ参照元画像が見つかりません。画像を取り込み直してください。',
      outfitMissing: '衣装ライブラリから衣装の参照画像を選び直してください。',
      swapWorkflowLocked: 'キャラクター差し替えのプランではワークフローを変更できません。別途指定してください。',
      builtinModeUnavailable: '指定された内蔵モードは使用できません',
      planWorkflowUnavailable: 'プランで指定されたワークフローは使用できなくなりました',
    },
  },
})
