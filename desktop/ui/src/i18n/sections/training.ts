/**
 * 訓練素材新增功能的文字（四種語言）：角色切換、移動素材、拖放匯入。
 * 來源、狀態、匯入欄位這些既有的字仍從全站語言檔取。
 */
import { defineSection } from '../section'

export interface TrainingText {
  picker: {
    all: (n: number) => string
    search: string
    recent: string
    none: string
    images: (n: number) => string
    current: string
  }
  selectAll: { on: string; off: string }
  move: {
    open: string
    title: (n: number) => string
    character: string
    source: string
    keepSource: string
    note: string
    generated: (n: number) => string
    triggerNote: string
    confirm: string
    cancel: string
    done: (n: number, name: string) => string
    nothing: string
    /** 我的產出：把整批生成產出移到其他角色 */
    outputsOpen: string
    outputsNote: (n: number) => string
  }
  /** 批次補齊 caption：已有 WD14 建議的直接填入，其餘送出 WD14 標註，完成後自動填入 */
  caption: {
    fillAll: (n: number) => string
    fillHint: string
    adopt: (n: number) => string
    adoptHint: string
    adopted: (n: number) => string
    queued: (n: number) => string
    nothing: string
  }
  importer: {
    title: string
    hint: string
    character: string
    files: (n: number) => string
    add: string
    remove: string
    empty: string
    confirm: (n: number) => string
    cancel: string
    working: (done: number, total: number) => string
    dropHere: (name: string) => string
    dropHint: string
    skipped: (n: number) => string
    target: string
  }
  /** 交給 Gemini 修圖（GeminiHandoff）；提示詞範本本身固定用中文送給 Gemini，不在這裡 */
  gemini: {
    title: string
    intro: string
    templates: { fix: string; marked: string; sheet: string; breakdown: string }
    templatesLabel: string
    steps: { images: string; prompt: string; result: string }
    imageMain: string
    imageMarked: string
    imageRef: (n: number, name: string) => string
    copy: string
    noRefs: string
    note: string
    notePlaceholder: string
    prompt: string
    copyPrompt: string
    dropLabel: string
    resultAlt: string
    drop: string
    chooseFile: string
    done: string
    close: string
    saving: string
    save: string
    copiedImage: (label: string) => string
    downloadedImage: (label: string) => string
    copyFailed: (reason: string) => string
    copiedPrompt: string
    promptSelected: string
    badType: string
    pngFailed: string
    saved: string
  }
}

