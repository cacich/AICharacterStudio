/**
 * 角色檔案「試產對照」分頁的文字（四種語言）。欄位名稱沿用 characters.ts 的 file.fields／file.appearance。
 */
import { defineSection } from '../section'

export interface CharTestText {
  tab: string
  needSave: string
  steps: { render: string; compare: string; apply: string }
  round: (n: number) => string
  roundState: { rendering: (done: number) => string; failed: string; ready: string; comparing: string; error: string; score: (n: number) => string }
  status: {
    empty: string
    rendering: (done: number, total: number) => string
    failed: (n: number) => string
    ready: string
    comparing: string
    compared: string
    error: (message: string) => string
    leave: string
  }
  references: {
    title: string
    count: (n: number, max: number) => string
    pick: string
    upload: string
    saveAs: string
    sources: { Official: string; Others: string }
    hint: string
    dropHere: (source: string) => string
    full: (max: number) => string
    remove: (name: string) => string
    pickTitle: string
    pickEmpty: string
    inUse: string
    close: string
    reused: string
    saved: (source: string) => string
    uploading: string
  }
  renders: {
    title: string
    seed: (seed: number) => string
    views: { portrait: string; front: string; angle: string }
    states: { queued: string; running: string; done: string; failed: string; gone: string }
  }
  details: { prompt: string; changes: string; zoom: string }
  concerns: {
    title: string
    hint: string
    placeholder: string
    add: string
    remove: (text: string) => string
    verdicts: { confirmed: string; partly: string; rejected: string; unknown: string }
  }
  compare: { run: string; rerun: string; running: string; needRefs: string; needRenders: string; noAssistant: string; busy: string }
  result: {
    title: string
    empty: string
    running: string
    score: (n: number) => string
    selectAll: string
    selectNone: string
    applied: string
    same: string
    full: string
    fromConcern: (list: string) => string
    added: string
    removed: string
    kept: (n: number) => string
    noEffect: string
  }
  actions: {
    start: string
    rerun: string
    rerunApply: (n: number) => string
    applyOnly: (n: number) => string
    queuing: string
    newSeed: string
    hint: (n: number) => string
    noPrompt: string
  }
  notify: {
    queued: (round: number) => string
    queuedApplied: (n: number, round: number) => string
    applied: (n: number) => string
  }
}

