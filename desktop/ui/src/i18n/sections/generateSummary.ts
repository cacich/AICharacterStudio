/**
 * 「這次要做什麼」的文字（四種語言）：輸入框下方的一行摘要、用途視窗，以及新對話輸入框輪流顯示的例句。
 * 用途、工作內容、改編方向、圖片用途標籤、問題說明與修正等已有的字，畫面直接從原本的語言檔取。
 */
import { defineSection } from '../section'

export interface GenerateSummaryText {
  /** 輸入框下方（或對話頂部）的一行摘要 */
  line: {
    /** 最前面的實心標 */
    tag: string
    change: string
    /** 有擋下生成的問題時的警示標 */
    issues: (count: number) => string
  }
  dialog: {
    title: string
    /** 副標：帶入的參考原圖 */
    reference: (label: string) => string
    /** 沒有參考原圖時的副標 */
    neutralNew: string
    neutralEdit: string
    /** 用途區的標題：帶入原圖、一般起頭、進行中的對話 */
    fromArt: string
    start: string
    remix: string
    pickHint: string
    remixHint: string
    /** 帶入原圖時，不用這張圖的兩個選項 */
    withoutArt: string
    inpaint: string
    /** 各用途的一句說明（標題沿用原本的字） */
    tiles: { styleFrom: string; swap: string; light: string; camera: string; pose: string; reproduce: string; remixStyle: string }
    /** 右欄：會這樣生成 */
    how: string
    closeness: string
    noImage: string
    noAssistant: string
    /** 接近原圖的原因 */
    why: { styleOnly: string; textOnly: (model: string) => string; reproduceExact: string; reproduceApprox: string }
    viewLoras: string
    /** 底部的說明 */
    footNew: string
    footEdit: string
    footReproduce: string
    reseed: string
    apply: string
  }
  /** 新對話輸入框輪流顯示的例句 */
  example: (line: string) => string
}

