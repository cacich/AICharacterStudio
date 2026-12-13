---
category: 06-operations
summary: 量測大量圖片及模型載入
keywords: [挑片, 掉幀, 任務歷史, 模型載入, 效能測試]
---

# 桌面效能與大量圖片驗證

桌面版與瀏覽器的 `/desktop/` 共用介面。量測時記下建置版本、可視區寬高、動態效果、圖片數、快取狀況與同時執行的 GPU 工作。用同一組資料比較修改前後。首次進入、連續操作與等待原圖解碼分開記錄。

## 圖庫、挑片與任務歷史

先在 `desktop/ui` 執行 `npm run typecheck` 和 `npm run build`。回到專案根目錄執行下列 PowerShell 指令。

```powershell
& .\runtime\comfy-env\Scripts\python.exe -B scripts/test-desktop-performance.py
node desktop/ui/scripts/check-image-similarity.mjs
```

[圖庫量測腳本](../../scripts/test-desktop-performance.py)會啟動隔離的 Edge，使用合成圖片、模擬 API 及獨立分頁。每種圖庫預設測 500 張與 5,000 張，視窗內容區為 1600 × 960，使用精簡動態。測試不會送出正式的標記、刪除、生成或訓練請求。

| 選項 | 用途 |
| --- | --- |
| `--dist Windows版/web` | 改測桌面隨附版本。預設讀 `desktop/ui/dist`。 |
| `--baseline --dist <buildPath>` | 測量舊建置，略過新版才有的功能檢查與節點數上限。 |
| `--checks-only` | 只跑功能驗收。涵蓋儲存失敗與重試、版本衝突、原圖遺失、歷史詳情、角色產出、失效立繪、選圖與快照分組。 |
| `--sizes 500 5000` | 設定圖庫大小。使用 5 的倍數且至少 55 張，才能完成連續換圖和標記的固定腳本。 |

`ready_ms` 是導覽開始至第一個可按的圖片格出現。`nodes`、`tiles`、`strip` 分別記錄頁面元素數、圖格數及挑片縮圖按鈕數。`first_thumbs`、`first_originals` 是初始載入的縮圖與原圖請求次數。一般圖格應優先讀縮圖，清單總張數仍須包含畫面外的圖片。

`scroll`、`filter`、`enter`、`navigate`、`mark` 分別測捲動、篩選、進入挑片、換圖與標記。`p50` 和 `p95` 是操作送出至下一次動畫影格回呼的中位數與第 95 百分位，單位為毫秒。`long` 是量測區間內主執行緒約 50 毫秒以上的長任務數。這些值可用來找卡頓，不能直接換算成螢幕實際顯示的 FPS，也不包含等待全部原圖讀完的時間。

圖庫至少 1,000 張時另測 `glide`，連續取樣 90 個動畫影格，每次移動 125 px。此處的 `p95` 和 `max` 取自相鄰影格時間戳的差，`over25` 是間隔達到 25 毫秒的次數。`gaps` 是可視區缺整列的影格數。`missing_pct` 是每幀可見圖格中 `naturalWidth` 仍為零的累計比例，可用來分辨圖格還沒建立和縮圖還沒載入。

[快照比對腳本](../../desktop/ui/scripts/check-image-similarity.mjs)以逐對檢查作為對照，確認 SHA-256、lineage 與 dHash 的候選組合、距離及跨分組阻擋結果一致。詳見[資料集快照](../05-training/datasets.md)。

## 目錄與模型測試

- 執行 `scripts/test-catalog-sync.py --packaged` 檢查分頁同步、刪除確認與對話保留。見[跨頁驗收](catalog-sync.md)。
- 執行 `scripts/test-model-loading.py` 檢查首次平行驗證、命中快取、同大小檔案替換、計算途中換檔、服務啟動失敗、取消及完成事件與歷史落盤的時序。使用暫存檔和模擬服務，不需啟動 GPU。
- [Go 整合測試](../../backend/catalog_integration_test.go)以暫存 SQLite 與本機 HTTP 量測首次目錄及單筆增量。設定 `STUDIO_TEST_BROWSER=1` 可檢查外部寫入是否反映到角色管理。若同時設定 `STUDIO_TEST_DIST=1`，會直接載入 `desktop/ui/dist`，可在發行前驗證。加入 `STUDIO_TEST_HISTORY=1` 可在相同圖庫加入 5,000 筆生成歷史，比較完整與摘要模式的回應大小、含 JSON 解碼的時間中位數，並驗證展開能取得完整配方。
- 需要實測 GPU 時，依[建置與驗證](operations.md)設定 `STUDIO_TEST_GPU=1`。使用正式安裝的模型與 ComfyUI，先確認服務及工作站佇列空閒。此測試在計時前已啟動服務，從排入至取圖解碼分成首張及接續一張。另記錄 ComfyUI 執行時間，避免把排隊、校驗、模型載入、採樣與存檔都算成載入模型的耗時。

## 舊生成歷史的盤點

一般刪圖由[刪除流程](../01-architecture/flows.md)在同筆交易處理。若要盤點舊版已無任何成品的歷史，可執行下列唯讀指令。

```powershell
& .\runtime\comfy-env\Scripts\python.exe -B scripts/clean-image-history.py
```

[盤點腳本](../../scripts/clean-image-history.py)只計算已完成、`task=generate`、`result=[]`、ID 格式正確且沒有任何圖片仍引用的任務。未提供結果、失敗、取消、訓練及仍有成品的任務都不列入。輸出包含候選數、識別碼清單的摘要、資料夾數、檔案數和位元組數。

確認要永久清除該批任務時，才在相同指令加上 `--apply --count <count> --digest <digest>`。清理不自動備份，完成後無法從這些任務重現。清單改變、有執行中或排隊中任務、非標準檔案或資料庫檢查失敗時中止。提交前核對其他紀錄及對話文字，提交後只清理這次選定的任務目錄與取消旗標。`pending` 非零表示仍有檔案待重試。移除目錄資料可以減少讀取與解析負擔，SQLite 檔案大小和程序記憶體用量不一定立即下降。模型占用另見[模型記憶體](model-memory.md)。
