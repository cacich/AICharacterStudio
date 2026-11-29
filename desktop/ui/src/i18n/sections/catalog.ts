import { defineSection } from '../section'

export const catalogText = defineSection({
  'zh-TW': { loading:'正在讀取本機工作室…', failed:'無法讀取工作室，稍後會自動重試。', retry:'重新連線', removed:'成品已移除', conversation:'對話', conflict:'（編輯衝突副本）', artworkChanged:'參考作品已更新，請重試' },
  'zh-CN': { loading:'正在读取本机工作室…', failed:'无法读取工作室，稍后会自动重试。', retry:'重新连接', removed:'成品已移除', conversation:'对话', conflict:'（编辑冲突副本）', artworkChanged:'参考作品已更新，请重试' },
  en: { loading:'Loading the local studio…', failed:'Studio is unavailable. Retrying shortly. ', retry:'Reconnect', removed:'Output removed', conversation:'Conversation', conflict:' (conflicting edit)', artworkChanged:'The reference artwork changed. Please try again.' },
  ja: { loading:'スタジオを読み込んでいます…', failed:'スタジオに接続できません。しばらくすると再試行します。', retry:'再接続', removed:'出力画像は削除されました', conversation:'会話', conflict:'（編集競合のコピー）', artworkChanged:'参考作品が更新されました。もう一度お試しください。' },
})