export const text = defineSection<CharTestText>({
  'zh-TW': {
    tab: '試產對照',
    needSave: '先儲存角色才能試產',
    steps: { render: '試產', compare: 'AI 比對', apply: '套用修改' },
    round: (n) => `第 ${n} 輪`,
    roundState: { rendering: (done) => `試產中 ${done}/3`, failed: '有失敗', ready: '待比對', comparing: '比對中', error: '比對失敗', score: (n) => `相似度 ${n}` },
    status: {
      empty: '還沒有試產。按右下角「開始試產」，用表單目前的提示詞（含未儲存的修改）以白底生成三個固定視角。',
      rendering: (done, total) => `試產中 ${done}/${total}`,
      failed: (n) => `${n} 張生成失敗，可以再試產一次`,
      ready: '試產完成。寫下你覺得不對的地方，再請 AI 比對',
      comparing: 'AI 比對中',
      compared: '勾選要採用的修改，按「再試產一次」會先套用到表單再生成',
      error: (message) => `比對失敗：${message}`,
      leave: '可以離開這個分頁，結果會保留',
    },
    references: {
      title: '原作',
      count: (n, max) => `${n}/${max}`,
      pick: '從訓練素材挑選',
      upload: '上傳新圖',
      saveAs: '新圖存為',
      sources: { Official: '官方', Others: '他人作品' },
      hint: '可拖曳或貼上圖片',
      dropHere: (source) => `放開以加入原作圖，並存為「${source}」訓練素材`,
      full: (max) => `原作圖最多 ${max} 張，其餘沒有加入`,
      remove: (name) => `不再比對「${name}」（素材仍保留）`,
      pickTitle: '從訓練素材挑選原作圖',
      pickEmpty: '這個角色還沒有訓練素材，可以直接上傳或拖曳新圖。',
      inUse: '已在比對中',
      close: '完成',
      reused: '這張圖已在訓練素材裡，直接沿用',
      saved: (source) => `已加入原作圖，並存為「${source}」訓練素材`,
      uploading: '上傳中…',
    },
    renders: {
      title: '試產結果',
      seed: (seed) => `seed ${seed}`,
      views: { portrait: '正面半身', front: '正面全身', angle: '斜側全身' },
      states: { queued: '排隊中', running: '生成中', done: '完成', failed: '失敗', gone: '已刪除' },
    },
    details: { prompt: '這一輪的提示詞', changes: '這一輪套用的修改', zoom: '放大比對' },
    concerns: {
      title: '你覺得哪裡不對？',
      hint: '例如「瀏海不該遮住眼睛」「髮夾位置太高」。AI 會先檢查是否屬實，再提出對應的提示詞修改；也可以不填，直接比對。',
      placeholder: '輸入一點後按 Enter',
      add: '加入',
      remove: (text) => `移除「${text}」`,
      verdicts: { confirmed: '屬實', partly: '部分屬實', rejected: '不成立', unknown: '未判斷' },
    },
    compare: {
      run: '請 AI 比對',
      rerun: '重新比對',
      running: '比對中…',
      needRefs: '先加入原作圖',
      needRenders: '等試產完成才能比對',
      noAssistant: '尚未連線任何助手',
      busy: 'AI 正在比對這一輪，可以先離開，完成後結果會出現在這裡。',
    },
    result: {
      title: '建議修改',
      empty: '比對後會在這裡列出每個欄位要改什麼，預設全部勾選。',
      running: 'AI 正在比對原作與試產圖…',
      score: (n) => `相似度 ${n}`,
      selectAll: '全選',
      selectNone: '全不選',
      applied: '已套用',
      same: '和表單目前內容相同',
      full: '完整文字',
      fromConcern: (list) => `對應你提的第 ${list} 點`,
      added: '新增',
      removed: '移除',
      kept: (n) => `其餘 ${n} 項不變`,
      noEffect: '只是描述，不影響試產',
    },
    actions: {
      start: '開始試產',
      rerun: '再試產一次',
      rerunApply: (n) => `套用 ${n} 項並再試產`,
      applyOnly: (n) => `只套用 ${n} 項到表單`,
      queuing: '排入中…',
      newSeed: '換一組 seed',
      hint: (n) => n ? `已勾選 ${n} 項：會先寫進表單（仍需儲存角色），再用新的提示詞試產` : '沒有勾選修改：用表單目前的提示詞再試產',
      noPrompt: '先填 Trigger 或核心 Prompt',
    },
    notify: {
      queued: (round) => `已排入第 ${round} 輪試產`,
      queuedApplied: (n, round) => `已套用 ${n} 項修改並排入第 ${round} 輪試產，記得儲存角色`,
      applied: (n) => `已套用 ${n} 項到表單，確認後按「儲存角色」`,
    },
  },
  'zh-CN': {
    tab: '试产对照',
    needSave: '先保存角色才能试产',
    steps: { render: '试产', compare: 'AI 比对', apply: '应用修改' },
    round: (n) => `第 ${n} 轮`,
    roundState: { rendering: (done) => `试产中 ${done}/3`, failed: '有失败', ready: '待比对', comparing: '比对中', error: '比对失败', score: (n) => `相似度 ${n}` },
    status: {
      empty: '还没有试产。按右下角「开始试产」，用表单当前的提示词（含未保存的修改）以白底生成三个固定视角。',
      rendering: (done, total) => `试产中 ${done}/${total}`,
      failed: (n) => `${n} 张生成失败，可以再试产一次`,
      ready: '试产完成。写下你觉得不对的地方，再请 AI 比对',
      comparing: 'AI 比对中',
      compared: '勾选要采用的修改，按「再试产一次」会先应用到表单再生成',
      error: (message) => `比对失败：${message}`,
      leave: '可以离开这个分页，结果会保留',
    },
    references: {
      title: '原作',
      count: (n, max) => `${n}/${max}`,
      pick: '从训练素材挑选',
      upload: '上传新图',
      saveAs: '新图存为',
      sources: { Official: '官方', Others: '他人作品' },
      hint: '可拖拽或粘贴图片',
      dropHere: (source) => `松开以加入原作图，并存为「${source}」训练素材`,
      full: (max) => `原作图最多 ${max} 张，其余没有加入`,
      remove: (name) => `不再比对「${name}」（素材仍保留）`,
      pickTitle: '从训练素材挑选原作图',
      pickEmpty: '这个角色还没有训练素材，可以直接上传或拖拽新图。',
      inUse: '已在比对中',
      close: '完成',
      reused: '这张图已在训练素材里，直接沿用',
      saved: (source) => `已加入原作图，并存为「${source}」训练素材`,
      uploading: '上传中…',
    },
    renders: {
      title: '试产结果',
      seed: (seed) => `seed ${seed}`,
      views: { portrait: '正面半身', front: '正面全身', angle: '斜侧全身' },
      states: { queued: '排队中', running: '生成中', done: '完成', failed: '失败', gone: '已删除' },
    },
    details: { prompt: '这一轮的提示词', changes: '这一轮应用的修改', zoom: '放大比对' },
    concerns: {
      title: '你觉得哪里不对？',
      hint: '例如「刘海不该遮住眼睛」「发夹位置太高」。AI 会先检查是否属实，再提出对应的提示词修改；也可以不填，直接比对。',
      placeholder: '输入一点后按 Enter',
      add: '加入',
      remove: (text) => `移除「${text}」`,
      verdicts: { confirmed: '属实', partly: '部分属实', rejected: '不成立', unknown: '未判断' },
    },
    compare: {
      run: '请 AI 比对',
      rerun: '重新比对',
      running: '比对中…',
      needRefs: '先加入原作图',
      needRenders: '等试产完成才能比对',
      noAssistant: '尚未连接任何助手',
      busy: 'AI 正在比对这一轮，可以先离开，完成后结果会出现在这里。',
    },
    result: {
      title: '建议修改',
      empty: '比对后会在这里列出每个字段要改什么，默认全部勾选。',
      running: 'AI 正在比对原作与试产图…',
      score: (n) => `相似度 ${n}`,
      selectAll: '全选',
      selectNone: '全不选',
      applied: '已应用',
      same: '和表单当前内容相同',
      full: '完整文字',
      fromConcern: (list) => `对应你提的第 ${list} 点`,
      added: '新增',
      removed: '移除',
      kept: (n) => `其余 ${n} 项不变`,
      noEffect: '只是描述，不影响试产',
    },
    actions: {
      start: '开始试产',
      rerun: '再试产一次',
      rerunApply: (n) => `应用 ${n} 项并再试产`,
      applyOnly: (n) => `只应用 ${n} 项到表单`,
      queuing: '排入中…',
      newSeed: '换一组 seed',
      hint: (n) => n ? `已勾选 ${n} 项：会先写进表单（仍需保存角色），再用新的提示词试产` : '没有勾选修改：用表单当前的提示词再试产',
      noPrompt: '先填 Trigger 或核心 Prompt',
    },
    notify: {
      queued: (round) => `已排入第 ${round} 轮试产`,
      queuedApplied: (n, round) => `已应用 ${n} 项修改并排入第 ${round} 轮试产，记得保存角色`,
      applied: (n) => `已应用 ${n} 项到表单，确认后按「保存角色」`,
    },
  },
  en: {
    tab: 'Test render',
    needSave: 'Save the character before test rendering',
    steps: { render: 'Render', compare: 'AI compare', apply: 'Apply fixes' },
    round: (n) => `Round ${n}`,
    roundState: { rendering: (done) => `Rendering ${done}/3`, failed: 'Failed', ready: 'Not compared', comparing: 'Comparing', error: 'Compare failed', score: (n) => `Match ${n}` },
    status: {
      empty: 'No test renders yet. Press “Start test render” to render three fixed views on white with the current form prompts (including unsaved edits).',
      rendering: (done, total) => `Rendering ${done}/${total}`,
      failed: (n) => `${n} render(s) failed; you can render again`,
      ready: 'Renders are ready. Note what looks wrong, then ask the AI to compare',
      comparing: 'AI is comparing',
      compared: 'Tick the fixes to use; “Render again” applies them to the form first',
      error: (message) => `Compare failed: ${message}`,
      leave: 'You can leave this tab; results are kept',
    },
    references: {
      title: 'Original',
      count: (n, max) => `${n}/${max}`,
      pick: 'Pick from training assets',
      upload: 'Upload new image',
      saveAs: 'Save new images as',
      sources: { Official: 'Official', Others: 'Others’ work' },
      hint: 'You can also drag or paste images',
      dropHere: (source) => `Drop to add as originals and save as “${source}” training assets`,
      full: (max) => `Up to ${max} original images; the rest were not added`,
      remove: (name) => `Stop comparing “${name}” (the asset is kept)`,
      pickTitle: 'Pick originals from training assets',
      pickEmpty: 'This character has no training assets yet. Upload or drag new images instead.',
      inUse: 'In use',
      close: 'Done',
      reused: 'This image is already a training asset; reusing it',
      saved: (source) => `Added as an original and saved as a “${source}” training asset`,
      uploading: 'Uploading…',
    },
    renders: {
      title: 'Test renders',
      seed: (seed) => `seed ${seed}`,
      views: { portrait: 'Front half-body', front: 'Front full-body', angle: 'Angled full-body' },
      states: { queued: 'Queued', running: 'Rendering', done: 'Done', failed: 'Failed', gone: 'Deleted' },
    },
    details: { prompt: 'Prompt for this round', changes: 'Fixes applied this round', zoom: 'Zoom to compare' },
    concerns: {
      title: 'What looks wrong?',
      hint: 'For example “bangs should not cover the eyes” or “hair clips sit too high”. The AI checks each point first, then suggests prompt fixes. You can also compare without notes.',
      placeholder: 'Type a point and press Enter',
      add: 'Add',
      remove: (text) => `Remove “${text}”`,
      verdicts: { confirmed: 'Confirmed', partly: 'Partly', rejected: 'Not an issue', unknown: 'Not judged' },
    },
    compare: {
      run: 'Ask AI to compare',
      rerun: 'Compare again',
      running: 'Comparing…',
      needRefs: 'Add an original image first',
      needRenders: 'Wait for the renders to finish',
      noAssistant: 'No assistant is connected',
      busy: 'The AI is comparing this round. You can leave; the result will appear here.',
    },
    result: {
      title: 'Suggested fixes',
      empty: 'After comparing, the changes for each field are listed here, all ticked by default.',
      running: 'The AI is comparing originals with the renders…',
      score: (n) => `Match ${n}`,
      selectAll: 'Select all',
      selectNone: 'Select none',
      applied: 'Applied',
      same: 'Same as the form',
      full: 'Full text',
      fromConcern: (list) => `Fixes your point ${list}`,
      added: 'Add',
      removed: 'Remove',
      kept: (n) => `${n} unchanged`,
      noEffect: 'Description only; does not affect renders',
    },
    actions: {
      start: 'Start test render',
      rerun: 'Render again',
      rerunApply: (n) => `Apply ${n} and render again`,
      applyOnly: (n) => `Apply ${n} to form only`,
      queuing: 'Queuing…',
      newSeed: 'New seed',
      hint: (n) => n ? `${n} ticked: written to the form first (save the character afterwards), then rendered with the new prompt` : 'Nothing ticked: render again with the current form prompts',
      noPrompt: 'Fill in the trigger or core prompt first',
    },
    notify: {
      queued: (round) => `Queued test round ${round}`,
      queuedApplied: (n, round) => `Applied ${n} fixes and queued round ${round}. Remember to save the character`,
      applied: (n) => `Applied ${n} fixes to the form. Save the character to keep them`,
    },
  },
  ja: {
    tab: '試作比較',
    needSave: '試作するには先にキャラクターを保存してください',
    steps: { render: '試作', compare: 'AI 比較', apply: '修正を適用' },
    round: (n) => `第 ${n} 回`,
    roundState: { rendering: (done) => `試作中 ${done}/3`, failed: '失敗あり', ready: '未比較', comparing: '比較中', error: '比較失敗', score: (n) => `類似度 ${n}` },
    status: {
      empty: 'まだ試作していません。右下の「試作を開始」で、フォームの現在のプロンプト（未保存の変更を含む）から白背景の 3 視点を生成します。',
      rendering: (done, total) => `試作中 ${done}/${total}`,
      failed: (n) => `${n} 枚の生成に失敗しました。もう一度試作できます`,
      ready: '試作が完了しました。気になる点を書いてから AI に比較を依頼してください',
      comparing: 'AI が比較中',
      compared: '採用する修正にチェックし、「もう一度試作」でフォームに適用してから生成します',
      error: (message) => `比較に失敗しました：${message}`,
      leave: 'このタブを離れても結果は残ります',
    },
    references: {
      title: '原作',
      count: (n, max) => `${n}/${max}`,
      pick: '学習素材から選ぶ',
      upload: '新しい画像をアップロード',
      saveAs: '新しい画像の保存先',
      sources: { Official: '公式', Others: '他者の作品' },
      hint: 'ドラッグや貼り付けでも追加できます',
      dropHere: (source) => `ドロップして原作画像に追加し、「${source}」の学習素材として保存`,
      full: (max) => `原作画像は最大 ${max} 枚です。残りは追加されませんでした`,
      remove: (name) => `「${name}」を比較から外す（素材は残ります）`,
      pickTitle: '学習素材から原作画像を選ぶ',
      pickEmpty: 'このキャラクターにはまだ学習素材がありません。新しい画像をアップロードかドラッグしてください。',
      inUse: '比較に使用中',
      close: '完了',
      reused: 'この画像はすでに学習素材にあるため、そのまま使います',
      saved: (source) => `原作画像に追加し、「${source}」の学習素材として保存しました`,
      uploading: 'アップロード中…',
    },
    renders: {
      title: '試作結果',
      seed: (seed) => `seed ${seed}`,
      views: { portrait: '正面バストアップ', front: '正面全身', angle: '斜め全身' },
      states: { queued: '待機中', running: '生成中', done: '完了', failed: '失敗', gone: '削除済み' },
    },
    details: { prompt: 'この回のプロンプト', changes: 'この回に適用した修正', zoom: '拡大して比較' },
    concerns: {
      title: 'どこが違うと思いますか？',
      hint: '例：「前髪が目を隠してはいけない」「ヘアクリップの位置が高すぎる」。AI がまず本当かを確認し、対応するプロンプトの修正を提案します。何も書かずに比較することもできます。',
      placeholder: '1 点入力して Enter',
      add: '追加',
      remove: (text) => `「${text}」を削除`,
      verdicts: { confirmed: '該当', partly: '一部該当', rejected: '該当せず', unknown: '未判定' },
    },
    compare: {
      run: 'AI に比較を依頼',
      rerun: 'もう一度比較',
      running: '比較中…',
      needRefs: '先に原作画像を追加してください',
      needRenders: '試作の完了後に比較できます',
      noAssistant: '接続中のアシスタントがありません',
      busy: 'AI がこの回を比較中です。離れても、完了すると結果がここに表示されます。',
    },
    result: {
      title: '修正の提案',
      empty: '比較後、各項目の修正内容がここに並びます（初期状態はすべてチェック）。',
      running: 'AI が原作と試作画像を比較しています…',
      score: (n) => `類似度 ${n}`,
      selectAll: 'すべて選択',
      selectNone: '選択を解除',
      applied: '適用済み',
      same: 'フォームの現在の内容と同じ',
      full: '全文',
      fromConcern: (list) => `指摘 ${list} に対応`,
      added: '追加',
      removed: '削除',
      kept: (n) => `ほか ${n} 項目は変更なし`,
      noEffect: '説明のみで試作には影響しません',
    },
    actions: {
      start: '試作を開始',
      rerun: 'もう一度試作',
      rerunApply: (n) => `${n} 件を適用して再試作`,
      applyOnly: (n) => `${n} 件をフォームに適用のみ`,
      queuing: '登録中…',
      newSeed: 'seed を変える',
      hint: (n) => n ? `${n} 件を選択中：先にフォームへ反映し（キャラクターの保存は別途必要）、新しいプロンプトで試作します` : '修正を選択していません：フォームの現在のプロンプトで再試作します',
      noPrompt: '先に Trigger かコアプロンプトを入力してください',
    },
    notify: {
      queued: (round) => `第 ${round} 回の試作を登録しました`,
      queuedApplied: (n, round) => `${n} 件の修正を適用し、第 ${round} 回の試作を登録しました。キャラクターの保存を忘れずに`,
      applied: (n) => `${n} 件をフォームに適用しました。確認後「キャラクターを保存」を押してください`,
    },
  },
})
