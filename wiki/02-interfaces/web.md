---
category: 02-interfaces
summary: 查網頁路由與角色工作區入口
keywords: [網頁版, 路由, 角色工作區]
---

# 一般網頁版入口

使用 `Start.cmd` 打開 `http://127.0.0.1:8190/` 後，預設畫面為角色專案。左側選擇目前專案，再選各功能。`frontend/src/main.ts` 接受 `/:view?` 的 hash 路由，`App.vue` 以畫面識別字挑選元件。

| 網頁路由 | 使用流程與資料 |
| --- | --- |
| `/#/projects` | 在[角色專案](../04-assets-and-refs/characters.md)建立與編輯角色，選取後其 ID 存入 `localStorage["studio.character"]`。 |
| `/#/generate` | 在[圖片生成](../03-generation/generation.md)設定模型、視覺參考、分段提示詞、模板及採樣參數，送入角色佇列。 |
| `/#/gallery` | 在[圖片審核](../05-training/training-assets.md)匯入、檢視與批次審核，勾選納入訓練或驗證。 |
| `/#/artworks` | 在[作品參考庫](../04-assets-and-refs/references.md)瀏覽 `external_artworks`，篩選作品、解析內嵌圖、配方與提示詞。 |
| `/#/datasets` | 在[資料集](../05-training/datasets.md)依角色建立快照並匯出 manifest／ZIP。 |
| `/#/training` | 在[LoRA 訓練](../05-training/training.md)選快照與父版本，設定訓練及取 checkpoint。 |
| `/#/compare` | 在[版本比較](../03-generation/comparison.md)產生固定條件的矩陣並儲存評估。 |
| `/#/library` | 在[模型與工作流](library.md)管理該角色工作流及註冊 Anima 權重。 |
| `/#/jobs` | 在[任務紀錄](../06-operations/jobs.md)檢視選定角色的任務、結果與日誌，視狀態取消或重試。 |

## 共用資料與限制

網頁版的垂直與水平捲軸沿用介面主色；姿勢及服裝圖庫在底部中央翻頁、右下角套用選圖。圖片審核、版本比較及作品參考庫等入口開啟完整圖片後，可點擊或用滾輪縮放，按住左鍵拖曳查看細節。[大圖縮放與拖曳](image-zoom.md)

`store.ts` 以 `scope=project&sync=1&character=<characterId>` 讀取目錄，後續請求帶上最近成功套用的游標；單次寫入帶目前角色，網頁批次匯圖在選檔時固定整批的角色、來源、出處與父圖。中途切換專案，剩餘檔案仍寫到原選角色；整批結束時通知其他分頁並更新目前畫面。`workspace.ts` 把查詢、圖像 URL、表單、選取與動作供各 View 共用。切頁時關閉圖片預覽、清除待確認刪除項目及收起行動導覽。桌面工作流的全域版本及對話另有儲存方式；跨介面查同一項資料時請核對角色歸屬。[畫面分派](../../frontend/src/App.vue) · [角色狀態](../../frontend/src/store.ts) · [資料與操作](../../frontend/src/workspace.ts)

同一角色的已開表單會套用遠端變更，保留正在輸入的欄位。角色、訓練來源與比較版本被移除時會重新核對選取。其他分頁與桌面的寫入按游標讀回。移出目前角色的圖片會從清單移除，切換角色時重取對應目錄。[跨頁資料同步](../06-operations/catalog-sync.md)
