/** 跨工作區導覽：回到來源、離開前確認、交接入口 */
import { defineSection } from '../section'

export interface NavText {
  /** 返回鈕：回到跳轉前的畫面 */
  backTo: (place: string) => string
  /** 挑片畫面的頂列標題 */
  cullTitle: string
  /** 訓練工作台有設定到一半時離開 */
  leaveTrain: { title: string; note: string; ok: string; cancel: string }
  /** 產出已加入訓練素材後的入口 */
  viewInTraining: string
  /** 沒有可以建快照的圖 */
  snapshotNeed: string
  /** 訓練素材頂部「準備訓練」區塊的名稱 */
  readyLabel: string
  /** 頂列：切換到其他工作區的選單 */
  switcher: string
  /** 頂列：有任務在跑或排隊時的捷徑 */
  jobsChip: (running: number, queued: number) => string
  /** 功能大廳：入口放不下時往前、往後看 */
  railPrev: string
  railNext: string
}

export const text = defineSection<NavText>({
  'zh-TW': {
    backTo: (place) => `回到${place}`,
    cullTitle: '挑片',
    leaveTrain: {
      title: '放棄這次的訓練設定？',
      note: '已選的資料集與調整過的參數不會保留。',
      ok: '放棄設定',
      cancel: '繼續設定',
    },
    viewInTraining: '在訓練素材查看',
    snapshotNeed: '還沒有已核准且有 caption 的圖',
    readyLabel: '準備訓練',
    switcher: '切換工作區',
    jobsChip: (running, queued) => [running ? `執行中 ${running}` : '', queued ? `等待 ${queued}` : ''].filter(Boolean).join(' · '),
    railPrev: '前面的入口',
    railNext: '後面的入口',
  },
  'zh-CN': {
    backTo: (place) => `回到${place}`,
    cullTitle: '挑片',
    leaveTrain: {
      title: '放弃这次的训练设置？',
      note: '已选的数据集和调整过的参数不会保留。',
      ok: '放弃设置',
      cancel: '继续设置',
    },
    viewInTraining: '在训练素材查看',
    snapshotNeed: '还没有已核准且有 caption 的图',
    readyLabel: '准备训练',
    switcher: '切换工作区',
    jobsChip: (running, queued) => [running ? `执行中 ${running}` : '', queued ? `等待 ${queued}` : ''].filter(Boolean).join(' · '),
    railPrev: '前面的入口',
    railNext: '后面的入口',
  },
  en: {
    backTo: (place) => `Back to ${place}`,
    cullTitle: 'Culling',
    leaveTrain: {
      title: 'Discard this training setup?',
      note: 'The selected dataset and the parameters you changed will not be kept.',
      ok: 'Discard',
      cancel: 'Keep editing',
    },
    viewInTraining: 'View in training assets',
    snapshotNeed: 'No approved images with captions yet',
    readyLabel: 'Training readiness',
    switcher: 'Switch workspace',
    jobsChip: (running, queued) => [running ? `${running} running` : '', queued ? `${queued} queued` : ''].filter(Boolean).join(' · '),
    railPrev: 'Previous entries',
    railNext: 'More entries',
  },
  ja: {
    backTo: (place) => `${place}に戻る`,
    cullTitle: '選別',
    leaveTrain: {
      title: 'この学習設定を破棄しますか？',
      note: '選んだデータセットと変更したパラメータは保存されません。',
      ok: '破棄する',
      cancel: '設定を続ける',
    },
    viewInTraining: '学習素材で見る',
    snapshotNeed: '承認済みで caption のある画像がまだありません',
    readyLabel: '学習の準備',
    switcher: 'ワークスペースを切り替え',
    jobsChip: (running, queued) => [running ? `実行中 ${running}` : '', queued ? `待機 ${queued}` : ''].filter(Boolean).join(' · '),
    railPrev: '前の入口',
    railNext: '次の入口',
  },
})
