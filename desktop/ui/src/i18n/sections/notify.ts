/**
 * 背景任務完成通知（四種語言）：右下角通知、Windows 通知與設定面板的開關。
 */
import { defineSection } from '../section'

export interface NotifyText {
  settings: {
    title: string
    hint: string
    app: string
    appHint: string
    windows: string
    windowsHint: string
    backgroundOnly: string
    kinds: string
    kind: { generate: string; train: string; tag: string; ai: string }
  }
  toast: { close: string; open: string; region: string }
  jobs: {
    generateDone: string
    generateFailed: string
    trainDone: string
    trainFailed: string
    tagDone: string
    tagFailed: string
    count: (n: number) => string
    failedCount: (n: number) => string
    general: string
  }
  ai: {
    compareDone: string
    compareFailed: string
    compareBody: (name: string, round: number, score: number | null) => string
    profileDone: string
    profileFailed: string
    replyDone: string
    replyFailed: string
    untitled: string
  }
}

export const text = defineSection<NotifyText>({
  'zh-TW': {
    settings: {
      title: '完成通知',
      hint: '生成、訓練、標註與 AI 任務在背景完成時通知',
      app: '應用程式內通知',
      appHint: '右下角跳出，幾秒後淡出',
      windows: 'Windows 通知',
      windowsHint: '從系統通知區跳出，也會留在通知中心',
      backgroundOnly: '只在工作室不在前景時跳出 Windows 通知',
      kinds: '通知的任務',
      kind: { generate: '圖片生成', train: 'LoRA 訓練', tag: '自動標註', ai: 'AI 回覆與比對' },
    },
    toast: { close: '關閉通知', open: '查看', region: '任務通知' },
    jobs: {
      generateDone: '圖片生成完成',
      generateFailed: '圖片生成失敗',
      trainDone: 'LoRA 訓練完成',
      trainFailed: 'LoRA 訓練失敗',
      tagDone: '自動標註完成',
      tagFailed: '自動標註失敗',
      count: (n) => `${n} 項任務`,
      failedCount: (n) => `${n} 項任務失敗`,
      general: '未指定角色',
    },
    ai: {
      compareDone: 'AI 比對完成',
      compareFailed: 'AI 比對失敗',
      compareBody: (name, round, score) => `${name} · 第 ${round} 輪${score == null ? '' : ` · 相似度 ${score}`}`,
      profileDone: 'AI 填寫完成',
      profileFailed: 'AI 填寫失敗',
      replyDone: 'AI 已回覆',
      replyFailed: 'AI 回覆失敗',
      untitled: '未命名對話',
    },
  },
  'zh-CN': {
    settings: {
      title: '完成通知',
      hint: '生成、训练、标注与 AI 任务在后台完成时通知',
      app: '应用内通知',
      appHint: '右下角弹出，几秒后淡出',
      windows: 'Windows 通知',
      windowsHint: '从系统通知区弹出，也会留在通知中心',
      backgroundOnly: '只在工作室不在前台时弹出 Windows 通知',
      kinds: '通知的任务',
      kind: { generate: '图片生成', train: 'LoRA 训练', tag: '自动标注', ai: 'AI 回复与比对' },
    },
    toast: { close: '关闭通知', open: '查看', region: '任务通知' },
    jobs: {
      generateDone: '图片生成完成',
      generateFailed: '图片生成失败',
      trainDone: 'LoRA 训练完成',
      trainFailed: 'LoRA 训练失败',
      tagDone: '自动标注完成',
      tagFailed: '自动标注失败',
      count: (n) => `${n} 项任务`,
      failedCount: (n) => `${n} 项任务失败`,
      general: '未指定角色',
    },
    ai: {
      compareDone: 'AI 比对完成',
      compareFailed: 'AI 比对失败',
      compareBody: (name, round, score) => `${name} · 第 ${round} 轮${score == null ? '' : ` · 相似度 ${score}`}`,
      profileDone: 'AI 填写完成',
      profileFailed: 'AI 填写失败',
      replyDone: 'AI 已回复',
      replyFailed: 'AI 回复失败',
      untitled: '未命名对话',
    },
  },
  en: {
    settings: {
      title: 'Completion notices',
      hint: 'Notify when generation, training, tagging and AI tasks finish in the background',
      app: 'In-app notices',
      appHint: 'Pop up at the bottom right and fade after a few seconds',
      windows: 'Windows notifications',
      windowsHint: 'Pop up from the system tray and stay in the notification center',
      backgroundOnly: 'Only show Windows notifications when the studio is not in front',
      kinds: 'Notify for',
      kind: { generate: 'Generation', train: 'LoRA training', tag: 'Auto tagging', ai: 'AI replies & compares' },
    },
    toast: { close: 'Dismiss', open: 'View', region: 'Task notices' },
    jobs: {
      generateDone: 'Generation finished',
      generateFailed: 'Generation failed',
      trainDone: 'LoRA training finished',
      trainFailed: 'LoRA training failed',
      tagDone: 'Auto tagging finished',
      tagFailed: 'Auto tagging failed',
      count: (n) => `${n} task${n === 1 ? '' : 's'}`,
      failedCount: (n) => `${n} task${n === 1 ? '' : 's'} failed`,
      general: 'No character',
    },
    ai: {
      compareDone: 'AI compare finished',
      compareFailed: 'AI compare failed',
      compareBody: (name, round, score) => `${name} · round ${round}${score == null ? '' : ` · match ${score}`}`,
      profileDone: 'AI fill finished',
      profileFailed: 'AI fill failed',
      replyDone: 'AI replied',
      replyFailed: 'AI reply failed',
      untitled: 'Untitled chat',
    },
  },
  ja: {
    settings: {
      title: '完了通知',
      hint: '生成・学習・タグ付け・AI のタスクがバックグラウンドで完了したら通知',
      app: 'アプリ内通知',
      appHint: '右下に表示し、数秒後にフェードアウト',
      windows: 'Windows 通知',
      windowsHint: 'システムの通知として表示し、通知センターにも残ります',
      backgroundOnly: 'スタジオが前面にないときだけ Windows 通知を表示',
      kinds: '通知するタスク',
      kind: { generate: '画像生成', train: 'LoRA 学習', tag: '自動タグ付け', ai: 'AI の返信と比較' },
    },
    toast: { close: '通知を閉じる', open: '表示', region: 'タスク通知' },
    jobs: {
      generateDone: '画像生成が完了しました',
      generateFailed: '画像生成に失敗しました',
      trainDone: 'LoRA 学習が完了しました',
      trainFailed: 'LoRA 学習に失敗しました',
      tagDone: '自動タグ付けが完了しました',
      tagFailed: '自動タグ付けに失敗しました',
      count: (n) => `${n} 件のタスク`,
      failedCount: (n) => `${n} 件のタスクが失敗`,
      general: 'キャラクター未指定',
    },
    ai: {
      compareDone: 'AI 比較が完了しました',
      compareFailed: 'AI 比較に失敗しました',
      compareBody: (name, round, score) => `${name} · 第 ${round} 回${score == null ? '' : ` · 類似度 ${score}`}`,
      profileDone: 'AI 入力が完了しました',
      profileFailed: 'AI 入力に失敗しました',
      replyDone: 'AI が返信しました',
      replyFailed: 'AI の返信に失敗しました',
      untitled: '無題の会話',
    },
  },
})
