/**
 * 動作一覽與服飾一覽（四種語言）：素材整理的整頁圖庫與生成頁選圖時的圖庫共用。
 */
import { defineSection } from '../section'

type Facet = 'source' | 'family' | 'category' | 'angle'

export interface GalleryText {
  title: Record<'pose' | 'outfit', string>
  search: string
  searchLabel: string
  clearSearch: string
  facets: Record<Facet, string>
  all: Record<Facet, string>
  grouped: string
  localOnly: string
  count: (shown: number, total: number, grouped: boolean) => string
  importOther: string
  contributor: string
  newCategory: string
  newCategoryLabel: string
  newKeywords: string
  newKeywordsLabel: string
  chooseFile: string
  reload: string
  loading: string
  empty: string
  angles: string
  catalogOnly: string
  fetchOriginal: string
  addLocal: string
  importing: string
  fetching: string
  saved: string
  failed: (reason: string) => string
  tooLarge: string
  prev: string
  next: string
  pages: string
  use: string
}

export const text = defineSection<GalleryText>({
  'zh-TW': {
    title: { pose: '動作一覽', outfit: '服飾一覽' },
    search: '搜尋名稱、編號或關鍵詞',
    searchLabel: '搜尋圖庫',
    clearSearch: '清除搜尋',
    facets: { source: '來源', family: '體系', category: '分類', angle: '角度' },
    all: { source: '全部來源', family: '全部體系', category: '全部分類', angle: '全部角度' },
    grouped: '按姿勢分組',
    localOnly: '已有本機圖片',
    count: (shown, total, grouped) => (grouped ? `${shown} 組` : shown === total ? `${total} 筆` : `${shown} / ${total} 筆`),
    importOther: '匯入其他來源',
    contributor: '來源名稱',
    newCategory: '分類',
    newCategoryLabel: '自訂分類',
    newKeywords: '關鍵詞',
    newKeywordsLabel: '自訂關鍵詞',
    chooseFile: '選擇本機圖片',
    reload: '重新載入',
    loading: '正在讀取本機目錄…',
    empty: '沒有符合條件的素材',
    angles: '切換視角',
    catalogOnly: '本機僅有目錄。加入這張參考圖後即可離線看圖與套用。',
    fetchOriginal: '從原站取得這張圖',
    addLocal: '從本機加入這張圖',
    importing: '正在匯入圖片…',
    fetching: '正在從原站取得這張圖…',
    saved: '圖片已儲存到本機',
    failed: (reason) => `取得圖片失敗。${reason}`,
    tooLarge: '請選擇 59 MB 以內的參考圖',
    prev: '上一頁',
    next: '下一頁',
    pages: '頁碼',
    use: '使用這張圖',
  },
  'zh-CN': {
    title: { pose: '动作一览', outfit: '服饰一览' },
    search: '搜索名称、编号或关键词',
    searchLabel: '搜索图库',
    clearSearch: '清除搜索',
    facets: { source: '来源', family: '体系', category: '分类', angle: '角度' },
    all: { source: '全部来源', family: '全部体系', category: '全部分类', angle: '全部角度' },
    grouped: '按姿势分组',
    localOnly: '已有本地图片',
    count: (shown, total, grouped) => (grouped ? `${shown} 组` : shown === total ? `${total} 条` : `${shown} / ${total} 条`),
    importOther: '导入其他来源',
    contributor: '来源名称',
    newCategory: '分类',
    newCategoryLabel: '自定义分类',
    newKeywords: '关键词',
    newKeywordsLabel: '自定义关键词',
    chooseFile: '选择本地图片',
    reload: '重新加载',
    loading: '正在读取本地目录…',
    empty: '没有符合条件的素材',
    angles: '切换视角',
    catalogOnly: '本地仅有目录。加入这张参考图后即可离线看图与套用。',
    fetchOriginal: '从原站获取这张图',
    addLocal: '从本地加入这张图',
    importing: '正在导入图片…',
    fetching: '正在从原站获取这张图…',
    saved: '图片已保存到本地',
    failed: (reason) => `获取图片失败。${reason}`,
    tooLarge: '请选择 59 MB 以内的参考图',
    prev: '上一页',
    next: '下一页',
    pages: '页码',
    use: '使用这张图',
  },
  en: {
    title: { pose: 'Pose gallery', outfit: 'Outfit gallery' },
    search: 'Search by name, ID or keyword',
    searchLabel: 'Search the gallery',
    clearSearch: 'Clear search',
    facets: { source: 'Source', family: 'Family', category: 'Category', angle: 'Angle' },
    all: { source: 'All sources', family: 'All families', category: 'All categories', angle: 'All angles' },
    grouped: 'Group by pose',
    localOnly: 'Saved locally',
    count: (shown, total, grouped) =>
      grouped ? `${shown} ${shown === 1 ? 'group' : 'groups'}` : shown === total ? `${total} ${total === 1 ? 'item' : 'items'}` : `${shown} / ${total} items`,
    importOther: 'Import another source',
    contributor: 'Source name',
    newCategory: 'Category',
    newCategoryLabel: 'Custom category',
    newKeywords: 'Keywords',
    newKeywordsLabel: 'Custom keywords',
    chooseFile: 'Choose a local image',
    reload: 'Reload',
    loading: 'Reading the local catalog…',
    empty: 'Nothing matches these filters',
    angles: 'Switch angle',
    catalogOnly: 'Only the catalog entry is stored locally. Add this reference image to view and use it offline.',
    fetchOriginal: 'Get this image from the source site',
    addLocal: 'Add this image from your computer',
    importing: 'Importing image…',
    fetching: 'Getting this image from the source site…',
    saved: 'Image saved locally',
    failed: (reason) => `Couldn't get the image. ${reason}`,
    tooLarge: 'Choose a reference image of 59 MB or less',
    prev: 'Previous page',
    next: 'Next page',
    pages: 'Pages',
    use: 'Use this image',
  },
  ja: {
    title: { pose: 'ポーズ一覧', outfit: '衣装一覧' },
    search: '名前・番号・キーワードで検索',
    searchLabel: 'ギャラリーを検索',
    clearSearch: '検索をクリア',
    facets: { source: 'ソース', family: '系統', category: '分類', angle: 'アングル' },
    all: { source: 'すべてのソース', family: 'すべての系統', category: 'すべての分類', angle: 'すべてのアングル' },
    grouped: 'ポーズでまとめる',
    localOnly: 'ローカル画像あり',
    count: (shown, total, grouped) => (grouped ? `${shown} 組` : shown === total ? `${total} 件` : `${shown} / ${total} 件`),
    importOther: '他のソースを取り込む',
    contributor: 'ソース名',
    newCategory: '分類',
    newCategoryLabel: 'カスタム分類',
    newKeywords: 'キーワード',
    newKeywordsLabel: 'カスタムキーワード',
    chooseFile: 'ローカル画像を選ぶ',
    reload: '再読み込み',
    loading: 'ローカルの目録を読み込み中…',
    empty: '条件に合う素材がありません',
    angles: 'アングルを切り替え',
    catalogOnly: 'ローカルには目録のみあります。この参考画像を追加するとオフラインで表示・使用できます。',
    fetchOriginal: '元サイトからこの画像を取得',
    addLocal: 'ローカルからこの画像を追加',
    importing: '画像を取り込み中…',
    fetching: '元サイトからこの画像を取得中…',
    saved: '画像をローカルに保存しました',
    failed: (reason) => `画像を取得できませんでした。${reason}`,
    tooLarge: '59 MB 以下の参考画像を選んでください',
    prev: '前のページ',
    next: '次のページ',
    pages: 'ページ',
    use: 'この画像を使う',
  },
})