export const text = defineSection<GenerateSummaryText>({
  'zh-TW': {
    line: { tag: '這次要做', change: '更改', issues: (count) => `${count} 項需要處理` },
    dialog: {
      title: '這次要做什麼',
      reference: (label) => `參考 ${label}`,
      neutralNew: '選擇開始的方式，以及要用的角色與參考圖',
      neutralEdit: '調整這場對話的角色、參考圖與工作流',
      fromArt: '拿這張圖做什麼',
      start: '怎麼開始',
      remix: '改編方向',
      pickHint: '選一項會決定生成方式，並把預設提示詞填進輸入框，可以再改。',
      remixHint: '選一項會把對應的要求放進輸入框，按「送出」才送出。',
      withoutArt: '不用這張圖',
      inpaint: '局部重繪（到手動配方）',
      tiles: {
        styleFrom: '助手看圖，寫新的提示詞',
        swap: '以原圖為底，換成你的角色',
        light: '以原圖為底，只改光線與氣氛',
        camera: '同一個場景，換拍攝角度',
        pose: '只取人物姿勢，其餘重畫',
        reproduce: '不經助手，照原配方直接生成',
        remixStyle: '沿用原圖風格，畫新的畫面',
      },
      how: '會這樣生成',
      closeness: '接近原圖',
      noImage: '沒有圖',
      noAssistant: '不經助手',
      why: {
        styleOnly: '只借風格，構圖會不同',
        textOnly: (model) => `${model} 用不到這張圖，靠文字描述`,
        reproduceExact: '工作流庫裡有同結構的工作流',
        reproduceApprox: '原圖的流程不在工作流庫',
      },
      viewLoras: '查看 LoRA',
      footNew: '套用後回到輸入框，按「開始對話」才送出。',
      footEdit: '套用後設定就會更新；改編方向會放進輸入框，按「送出」才送出。',
      footReproduce: '不經過助手，直接排入一張。',
      reseed: '換一個種子',
      apply: '套用',
    },
    example: (line) => `例如：${line}`,
  },
  'zh-CN': {
    line: { tag: '这次要做', change: '更改', issues: (count) => `${count} 项需要处理` },
    dialog: {
      title: '这次要做什么',
      reference: (label) => `参考 ${label}`,
      neutralNew: '选择开始的方式，以及要用的角色与参考图',
      neutralEdit: '调整这场对话的角色、参考图与工作流',
      fromArt: '拿这张图做什么',
      start: '怎么开始',
      remix: '改编方向',
      pickHint: '选一项会决定生成方式，并把预设提示词填进输入框，可以再改。',
      remixHint: '选一项会把对应的要求放进输入框，按“发送”才发送。',
      withoutArt: '不用这张图',
      inpaint: '局部重绘（到手动配方）',
      tiles: {
        styleFrom: '助手看图，写新的提示词',
        swap: '以原图为底，换成你的角色',
        light: '以原图为底，只改光线与氛围',
        camera: '同一个场景，换拍摄角度',
        pose: '只取人物姿势，其余重画',
        reproduce: '不经助手，照原配方直接生成',
        remixStyle: '沿用原图风格，画新的画面',
      },
      how: '会这样生成',
      closeness: '接近原图',
      noImage: '没有图',
      noAssistant: '不经助手',
      why: {
        styleOnly: '只借风格，构图会不同',
        textOnly: (model) => `${model} 用不到这张图，靠文字描述`,
        reproduceExact: '工作流库里有同结构的工作流',
        reproduceApprox: '原图的流程不在工作流库',
      },
      viewLoras: '查看 LoRA',
      footNew: '应用后回到输入框，按“开始对话”才发送。',
      footEdit: '应用后设置就会更新；改编方向会放进输入框，按“发送”才发送。',
      footReproduce: '不经过助手，直接排入一张。',
      reseed: '换一个种子',
      apply: '应用',
    },
    example: (line) => `例如：${line}`,
  },
  en: {
    line: { tag: 'Task', change: 'Change', issues: (count) => `${count} to fix` },
    dialog: {
      title: 'What to make this time',
      reference: (label) => `Reference: ${label}`,
      neutralNew: 'Pick how to start, and the characters and images to use',
      neutralEdit: 'Adjust this chat’s characters, images and workflow',
      fromArt: 'What to do with this image',
      start: 'How to start',
      remix: 'Remix direction',
      pickHint: 'Your choice sets the mode and puts a starter prompt in the box. You can edit it.',
      remixHint: 'Your choice puts a request in the box. Nothing is sent until you press Send.',
      withoutArt: 'Without this image',
      inpaint: 'Inpaint (manual recipe)',
      tiles: {
        styleFrom: 'The assistant studies it and writes a new prompt',
        swap: 'Built on the original, with your character',
        light: 'Built on the original, only light and mood change',
        camera: 'The same scene from another angle',
        pose: 'Takes only the pose; the rest is redrawn',
        reproduce: 'Runs the original recipe directly, no assistant',
        remixStyle: 'Keeps the original style, draws a new scene',
      },
      how: 'How it will generate',
      closeness: 'Closeness',
      noImage: 'No image',
      noAssistant: 'No assistant',
      why: {
        styleOnly: 'Only the style is borrowed; the composition changes',
        textOnly: (model) => `${model} can’t use this image, so it is described in words`,
        reproduceExact: 'A workflow with the same structure is saved',
        reproduceApprox: 'The original workflow is not saved',
      },
      viewLoras: 'View LoRAs',
      footNew: 'Applying returns you to the prompt box. Nothing is sent until you press Start chat.',
      footEdit: 'Settings update when you apply. A remix direction goes into the box and is sent when you press Send.',
      footReproduce: 'Queues one image directly, without the assistant.',
      reseed: 'New seed',
      apply: 'Apply',
    },
    example: (line) => `e.g. ${line}`,
  },
  ja: {
    line: { tag: '今回やること', change: '変更', issues: (count) => `要対応 ${count} 件` },
    dialog: {
      title: '今回やること',
      reference: (label) => `参考：${label}`,
      neutralNew: '始め方と、使うキャラクター・参考画像を選びます',
      neutralEdit: 'この対話のキャラクター・参考画像・ワークフローを調整します',
      fromArt: 'この画像で何をするか',
      start: '始め方',
      remix: 'アレンジの方向',
      pickHint: '選ぶと生成方式が決まり、入力欄にプロンプトの例が入ります。あとで編集できます。',
      remixHint: '選ぶと入力欄に依頼文が入ります。「送信」を押すまで送られません。',
      withoutArt: 'この画像を使わない',
      inpaint: '部分描き直し（手動レシピへ）',
      tiles: {
        styleFrom: 'アシスタントが画像を見て新しいプロンプトを書きます',
        swap: '元画像をベースに、キャラクターを差し替えます',
        light: '元画像をベースに、光と雰囲気だけを変えます',
        camera: '同じ場面を別のアングルで描きます',
        pose: 'ポーズだけを借りて、ほかは描き直します',
        reproduce: 'アシスタントを通さず、元のレシピでそのまま生成します',
        remixStyle: '元画像の画風で、新しい場面を描きます',
      },
      how: '生成のされ方',
      closeness: '元画像との近さ',
      noImage: '画像なし',
      noAssistant: 'アシスタントなし',
      why: {
        styleOnly: '画風だけを借りるので、構図は変わります',
        textOnly: (model) => `${model} はこの画像を使えないため、文章で説明します`,
        reproduceExact: '同じ構造のワークフローが保存されています',
        reproduceApprox: '元のワークフローは保存されていません',
      },
      viewLoras: 'LoRA を見る',
      footNew: '適用すると入力欄に戻ります。「会話を始める」を押すまで送信されません。',
      footEdit: '適用すると設定が更新されます。アレンジの方向は入力欄に入り、「送信」で送られます。',
      footReproduce: 'アシスタントを通さず、1 枚をそのままキューに追加します。',
      reseed: '別のシード',
      apply: '適用',
    },
    example: (line) => `例：${line}`,
  },
})
