/**
 * 刪除 LoRA（四種語言）：檔案移到資源回收筒。
 */
import { defineSection } from '../section'

export interface LoraDeleteText {
  open: string
  confirm: (file: string) => string
  yes: string
  no: string
  working: string
  done: string
}

export const text = defineSection<LoraDeleteText>({
  'zh-TW': {
    open: '刪除這個 LoRA',
    confirm: (file) => `把「${file}」移到資源回收筒？工作室裡的資料與封面設定會一併移除，需要時可從資源回收筒還原檔案。`,
    yes: '移到資源回收筒',
    no: '取消',
    working: '刪除中…',
    done: '已移到資源回收筒',
  },
  'zh-CN': {
    open: '删除这个 LoRA',
    confirm: (file) => `把「${file}」移到回收站？工作室里的资料与封面设置会一并移除，需要时可从回收站还原文件。`,
    yes: '移到回收站',
    no: '取消',
    working: '删除中…',
    done: '已移到回收站',
  },
  en: {
    open: 'Delete this LoRA',
    confirm: (file) => `Move “${file}” to the Recycle Bin? Its studio details and cover are removed too; you can restore the file from the Recycle Bin.`,
    yes: 'Move to Recycle Bin',
    no: 'Cancel',
    working: 'Deleting…',
    done: 'Moved to the Recycle Bin',
  },
  ja: {
    open: 'この LoRA を削除',
    confirm: (file) => `「${file}」をごみ箱に移動しますか？スタジオ内の情報とカバー設定も削除されます。ファイルはごみ箱から復元できます。`,
    yes: 'ごみ箱に移動',
    no: 'キャンセル',
    working: '削除中…',
    done: 'ごみ箱に移動しました',
  },
})