export const text = defineSection<TrainingText>({
  'zh-TW': {
    gemini: {
      title: '交給 Gemini',
      intro: '依序複製圖片和提示詞，貼到 Gemini 視窗；Gemini 一次貼一張圖，貼完圖再貼提示詞。修好的圖複製後貼回下方。',
      templates: { fix: '依原作修正', marked: '依標記修改', sheet: '三視圖設定稿', breakdown: '元素拆解設定集' },
      templatesLabel: '提示詞範本',
      steps: { images: '1. 圖片', prompt: '2. 提示詞', result: '3. 貼回結果' },
      imageMain: '圖 1：這張圖',
      imageMarked: '圖 1：標記副本',
      imageRef: (n, name) => `圖 ${n}：原作 ${name}`,
      copy: '複製',
      noRefs: '這個角色還沒有原作圖。可在角色檔案的「試產對照」設定原作圖，之後會自動列在這裡。',
      note: '補充說明',
      notePlaceholder: '例如：把右手的劍換成法杖',
      prompt: '提示詞',
      copyPrompt: '複製提示詞',
      dropLabel: '貼上或拖入 Gemini 修好的圖',
      resultAlt: 'Gemini 修好的圖',
      drop: '在這個視窗按 Ctrl+V 貼上，或把圖拖進來',
      chooseFile: '或選擇檔案',
      done: '完成',
      close: '關閉',
      saving: '儲存中…',
      save: '存成修正素材',
      copiedImage: (label) => `已複製「${label}」，到 Gemini 按 Ctrl+V 貼上`,
      downloadedImage: (label) => `無法寫入剪貼簿，已改為下載「${label}」，可把檔案拖進 Gemini`,
      copyFailed: (reason) => `無法複製或下載圖片：${reason}`,
      copiedPrompt: '已複製提示詞，到 Gemini 按 Ctrl+V 貼上',
      promptSelected: '無法寫入剪貼簿，已選取提示詞，請按 Ctrl+C 複製',
      badType: '只接受 PNG、JPEG、WebP、BMP 圖片',
      pngFailed: '無法轉成 PNG',
      saved: '已存成「修正」訓練素材，正在自動填 caption；可在訓練素材查看，或拿來放大、當局部重繪的來源圖',
    },
    picker: {
      all: (n) => `全部角色 ${n}`,
      search: '搜尋角色、作品或 Trigger',
      recent: '最近使用',
      none: '沒有符合條件的角色',
      images: (n) => `${n} 張`,
      current: '目前',
    },
    selectAll: { on: '全選', off: '取消全選' },
    move: {
      open: '移動',
      title: (n) => `移動 ${n} 張素材`,
      character: '移到角色',
      source: '來源分類',
      keepSource: '維持原分類',
      note: '圖片檔會一併搬到該角色的資料夾，審核狀態、評分與 Caption 都保留；資料集勾選會清除，需要時再重新加入。',
      generated: (n) => `其中 ${n} 張是產出，請先從我的產出加入訓練素材後再移動，這次會略過。`,
      triggerNote: 'Caption 裡原角色的 Trigger Word 會換成新角色的。',
      confirm: '移動',
      cancel: '取消',
      done: (n, name) => `已把 ${n} 張移到 ${name}`,
      nothing: '沒有可以移動的圖片',
      outputsOpen: '移到其他角色',
      outputsNote: (n) => `同一批生成的 ${n} 張會一起移動。生成參數、配方、挑片狀態與收藏都保留；已加入訓練素材的副本留在原角色。`,
    },
    caption: {
      fillAll: (n) => `補齊 caption（${n} 張）`,
      fillHint: '缺 caption 的圖：已有 WD14 建議的直接填入，其餘送出 WD14 標註，完成後自動填入。已有 caption 的不會被覆蓋。',
      adopt: (n) => `填入建議 ${n}`,
      adoptHint: '把 WD14 建議填進勾選圖中空白的 caption',
      adopted: (n) => `已填入 ${n} 張的 caption`,
      queued: (n) => `已送出 ${n} 張 WD14 標註，完成後自動填入空白的 caption`,
      nothing: '沒有需要補齊的圖',
    },
    importer: {
      title: '匯入訓練素材',
      hint: '確認要歸到哪個角色與來源，再匯入。可以繼續拖入、貼上或選擇更多圖片。',
      character: '歸檔到角色',
      files: (n) => `待匯入 ${n} 張`,
      add: '加入圖片',
      remove: '移除',
      empty: '把圖片拖到這裡、按 Ctrl+V 貼上，或按「加入圖片」',
      confirm: (n) => `匯入 ${n} 張`,
      cancel: '取消',
      working: (done, total) => `匯入中 ${done} / ${total}`,
      dropHere: (name) => `放開以匯入到「${name}」`,
      dropHint: '放開後可以再選擇角色與來源',
      skipped: (n) => `略過 ${n} 個不支援的檔案`,
      target: '存放位置',
    },
  },
  'zh-CN': {
    gemini: {
      title: '交给 Gemini',
      intro: '依次复制图片和提示词，粘贴到 Gemini 窗口；Gemini 一次粘贴一张图，粘贴完图再粘贴提示词。修好的图复制后粘贴回下方。',
      templates: { fix: '按原作修正', marked: '按标记修改', sheet: '三视图设定稿', breakdown: '元素拆解设定集' },
      templatesLabel: '提示词模板',
      steps: { images: '1. 图片', prompt: '2. 提示词', result: '3. 粘贴回结果' },
      imageMain: '图 1：这张图',
      imageMarked: '图 1：标记副本',
      imageRef: (n, name) => `图 ${n}：原作 ${name}`,
      copy: '复制',
      noRefs: '这个角色还没有原作图。可在角色档案的「试产对照」设置原作图，之后会自动列在这里。',
      note: '补充说明',
      notePlaceholder: '例如：把右手的剑换成法杖',
      prompt: '提示词',
      copyPrompt: '复制提示词',
      dropLabel: '粘贴或拖入 Gemini 修好的图',
      resultAlt: 'Gemini 修好的图',
      drop: '在这个窗口按 Ctrl+V 粘贴，或把图拖进来',
      chooseFile: '或选择文件',
      done: '完成',
      close: '关闭',
      saving: '保存中…',
      save: '存为修正素材',
      copiedImage: (label) => `已复制「${label}」，到 Gemini 按 Ctrl+V 粘贴`,
      downloadedImage: (label) => `无法写入剪贴板，已改为下载「${label}」，可把文件拖进 Gemini`,
      copyFailed: (reason) => `无法复制或下载图片：${reason}`,
      copiedPrompt: '已复制提示词，到 Gemini 按 Ctrl+V 粘贴',
      promptSelected: '无法写入剪贴板，已选中提示词，请按 Ctrl+C 复制',
      badType: '只接受 PNG、JPEG、WebP、BMP 图片',
      pngFailed: '无法转成 PNG',
      saved: '已存为「修正」训练素材，正在自动填写 caption；可在训练素材查看，或拿来放大、作为局部重绘的来源图',
    },
    picker: {
      all: (n) => `全部角色 ${n}`,
      search: '搜索角色、作品或 Trigger',
      recent: '最近使用',
      none: '没有符合条件的角色',
      images: (n) => `${n} 张`,
      current: '当前',
    },
    selectAll: { on: '全选', off: '取消全选' },
    move: {
      open: '移动',
      title: (n) => `移动 ${n} 张素材`,
      character: '移到角色',
      source: '来源分类',
      keepSource: '保持原分类',
      note: '图片文件会一并移到该角色的文件夹，审核状态、评分与 Caption 都保留；数据集勾选会清除，需要时再重新加入。',
      generated: (n) => `其中 ${n} 张是产出，请先从我的产出加入训练素材后再移动，这次会跳过。`,
      triggerNote: 'Caption 里原角色的 Trigger Word 会换成新角色的。',
      confirm: '移动',
      cancel: '取消',
      done: (n, name) => `已把 ${n} 张移到 ${name}`,
      nothing: '没有可以移动的图片',
      outputsOpen: '移到其他角色',
      outputsNote: (n) => `同一批生成的 ${n} 张会一起移动。生成参数、配方、挑片状态与收藏都保留；已加入训练素材的副本留在原角色。`,
    },
    caption: {
      fillAll: (n) => `补齐 caption（${n} 张）`,
      fillHint: '缺 caption 的图：已有 WD14 建议的直接填入，其余送出 WD14 标注，完成后自动填入。已有 caption 的不会被覆盖。',
      adopt: (n) => `填入建议 ${n}`,
      adoptHint: '把 WD14 建议填进勾选图中空白的 caption',
      adopted: (n) => `已填入 ${n} 张的 caption`,
      queued: (n) => `已送出 ${n} 张 WD14 标注，完成后自动填入空白的 caption`,
      nothing: '没有需要补齐的图',
    },
    importer: {
      title: '导入训练素材',
      hint: '确认要归到哪个角色与来源，再导入。可以继续拖入、粘贴或选择更多图片。',
      character: '归档到角色',
      files: (n) => `待导入 ${n} 张`,
      add: '加入图片',
      remove: '移除',
      empty: '把图片拖到这里、按 Ctrl+V 粘贴，或点“加入图片”',
      confirm: (n) => `导入 ${n} 张`,
      cancel: '取消',
      working: (done, total) => `导入中 ${done} / ${total}`,
      dropHere: (name) => `松开以导入到“${name}”`,
      dropHint: '松开后可以再选择角色与来源',
      skipped: (n) => `跳过 ${n} 个不支持的文件`,
      target: '存放位置',
    },
  },
  en: {
    gemini: {
      title: 'Send to Gemini',
      intro: 'Copy the images and the prompt into the Gemini window in order. Gemini takes one pasted image at a time, so paste the images first, then the prompt. Copy the fixed image and paste it back below.',
      templates: { fix: 'Match the original', marked: 'Follow the marks', sheet: 'Turnaround sheet', breakdown: 'Design breakdown' },
      templatesLabel: 'Prompt templates',
      steps: { images: '1. Images', prompt: '2. Prompt', result: '3. Paste the result back' },
      imageMain: 'Image 1: this image',
      imageMarked: 'Image 1: marked copy',
      imageRef: (n, name) => `Image ${n}: original ${name}`,
      copy: 'Copy',
      noRefs: 'This character has no original art yet. Set it in the character file’s Test render tab and it will be listed here.',
      note: 'Extra notes',
      notePlaceholder: 'e.g. swap the sword in the right hand for a staff',
      prompt: 'Prompt',
      copyPrompt: 'Copy prompt',
      dropLabel: 'Paste or drop the image fixed by Gemini',
      resultAlt: 'Image fixed by Gemini',
      drop: 'Press Ctrl+V in this window, or drag the image here',
      chooseFile: 'Or choose a file',
      done: 'Done',
      close: 'Close',
      saving: 'Saving…',
      save: 'Save as corrected asset',
      copiedImage: (label) => `Copied “${label}”. Press Ctrl+V in Gemini to paste it.`,
      downloadedImage: (label) => `Clipboard unavailable, so “${label}” was downloaded. Drag the file into Gemini.`,
      copyFailed: (reason) => `Could not copy or download the image: ${reason}`,
      copiedPrompt: 'Prompt copied. Press Ctrl+V in Gemini to paste it.',
      promptSelected: 'Clipboard unavailable. The prompt is selected; press Ctrl+C to copy it.',
      badType: 'Only PNG, JPEG, WebP and BMP images are accepted',
      pngFailed: 'Could not convert to PNG',
      saved: 'Saved as a Corrected training asset and filling in the caption. Find it in Training assets, or use it as a source for upscaling or inpainting.',
    },
    picker: {
      all: (n) => `All characters ${n}`,
      search: 'Search character, title or trigger',
      recent: 'Recent',
      none: 'No characters match',
      images: (n) => `${n} images`,
      current: 'Current',
    },
    selectAll: { on: 'Select all', off: 'Deselect all' },
    move: {
      open: 'Move',
      title: (n) => `Move ${n} images`,
      character: 'Move to character',
      source: 'Source',
      keepSource: 'Keep current source',
      note: 'The files move to that character’s folder. Review status, ratings and captions are kept; dataset picks are cleared.',
      generated: (n) => `${n} of them are generated outputs. Add them to training assets from My outputs first; they are skipped this time.`,
      triggerNote: 'The old character’s trigger word in captions is replaced with the new one.',
      confirm: 'Move',
      cancel: 'Cancel',
      done: (n, name) => `Moved ${n} images to ${name}`,
      nothing: 'Nothing to move',
      outputsOpen: 'Move to another character',
      outputsNote: (n) => `All ${n} image(s) from this generation move together. Settings, recipe, cull state and favorites are kept; copies already added to training assets stay with the original character.`,
    },
    caption: {
      fillAll: (n) => `Fill captions (${n})`,
      fillHint: 'For images without a caption: use existing WD14 suggestions now, and run WD14 for the rest, filling their captions when it finishes. Existing captions are kept.',
      adopt: (n) => `Use suggestions ${n}`,
      adoptHint: 'Copy WD14 suggestions into the empty captions of the selected images',
      adopted: (n) => `Filled ${n} caption(s)`,
      queued: (n) => `Queued WD14 for ${n} image(s); empty captions are filled when it finishes`,
      nothing: 'No images need captions',
    },
    importer: {
      title: 'Import training images',
      hint: 'Choose the character and source, then import. You can keep dropping, pasting or picking more images.',
      character: 'File under character',
      files: (n) => `${n} to import`,
      add: 'Add images',
      remove: 'Remove',
      empty: 'Drop images here, paste with Ctrl+V, or use “Add images”',
      confirm: (n) => `Import ${n}`,
      cancel: 'Cancel',
      working: (done, total) => `Importing ${done} / ${total}`,
      dropHere: (name) => `Drop to import into “${name}”`,
      dropHint: 'You can change the character and source next',
      skipped: (n) => `Skipped ${n} unsupported files`,
      target: 'Saved to',
    },
  },
  ja: {
    gemini: {
      title: 'Gemini に渡す',
      intro: '画像とプロンプトを順にコピーして Gemini のウィンドウに貼り付けます。Gemini には画像を 1 枚ずつ貼り、画像の後にプロンプトを貼ります。修正された画像はコピーして下に貼り戻してください。',
      templates: { fix: '原作に合わせて修正', marked: 'マークに沿って修正', sheet: '三面図の設定画', breakdown: '要素分解の設定資料' },
      templatesLabel: 'プロンプトのテンプレート',
      steps: { images: '1. 画像', prompt: '2. プロンプト', result: '3. 結果を貼り戻す' },
      imageMain: '画像 1：この画像',
      imageMarked: '画像 1：マーク付きのコピー',
      imageRef: (n, name) => `画像 ${n}：原作 ${name}`,
      copy: 'コピー',
      noRefs: 'このキャラクターには原作画像がまだありません。キャラクター詳細の「試作比較」で設定すると、ここに表示されます。',
      note: '補足説明',
      notePlaceholder: '例：右手の剣を杖に変える',
      prompt: 'プロンプト',
      copyPrompt: 'プロンプトをコピー',
      dropLabel: 'Gemini で修正した画像を貼り付けるかドロップ',
      resultAlt: 'Gemini で修正した画像',
      drop: 'このウィンドウで Ctrl+V を押すか、画像をドラッグしてください',
      chooseFile: 'またはファイルを選択',
      done: '完了',
      close: '閉じる',
      saving: '保存中…',
      save: '修正素材として保存',
      copiedImage: (label) => `「${label}」をコピーしました。Gemini で Ctrl+V を押して貼り付けてください`,
      downloadedImage: (label) => `クリップボードに書き込めないため「${label}」をダウンロードしました。ファイルを Gemini にドラッグしてください`,
      copyFailed: (reason) => `画像をコピーまたはダウンロードできません：${reason}`,
      copiedPrompt: 'プロンプトをコピーしました。Gemini で Ctrl+V を押して貼り付けてください',
      promptSelected: 'クリップボードに書き込めないため、プロンプトを選択しました。Ctrl+C でコピーしてください',
      badType: 'PNG・JPEG・WebP・BMP 画像のみ使えます',
      pngFailed: 'PNG に変換できません',
      saved: '「修正」の学習素材として保存し、caption を自動入力しています。学習素材で確認するか、拡大やインペイントの元画像に使えます',
    },
    picker: {
      all: (n) => `全キャラクター ${n}`,
      search: 'キャラクター・作品・トリガーで検索',
      recent: '最近使用',
      none: '条件に合うキャラクターがいません',
      images: (n) => `${n} 枚`,
      current: '現在',
    },
    selectAll: { on: 'すべて選択', off: '選択を解除' },
    move: {
      open: '移動',
      title: (n) => `${n} 枚の素材を移動`,
      character: '移動先キャラクター',
      source: 'ソース分類',
      keepSource: '分類はそのまま',
      note: '画像ファイルも移動先キャラクターのフォルダーへ移ります。審査状態・評価・キャプションは保持し、データセットの選択は解除されます。',
      generated: (n) => `うち ${n} 枚は生成物です。先に「自分の生成物」から学習素材に追加してください。今回はスキップします。`,
      triggerNote: 'キャプション内の元キャラクターのトリガーワードは新しいものに置き換えます。',
      confirm: '移動',
      cancel: 'キャンセル',
      done: (n, name) => `${n} 枚を ${name} に移動しました`,
      nothing: '移動できる画像がありません',
      outputsOpen: '別のキャラクターに移動',
      outputsNote: (n) => `同じ生成の ${n} 枚がまとめて移動します。生成パラメータ・レシピ・選別状態・お気に入りは保持され、学習素材に追加済みのコピーは元のキャラクターに残ります。`,
    },
    caption: {
      fillAll: (n) => `キャプションを補完（${n} 枚）`,
      fillHint: 'キャプションのない画像：WD14 の提案があるものはそのまま入力し、残りは WD14 タグ付けを送信して完了後に自動入力します。既存のキャプションは上書きしません。',
      adopt: (n) => `提案を入力 ${n}`,
      adoptHint: '選択した画像の空のキャプションに WD14 の提案を入力',
      adopted: (n) => `${n} 枚のキャプションを入力しました`,
      queued: (n) => `${n} 枚の WD14 タグ付けを送信しました。完了後に空のキャプションへ自動入力します`,
      nothing: '補完が必要な画像はありません',
    },
    importer: {
      title: '学習素材を取り込む',
      hint: 'キャラクターとソースを確認してから取り込みます。ドロップ・貼り付け・選択で追加もできます。',
      character: '保存先キャラクター',
      files: (n) => `取り込み待ち ${n} 枚`,
      add: '画像を追加',
      remove: '削除',
      empty: 'ここに画像をドロップ、Ctrl+V で貼り付け、または「画像を追加」',
      confirm: (n) => `${n} 枚を取り込む`,
      cancel: 'キャンセル',
      working: (done, total) => `取り込み中 ${done} / ${total}`,
      dropHere: (name) => `ドロップして「${name}」に取り込む`,
      dropHint: 'このあとキャラクターとソースを選べます',
      skipped: (n) => `未対応のファイル ${n} 件をスキップしました`,
      target: '保存先',
    },
  },
})
