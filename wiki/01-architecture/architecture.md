---
category: 01-architecture
summary: 辨認服務邊界、連線與啟動入口
keywords: [架構, ComfyUI, 連接埠, 啟動, worker]
---

# 整體架構與服務邊界

工作站以一個 SQLite 目錄串接桌面 Vue 介面（`desktop/ui`），將角色、對話、素材與任務整理成七個入口。這是唯一的操作介面，可由 WebView2 外殼載入，也可用瀏覽器開啟 `http://127.0.0.1:8190/desktop/`。

| 元件 | 如何啟動與存取 | 職責 |
| --- | --- | --- |
| Windows 桌面外殼 | `Windows版/AI Image Studio.exe`，WebView2 開 `http://127.0.0.1:8190/desktop/#/` | 探測 `/api/status`，必要時啟動 Studio 服務；關閉視窗時停止 Studio 與 ComfyUI，有任務時等任務完成再停止。載入 `Windows版/web`，提供原生分頁與重新載入。外殼另有對映本機封裝檔案的 Demo 位址。 頁面以 `notify:` 訊息請外殼跳出 Windows 通知（見[任務完成通知](../02-interfaces/notifications.md)）。 |
| 瀏覽器開啟 | 專案根目錄 `Start.cmd` 或 `scripts/start.ps1` | 先啟動 ComfyUI，再啟動 Studio；預設以瀏覽器開啟 `http://127.0.0.1:8190/desktop/`，載入與外殼相同的 `Windows版/web`。加 `-NoBrowser` 可只啟動服務。 |
| Studio HTTP / WebSocket | `scripts/studio-service.py start` 啟動 `runtime/studio.exe`，只監聽 `127.0.0.1:8190` | 在 `/desktop/` 提供 `Windows版/web` 靜態資源（`/` 轉址到 `/desktop/`）：`assets/` 下帶內容雜湊的檔案以 `immutable` 長期快取，`index.html` 等其他檔案與錯誤回應一律 `no-cache`，重新建置後開 App 即載入新版。另提供 JSON API、圖片與下載；從 SQLite 領取任務並啟動 worker。 |
| Python 業務層 | Go 透過標準輸入傳送 JSON。短查詢與常用寫入共用最多兩個 Python 程序，LoRA 清單與參考資源掃描另有兩個名額。各請求獨立開關資料庫連線，助手、下載、快照等操作另開程序 | 驗證角色、登錄檔案、建立任務；`desktop` 操作交由 `desktop_api.py`。業務層沒有獨立 HTTP 埠。 |
| ComfyUI | `scripts/comfy-service.py start`，`127.0.0.1:8189` | 以 `--offline` 和 `configs/paths.yaml` 啟動。自訂節點允許清單包含 `AnimaRef`、`ComfyUI-KJNodes` 與 `ComfyUI_UltimateSDUpscale`。[停用清單](../../configs/disabled-guidance.json)同時適用於內建與自訂的 NAG 節點。服務執行工作流並回傳節點事件與預覽。 |
| 訓練、標註 | Go 領取 `train`、`tag` 任務後執行 `backend/worker.py` | 訓練以 trainer 環境執行，工作站控制 GPU 與 ComfyUI 服務生命週期；標註回寫圖片的建議 caption，任務帶 `fillEmpty` 時也填入空白的 caption。 |
| AI 助手 | 桌面生成介面的助手選單 → `POST /api/desktop` | 助手沒有獨立的本機監聽埠。CLI 模式由 Python 啟動子程序；API 模式對所選供應商發出 HTTPS 請求（預設埠 443）。生成對話接收配方，實際出圖經本機任務佇列。 |

短查詢及常用寫入的單次請求從等候名額到收回回應共用 60 秒期限。逾時回 HTTP 504，若已交付執行，服務會回收該程序並釋出名額；已送出的寫入結果可能已提交，可重新讀取確認。大型索引掃描跟隨 HTTP 請求生命週期。助手、下載、快照與需要掃描權重的 LoRA 整理另開程序。模型設定按檔案修改時間與大小快取，每次呼叫取得獨立副本。[程序管理](../../backend/python_bridge.go) · [模型設定讀取](../../backend/model_config.py)

**從按下生成到畫面更新**

1. 桌面 `queueRound` 先驗證角色、參考圖與工作流，將 `job` 寫入 `records`，狀態為 `queued`。
2. HTTP 排入成功會喚醒 Go 佇列，外部寫入由 500 毫秒的輪詢補查。Go 依建立時間原子性地取最早一筆，改為 `running` 並執行 `worker.py <id>`。一般生成 worker 同時啟動 ComfyUI 及核對本機檔案，兩者都完成才繼續、建立或綁定圖、送往 ComfyUI，再把進度、輸出 ID 或錯誤寫回。
3. Studio 的 `/events` 約每兩秒發佇列摘要。事件帶有分類版本，桌面依游標補讀異動。舊版事件僅含佇列數時，桌面依活動狀態查詢任務；預覽圖經 `/files/<jobId>?field=preview` 取得。ComfyUI 與 worker 之間另有傳送節點事件與畫面的 WebSocket。
4. 桌面 `subRoute.ts` 解析 hash，`handoff.ts` 傳遞跨頁選擇，`desktop_meta` 保存對話與配方。正式與原型預覽由 Vite 分別建置，原生選單的預覽入口載入 `prototype.html`；正式入口的角色與 LoRA 清單從空清單載入目錄，原型入口才建立示範角色與權重。各功能以對應的 `*Store.ts` 提供狀態與操作，HTTP 傳輸與跨分頁通知在 `src/shared/`。

開發時桌面 Vite 設定埠為 `5173`（`strictPort`）。這個開發伺服器沒有接後端；動作與服飾圖庫的 `referenceGallery` 請求和 `/files/mock-*` 圖片由 `vite.config.ts` 的中介層回應示意資料。停止正式服務用 `Stop.cmd`，Studio 停止腳本會先檢查等待及執行中的任務。

原始碼：[Windows 外殼](../../desktop/host/Program.cs)、[桌面目錄同步](../../desktop/ui/src/data/catalog.ts)、[共用 HTTP 傳輸](../../desktop/ui/src/shared/api.ts)、[HTTP 與工作迴圈](../../backend/main.go)、[助手轉接](../../backend/desktop_assistant.py)、[ComfyUI 服務](../../scripts/comfy-service.py)、[任務執行](../../backend/worker.py)。
