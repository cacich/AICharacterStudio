---
category: 05-training
summary: 建立與驗證資料集快照
keywords: [資料集, 快照, manifest, ZIP]
---

# 資料集快照與匯出

固定本次訓練使用的圖片、caption、來源權重和驗證分割，讓訓練能驗證資料版本。

## 入口

桌面 `/desktop/#/assets/training` 頂部「準備訓練」區塊的「建立快照」：寫入 `handoff.trainSnapshot = { character }`（實際模式是角色 ID，示範介面是角色名稱）並以 `travel()` 到訓練工作台 `/desktop/#/lora/train`，工作台收到後直接開啟快照建立器，返回鈕顯示「回到訓練素材」。也可在[訓練工作台](training.md)的快照清單按「建立新快照」。

## 使用流程

1. 選對象、類型、trigger 及版本名。桌面以作品與角色名稱顯示選項，使用角色 ID 設定歸屬與 trigger。從訓練素材進來時，建立器以 `character` prop 預選該角色：帶入名稱與 Trigger 並套用角色篩選；該角色還沒有可選的圖時只帶名稱與 Trigger，不套篩選。未選定歸屬角色時採用第一張選圖的角色。可按角色、來源、評分、收藏等篩選已核准素材，手動選取圖片，再指定哪些用作驗證。選圖區沒有任何已核准的素材時顯示「還沒有已核准的訓練素材」；篩選後沒有結果時有「清除篩選」，也會清掉帶入的角色篩選。
2. 設定四種來源的抽樣重複次數，至少留一張訓練圖。送出 `POST /api/snapshot`。
3. 後端檢查 caption、SHA-256、dHash 與 lineage，將 caption 中以半形逗號、全形逗號或換行分隔的標籤整理成逗號清單，忽略大小寫移除重複的角色 trigger，再將角色設定的 trigger 放在首位，複製原檔及標註，寫 manifest 和 ZIP，再登錄版本。桌面可立即選此快照訓練。ZIP 可經 `POST /api/export` 準備後以 `field=archive` 讀取，目前介面沒有匯出按鈕。

視窗寬度在 1100px 以下時，右側摘要改成底部的一條：已選張數、資料檢查、缺項、取消與「建立快照」一直看得到，抽樣次數與快照名稱收在「抽樣次數・快照名稱」切換鈕裡，按了才展開；資料檢查的清單自己捲動，不會把按鈕擠出畫面。視窗高度在 720px 以下時數字與間距縮小。

桌面快照建立器可用右上角關閉、取消或 Esc 返回工作台。送出建立後會等待結果，建立成功即收起並選用新快照，失敗時保留選圖，在建立器內顯示錯誤供重試。[桌面彈窗退場](../02-interfaces/motion.md)

快照建立器只繪製可見縮圖及附近列。全選、訓練／驗證分組及建立前的檢查涵蓋完整選取範圍。相近圖片與低解析度清單每頁顯示 60 筆，其他頁的衝突一樣會阻止建立。

前端先按 SHA-256、lineage 與 64 位元 dHash 的六個互斥區段找候選，再計算實際位元距離。距離不大於 5 時至少有一段相同。當 dHash 缺少時仍檢查另外兩項。送出後由後端獨立複核。[相似度計算](../../desktop/ui/src/shared/imageSimilarity.ts) · [完整比對測試](../../desktop/ui/scripts/check-image-similarity.mjs)

## 資料與其他功能的關聯

`records(kind=snapshot)` 連到 `workspace/characters/<char>/datasets/<snapshot>/manifest.json`，包含 `imageIds`、驗證清單、trigger、權重及 manifest 雜湊。明確選圖的快照可混合角色，manifest 保留每張來源角色。訓練 worker 逐項核對照片與 caption。

## 限制與已知問題

每個來源重複次數 1–100；相同 SHA-256 不可重複，訓練與驗證之間也不可共享 lineage 或出現 dHash 距離 ≤ 5 的近似圖。快照建立器會顯示中斷快照診斷，包含工作區相對路徑、已寫入的圖文組數，以及可取得的階段、檔名與錯誤。沒有診斷檔的舊目錄也會列出。按「清除此中斷快照」只移除選取的未登錄版本目錄。建立時先固定素材清單，複製與壓縮期間釋放 SQLite 寫入鎖。登錄前再次核對角色、素材歸屬與核准狀態。畫面與舊資料的判讀見[中斷快照診斷與清理](snapshot-recovery.md)。

## 程式入口

[SnapshotBuilder.vue](../../desktop/ui/src/components/lora/SnapshotBuilder.vue)、[TrainBench.vue](../../desktop/ui/src/components/lora/TrainBench.vue)、[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)、[handoff.ts](../../desktop/ui/src/data/handoff.ts)、[assetTiles.css](../../desktop/ui/src/shared/assetTiles.css)（選圖區圖格）、[datasetsStore.ts](../../desktop/ui/src/data/datasetsStore.ts)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)。

挑選快照圖片時會核對仍有效的 ID，更新已選及驗證張數。新建快照會出現在其他分頁的訓練候選。
