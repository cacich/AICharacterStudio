/**
 * 刪除 LoRA（四種語言）：檔案移到資源回收筒。
 */
import { defineSection } from '../section'

export interface LoraDeleteText {
  open: string
  /** 確認框標題 */
  title: string
  /** 確認框說明：檔案去哪裡、能不能還原、哪些資料會一起移除 */
  note: string
  yes: string
  no: string
  working: string
  done: string
}

export const text = defineSection<LoraDeleteText>({
  'zh-TW': {
    open: '刪除這個 LoRA',
    title: '把這個 LoRA 移到資源回收筒？',
    note: '檔案會移到 Windows 資源回收筒，需要時可以從那裡還原。工作室裡的資料與封面設定會一併移除。',
    yes: '移到資源回收筒',
    no: '取消',
    working: '刪除中…',
    done: '已移到資源回收筒',
  },
  'zh-CN': {
    open: '删除这个 LoRA',
    title: '把这个 LoRA 移到回收站？',
    note: '文件会移到 Windows 回收站，需要时可以从那里还原。工作室里的资料与封面设置会一并移除。',
    yes: '移到回收站',
    no: '取消',
    working: '删除中…',
    done: '已移到回收站',
  },
  en: {
    open: 'Delete this LoRA',
    title: 'Move this LoRA to the Recycle Bin?',
    note: 'The file goes to the Windows Recycle Bin, where you can restore it. Its studio details and cover settings are removed too.',
    yes: 'Move to Recycle Bin',
    no: 'Cancel',
    working: 'Deleting…',
    done: 'Moved to the Recycle Bin',
  },
  ja: {
    open: 'この LoRA を削除',
    title: 'この LoRA をごみ箱に移動しますか？',
    note: 'ファイルは Windows のごみ箱に移動し、そこから復元できます。スタジオ内の情報とカバー設定も削除されます。',
    yes: 'ごみ箱に移動',
    no: 'キャンセル',
    working: '削除中…',
    done: 'ごみ箱に移動しました',
  },
})
