---
category: 05-training
summary: 建立、驗證與匯出資料集快照
keywords: [資料集, 快照, 匯出, manifest]
---

# 資料集快照與匯出

固定本次訓練使用的圖片、caption、來源權重和驗證分割，讓訓練能驗證資料版本。

## 入口

桌面 `/desktop/#/assets/training` → 建立快照進入訓練工作台 `/desktop/#/lora/train`，使用快照建立器。網頁入口 `/#/datasets`。

## 使用流程

1. 選對象、類型、trigger 及版本名。桌面以作品與角色名稱顯示選項，使用角色 ID 設定歸屬與 trigger。未選定歸屬角色時採用第一張選圖的角色。可按角色、來源、評分、收藏等篩選已核准素材，手動選取圖片，再指定哪些用作驗證。
2. 設定四種來源的抽樣重複次數，至少留一張訓練圖。送出 `POST /api/snapshot`；網頁按角色已核准且勾選納入的圖片建立。
3. 後端檢查 caption、SHA-256、dHash 與 lineage，將 caption 中以半形逗號、全形逗號或換行分隔的標籤整理成逗號清單，忽略大小寫移除重複的角色 trigger，再將角色設定的 trigger 放在首位，複製原檔及標註，寫 manifest 和 ZIP，再登錄版本。網頁可匯出 ZIP，桌面可立即選此快照訓練。

桌面快照建立器可用右上角關閉、取消或 Esc 返回工作台。送出建立後會等待結果，建立成功即收起並選用新快照，失敗時保留選圖，在建立器內顯示錯誤供重試。[桌面彈窗退場](../02-interfaces/motion.md)

## 資料與其他功能的關聯

`records(kind=snapshot)` 連到 `workspace/characters/<char>/datasets/<snapshot>/manifest.json`，包含 `imageIds`、驗證清單、trigger、權重及 manifest 雜湊。明確選圖的快照可混合角色，manifest 保留每張來源角色。訓練 worker 逐項核對照片與 caption。

## 限制與已知問題

每個來源重複次數 1–100；相同 SHA-256 不可重複，訓練與驗證之間也不可共享 lineage 或出現 dHash 距離 ≤ 5 的近似圖。快照建立器與網頁版資料集頁會顯示中斷快照診斷，包含工作區相對路徑、已寫入的圖文組數，以及可取得的階段、檔名與錯誤。沒有診斷檔的舊目錄也會列出。按「清除此中斷快照」只移除選取的未登錄版本目錄。建立時先固定素材清單，複製與壓縮期間釋放 SQLite 寫入鎖。登錄前再次核對角色、素材歸屬與核准狀態。畫面與舊資料的判讀見[中斷快照診斷與清理](snapshot-recovery.md)。

## 程式入口

[SnapshotBuilder.vue](../../desktop/ui/src/components/lora/SnapshotBuilder.vue)、[datasetsStore.ts](../../desktop/ui/src/data/datasetsStore.ts)、[DatasetsView.vue](../../frontend/src/views/DatasetsView.vue)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)。

挑選快照圖片時會核對仍有效的 ID，更新已選及驗證張數。新建快照會出現在其他分頁的訓練候選。
