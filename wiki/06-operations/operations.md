---
category: 06-operations
summary: 查安裝、建置、啟停與驗證腳本
keywords: [安裝, 建置, 啟停, 日誌, 測試]
---

# 安裝、建置、啟停與診斷

以下指令在專案根目錄的 PowerShell 使用。執行產圖、訓練及實機驗證腳本會建立檔案或任務；表內標明其用途，方便選擇符合工作的入口。換電腦或從 Git 版本庫全新安裝時，依[在另一台電腦重建工作站](migration.md)的順序執行。

| 目的 | 入口 | 實際作用 |
| --- | --- | --- |
| 建立環境 | `.\scripts\setup.ps1`；訓練環境另用 `.\scripts\setup.ps1 -Trainer` | 檢出指定 ComfyUI、AnimaRef，訓練選項另抓 trainer。建立各自的 venv，依 constraints 安裝依賴並執行 pip check。 |
| 安裝基本權重與標註器 | `.\scripts\download-models.ps1` | 讀 `models.json`、`official-loras.json`、`tagger.json`，依相對路徑下載並驗證 SHA-256。 |
| 安裝生成模型組 | `.\runtime\comfy-env\Scripts\python.exe scripts/install-generation-model.py <bundle>` | 依 `configs/generation-models.json` 安裝所選 `krea2-turbo` 或 `moss-heal` 的擴散模型、文字編碼器與 VAE。 |
| 建置服務與桌面介面 | `.\scripts\build-studio.ps1` | 準備 Go 工具，建置 `runtime/studio.exe`；再於 `desktop/ui` 執行 `npm ci`、`vue-tsc --noEmit` 與 `npm run build`，以 `desktop/ui/dist` 取代 `Windows版/web`。完成後不需 .NET SDK，也能用瀏覽器開啟 `http://127.0.0.1:8190/desktop/`。建置前先關閉 `desktop/ui` 的開發伺服器（`npm run dev`），否則 `npm ci` 無法覆寫被占用的 `node_modules`。 |
| 建置桌面外殼 | `.\desktop\build.ps1` | 在 `desktop/ui` 安裝依賴、型別檢查與 Vite 建置；在 `desktop/host` 還原 WebView2、發布 .NET Windows 外殼和 `web/` 到 `Windows版/`。腳本內含中文資料夾名，檔案須保留 UTF-8 BOM，Windows PowerShell 5.1 才能正確解析。發布後在 App 按重新整理或重開 App，即可載入新介面；Studio 對 `index.html` 送出 `no-cache`，WebView2 不會沿用舊頁面。若開啟時出現「Unable to preload CSS」，表示仍拿到舊快取頁面，按一次重新整理即可。建置前先關閉 `desktop/ui` 的開發伺服器（`npm run dev`），否則 `npm ci` 無法覆寫被占用的 `node_modules`。 |
| 啟停 | `.\Start.cmd`、`.\Stop.cmd` | Start 依序探測 ComfyUI 8189 及 Studio 8190，再以瀏覽器開啟 `http://127.0.0.1:8190/desktop/`；Stop 先停 Studio 再停 ComfyUI。各服務腳本依 PID、建立時間及程序身分辨認所管理的程序。 |
| 診斷 | `.\scripts\doctor.ps1` | 列出 Windows、實體記憶體、磁碟、GPU、工具、Python/Torch 和模型清單檔案是否存在。 |

## 單獨更新 Studio 後端

桌面版與瀏覽器共用 8190。只更新 `runtime/studio.exe` 時，用 [Studio 服務腳本](../../scripts/studio-service.py) 單獨啟停，讓 ComfyUI 維持原狀。

1. 先儲存編輯，暫停送出新工作。從[任務監控](jobs.md)確認執行中與等待中都是零，另查[下載進度](../04-assets-and-refs/download-tasks.md)。用 API 核對時，`GET /api/status` 的 `active` 應為零，`GET /api/records?scope=all&kind=download` 應沒有 `running` 或 `cancelling`。若 ComfyUI 已啟動，再查 8189 的 `GET /queue`，等 `queue_running` 與 `queue_pending` 都清空。
2. 在專案根目錄執行 `.\runtime\comfy-env\Scripts\python.exe -B .\scripts\studio-service.py stop`。腳本只停止程序身分符合的 Studio，停止前會重查任務佇列。若仍有任務，等結束再試。確認原程序已退出才替換執行檔，並核對發行檔的 SHA-256。
3. 執行 `.\runtime\comfy-env\Scripts\python.exe -B .\scripts\studio-service.py start`。確認 `http://127.0.0.1:8190/api/status` 回傳的 `service` 是 `AICharacterStudio`，再從 [桌面入口](http://127.0.0.1:8190/desktop/) 核對作品數與歷史詳情。若只需驗收讀取，可以對照同一游標的[完整目錄與任務摘要](../02-interfaces/api.md)，並抽查摘要任務能否依 ID 取回完整參數。

## 設定檔與生成圖

使用 `ColorMatchV2` 與 `UltimateSDUpscale` 的工作流需要兩個選配套件。重建環境時，將 [ComfyUI-KJNodes](https://github.com/kijai/ComfyUI-KJNodes/tree/e27a505b3ba6ce42687fe00500deda103d9d6071) 與 [ComfyUI_UltimateSDUpscale](https://github.com/ssitu/ComfyUI_UltimateSDUpscale/tree/177019948d900fcd97e5b4167ceae259dd9dd312) 的指定版本放到 `runtime/comfyui/custom_nodes/` 同名目錄。用 `comfy-env` 安裝 KJNodes 的 `requirements.txt`，在 UltimateSDUpscale 套件目錄執行 `git submodule update --init`。佇列清空後重新啟動 ComfyUI，從 `/object_info` 確認兩個節點已載入。

工作站的 ComfyUI 由 [comfy-service.py](../../scripts/comfy-service.py) 帶入 `--disabled-nodes-config`。內建與自訂的 NAG 節點共用[停用清單](../../configs/disabled-guidance.json)。安裝腳本不下載 NAG 外掛。重啟後核對 `/object_info`，清單中的節點應全部缺席，`KSampler` 與 `KSamplerAdvanced` 應仍可用。舊圖的接線處理見[工作流管理](../03-generation/workflows.md)。

| 檔案 | 控制範圍 |
| --- | --- |
| [paths.yaml](../../configs/paths.yaml) | 將 ComfyUI 的 diffusion_models、text_encoders、vae、loras 類別指向 `shared_models`。 |
| [anima-base-v1.json](../../configs/anima-base-v1.json)、[models.json](../../configs/models.json) | Anima 基底、編碼器、VAE、參考 adapter、允許模式、trainer 模組，以及下載檔名與雜湊。 |
| [generation-models.json](../../configs/generation-models.json) | 各生成模型的名稱、採樣預設及尺寸上限，額外模型組另含必要檔案、latent 及固定下載來源。 |
| [official-loras.json](../../configs/official-loras.json)、[krea-loras.json](../../configs/krea-loras.json) | 已知權重、架構、檔名與摘要；K2 檔案可另外宣告強度範圍。 |
| [tagger.json](../../configs/tagger.json)、[Comfy 環境限制](../../configs/comfy-env.constraints.txt)、[訓練環境限制](../../configs/trainer-env.constraints.txt) | 標註用 ONNX 與標籤檔、兩個 Python 環境的套件限制。 |
| [工作圖產生器](../../scripts/workflow.py)、[範例圖目錄](../../workflows) | text、reference、img2img、inpaint、aniframe、multi-lora 各有 `.api.json` 與 `.workflow.json`，分別表示送往後端的節點連線與可開啟的 canvas。 |
| [桌面 UI 建置](../../desktop/ui/package.json)、[桌面外殼](../../desktop/host/Studio.csproj)、[Go 模組](../../backend/go.mod) | 各自鎖定套件、編譯設定與發布入口。憑證設定見[助手](../03-generation/assistants.md)。 |

## 圖庫索引與驗證

在 Windows 執行 `runtime\comfy-env\Scripts\python.exe scripts/build-reference-catalogs.py` 更新姿勢與服裝文字索引。`scripts/check-reference-galleries.py` 在暫存工作區驗證離線查詢、檔案回復、單張匯入、來源擴充及產圖槽共用。[圖庫](../04-assets-and-refs/reference-galleries.md)

## 驗證腳本怎麼選

桌面前端新增或調整彈窗時，在 `desktop/ui` 執行 `npm run check:dialogs`。正式建置也會先跑相同檢查，遇到違規會列出來源檔與行號並停止建置。[彈窗規則與驗收方式](../02-interfaces/motion.md)

搬動或新增跨功能共用的樣式時，在 `desktop/ui` 執行 `npm run check:styles`（[check-styles.mjs](../../desktop/ui/scripts/check-styles.mjs)）。每個功能（`src/views/*.vue`）是各自延遲載入的區塊，它會列出「某個功能的樣板用了只定義在別的功能裡的 class」：這種 class 要等另一個功能開過一次才有樣式，直接開這個功能時畫面會壞掉。定義在 `style.css`、進入點 `main.ts` 靜態引入的檔案或該功能自己靜態引入的檔案裡才算可用；只出現在狀態修飾（`is-*`、`has-*`）的 class 不檢查。共用的 class 放進 `style.css` 或 `src/shared/*.css` 並由用到的元件自己 import。`package.json` 的 `prebuild` 會依序執行 `check:dialogs` 與 `check:styles`，任一項失敗就停止 `npm run build`。

建置桌面前端後，執行 `runtime\comfy-env\Scripts\python.exe scripts/test-desktop-modal-exits.py`。[桌面彈窗測試](../../scripts/test-desktop-modal-exits.py)使用隔離 Edge 與模擬 API，驗證確認框退場、取消焦點、刪除去重，以及快照和遮罩失敗後重試與成功交回結果。操作路徑依現行介面：刪除角色從角色檔案的「更多操作」（⋯）選單進入，以 Esc 取消後確認焦點回到 ⋯ 按鈕；有待刪除的產出時，篩選列右側就會出現「清空待刪除」；「建立新快照」取第一顆（快照清單為空時空狀態裡也有一顆）。

[首頁背景測試](../../scripts/test-desktop-lobby-background.py)也會在完整動態下逐幀檢查遮罩、Esc、取消和套用四條退場路徑，並重開同一個錯誤詳情視窗，確認重複關閉只觸發一次原生關閉事件。

背景選圖的退場測試另開啟完整動態，逐格檢查點遮罩、Esc、取消和套用成功時，彈窗在移除前出現收攏及淡出的中間畫面。

桌面背景測試也會逐一對照預覽與實際大廳的品牌、標題、首尾卡片位置及縮放比例。工作室選圖另驗證單選、跨來源多選、原圖失效時整批重試，以及不同視窗下的縮圖大小與確認區邊界。取消流程涵蓋點視窗內空白處繼續選圖、點遮罩返回設定及保留原背景。

- [test-desktop-roster-filters.py](../../scripts/test-desktop-roster-filters.py) 用模擬角色資料驗證立繪固定寬度、兩側漸淡、停留捲動與移開停止、首尾循環、拖曳、檔案往返、單行作品列、複合條件與展開動畫。先建置 `desktop/ui`，再執行 `runtime\comfy-env\Scripts\python.exe scripts/test-desktop-roster-filters.py`。

- [首頁背景測試](../../scripts/test-desktop-lobby-background.py) 使用獨立的 headless Edge 瀏覽器資料驗證選圖、重新載入、跨頁同步、試播、只看背景時繼續換圖及子頁暫停。版面測試涵蓋橫向與直向視窗，檢查設定目錄的鍵盤切換、按鈕兩端的點擊區與斜邊預覽輪廓。先在 `desktop/ui` 執行 `npm run build`，再以 `runtime\comfy-env\Scripts\python.exe scripts/test-desktop-lobby-background.py` 執行。材質測試核對舊設定相容、跨分頁更新及圖片與卡色的同步淡換。另以多色圖測試兩個開關的四種組合，從卡面截圖像素確認取色的可見效果。滑鼠拖曳兩支材質滑桿時檢查預覽與大廳的顏色和透明度，放開後核對跨分頁、重載與重設。懸停測試檢查切換目標及移出後所有卡片的不透明度。可將 `STUDIO_BACKGROUND_DIST` 設為 `Windows版/web` 以測試已發布的檔案。

- [test-desktop-character-outfits.py](../../scripts/test-desktop-character-outfits.py) 使用隔離角色與 headless Edge 驗證舊角色新增造型、必填欄位、移除及復原、重新載入與換裝後帶入手動配方，也檢查生成視窗的取消、套用與多人造型。先建置桌面，再以工作站 Python 執行。

- [test-desktop-game-name.py](../../scripts/test-desktop-game-name.py) 用模擬角色資料與 headless Edge 驗證「AI 填寫」的作品名稱欄位，涵蓋輸入新名稱、建議清單收合及滑鼠與鍵盤選取。先在 `desktop/ui` 執行 `npm run build`，再從專案根目錄以 `runtime\comfy-env\Scripts\python.exe scripts/test-desktop-game-name.py` 執行。
- [test-catalog-sync.py](../../scripts/test-catalog-sync.py) 在暫存資料庫驗證桌面跨分頁同步、外部 SQLite 寫入反映到角色清單、刪除、對話改名，以及工作流、LoRA 與作品目錄更新與檔案替換。預設讀 `desktop/ui/dist`，`--packaged` 改用 `Windows版/web`；`--native` 以隔離桌面視窗驗證標題列按鈕、F11 往返與原生 WebView2 分頁。[跨頁驗收](catalog-sync.md)
- [test-workflow-loras.py](../../scripts/test-workflow-loras.py) 不需資料庫，檢查 API 與 canvas 工作流移除 LoRA 後的接線、多 LoRA 節點的關閉與無法接回時的拒絕。[check-desktop.py](../../scripts/check-desktop.py) 另驗證 `workflowStripLoras` 存成新版本且原檔不變。
- [test-workflow-nag.py](../../scripts/test-workflow-nag.py) 用暫存工作區與記憶體資料庫驗證 API 圖和畫布在沒有 NAG 外掛時的預覽、匯出副本、助手讀取、另存與執行接線，涵蓋多段採樣、共用文字編碼、Guider、斷線及循環。測試不送出生成任務。
- [check-dataset.py](../../scripts/check-dataset.py)、[check-image-deletion.py](../../scripts/check-image-deletion.py)、[check-desktop.py](../../scripts/check-desktop.py) 使用測試資料庫／暫存工作區，驗證快照、刪圖清理與桌面資料寫入。[check-character-assist.py](../../scripts/check-character-assist.py) 以記憶體資料庫與模擬助手檢查角色的 AI 填寫、試產各輪排程（seed 沿用、表單身材描述）、原作圖存成訓練素材與去重、疑點比對結果寫回與失敗紀錄。[check-image-move.py](../../scripts/check-image-move.py) 以暫存工作區檢查訓練素材移到其他角色或來源後的檔案位置、Trigger 替換、立繪與舊檔清理，以及各種拒絕情況。
- [桌面效能與大量圖片驗證](desktop-performance.md)整理 500／5,000 張圖的可重現量測、跨頁衝突、模型快取，以及已無成品的舊生成歷史如何盤點與核對。
- [check-workflows.py](../../scripts/check-workflows.py) 把範例 canvas 匯入已安裝的 ComfyUI 前端，檢查序列化結果。
- [test-generation-check.py](../../scripts/test-generation-check.py) 比對前端與後端的生成前檢查：手寫案例、所有模型與輸入組合下兩邊結果一致，以及實際排程只接受沒有問題的請求。需要 `desktop/ui/node_modules`。[模型能力表與生成前檢查](../03-generation/generation-capabilities.md)
- [test-assistant-chat.py](../../scripts/test-assistant-chat.py) 以替換掉供應商呼叫的方式驗證助手後端：送出的資料、查詢、複核、委託，以及模型能力與用途的附帶、數值超出範圍時重出一次、第二次查詢改為作答、方案指定的來源圖與用途的驗證。
- [test-generation-intents.py](../../scripts/test-generation-intents.py) 也驗證送給助手的模型與用途，以及助手指定來源圖、調整重繪幅度、缺圖時改回文生圖、略過不合規 LoRA 建議的套用結果。它在暫存工作區操作新對話的「這次要做」摘要與「這次要做什麼」視窗，驗證各用途套用後的生成方式與重繪幅度起始值、摘要列的內容、輸入框的例句輪播，方案卡的用途與保真度，只支援文生圖的模型退到近似，以及在視窗選「重現原圖」不經過助手直接排入（原種子與換一個種子，連按只排一張）。設 `STUDIO_INTENTS_SCREENSHOTS` 可保留截圖。
- [test-generation-loras.py](../../scripts/test-generation-loras.py) 在暫存工作區帶入一張用了三個 LoRA 的參考作品（一個已登錄給 Anima、一個已下載但屬於別的基礎模型、一個沒有安裝），驗證帶入時停用不能用的兩個並說明數量、手動配方把重新打開的那個列為問題並可一鍵停用，以及重現原圖只帶可用的 LoRA 排入。[模型能力表與生成前檢查](../03-generation/generation-capabilities.md)
- [test-checkpoint-models.py](../../scripts/test-checkpoint-models.py) 以合成的檔頭驗證家族判斷，在暫存工作區排入已下載的模型的文生圖、圖生圖與局部重繪並核對 worker 組出的節點圖（含 LoRA 與 CLIP 跳過層數），驗證別的架構的 LoRA 被拒絕、家族未知的放行；介面部分驗證模型清單、LoRA 挑選的家族篩選、帶入時選用已安裝的模型、參考資源的家族標示，以及舊的對話與配方仍能載入。不呼叫 ComfyUI。[已下載的模型與模型家族](../03-generation/checkpoint-models.md)
- [test-reference-downloads.py](../../scripts/test-reference-downloads.py) 以本機的慢速假來源驗證下載紀錄：進度前進、成功後的登錄、雜湊不符與來源錯誤、取消、同一檔案不重複下載、過期紀錄的整理、需要授權時不留紀錄、發布檔的關聯，以及紀錄裡沒有金鑰或下載網址；介面部分驗證參考資源列的進度在離開、返回與重新載入後仍在，完成後自動變成已安裝，任務監控的下載區可取消與清除。不連外部網路。[下載進度與下載紀錄](../04-assets-and-refs/download-tasks.md)
- [test-generation-roles.py](../../scripts/test-generation-roles.py) 在暫存工作區操作手動配方、方案卡、摘要列與「這次要做什麼」視窗，驗證還不能生成的原因與一鍵修正、圖片是送進生成或只給助手看的標示，以及沒有選角色時用來源圖也能排入。設 `STUDIO_ROLES_SCREENSHOTS` 為輸出目錄可保留截圖。[模型能力表與生成前檢查](../03-generation/generation-capabilities.md)
- [test-generation-inputs.py](../../scripts/test-generation-inputs.py) 在暫存工作區以真實後端模組驗證生成輸入檢查：缺圖、未畫遮罩、超出範圍、未知的生成方式與 LoRA、找不到的圖與工作流都回報具體訊息，一輪多張時指出是第幾張；前端在排入前擋下，手動配方連按只排入一輪，以及帶入低 denoise 的參考作品時從文生圖開始。預設讀 `desktop/ui/dist`，`--packaged` 改用 `Windows版/web`。
- [test-desktop-collaboration.py](../../scripts/test-desktop-collaboration.py) 與 [test-desktop-asset-thumbnails.py](../../scripts/test-desktop-asset-thumbnails.py) 以 headless Edge 開啟已建置的 `desktop/ui/dist`，用攔截的假資料驗證協作對話、標記、素材縮圖、挑片範圍（全部、只看保留、單批、直接開網址）、挑片列延遲載入及四個入口轉場，需先在 `desktop/ui` 執行 `npm run build`；[test-assistant-chat.py](../../scripts/test-assistant-chat.py) 以暫存目錄與記憶體資料庫檢查助手查詢、回覆與批次提交。三者都用 `runtime\comfy-env\Scripts\python.exe` 執行。
- [smoke-studio.py](../../scripts/smoke-studio.py) 對實際 HTTP 服務建立測試專案；[smoke-generation.py](../../scripts/smoke-generation.py) 真的送 ComfyUI 工作並把產物存到 `workspace/validation`；[verify-iteration.py](../../scripts/verify-iteration.py) 依指定報告驗證持久資料、雜湊、匯出與比較。
- Studio 與 ComfyUI 的程序日誌分別是 `runtime/studio.log` 和 `runtime/comfy-server.log`。若只有一筆任務出錯，先依該 job 的 `data.log` 查其 `console.log`；兩種日誌的範圍不同。 [服務管理](../../scripts/studio-service.py) · [ComfyUI 管理](../../scripts/comfy-service.py)
- 圖片標記的色盤回歸測試會檢查四種視窗寬度的控制項邊界與漸層像素，並驗證滴管游標、取色及儲存的 PNG 筆色。要保留測試截圖，可將 `STUDIO_PALETTE_SCREENSHOTS` 設為輸出目錄後執行 `scripts/test-desktop-collaboration.py`。

桌面建置同時產生正式入口和原型預覽，各工作區按需載入。封裝素材測試會沿兩個入口檢查 JavaScript 相依檔，確認示範角色、LoRA 及預覽助手詞庫僅出現在原型入口。[封裝素材測試](../../scripts/test-desktop-asset-thumbnails.py)

更新封裝時需一起發布兩個 HTML 及其引用的 assets。搬移回歸用 `scripts/check-image-move.py`，快照並行寫入與清理保護用 `scripts/check-dataset.py`。兩種 K2 來源的驗證與同名檔保護可執行 [check-k2-download.py](../../scripts/check-k2-download.py)，使用合成權重與模擬下載。

## 量測目錄與實機出圖

從 `backend` 執行 `go test -count=1 -v ./...`。安裝工作站 Python 的機器會用臨時 SQLite 及本機 HTTP 服務建立 100 個角色、9,900 張合成圖片。測試量測完整清單及 11 次單筆變更，也驗證跨角色搬移、刪除、交易回復、過期游標、寫入衝突與 Python 程序中斷後的恢復。

PowerShell 設定 `$env:STUDIO_TEST_BROWSER='1'` 可加入封裝桌面實測，量測外部資料庫寫入到桌面角色畫面更新的時間。預設讀 `Windows版/web`。發行前可同時設定 `$env:STUDIO_TEST_DIST='1'`，改測 `desktop/ui/dist` 搭配測試服務，不需切換正式入口。設定 `$env:STUDIO_TEST_GPU='1'` 另從測試服務的 HTTP 排程入口送出兩張 Anima 512×512、8 步、不同 seed 的測試圖，計時包含 Go 領取任務、worker、ComfyUI、成品登錄及 HTTP 取圖驗證。測試使用本機已安裝的模型及 GPU，工作站的正式角色目錄維持獨立。使用完選項可用 `Remove-Item Env:STUDIO_TEST_BROWSER, Env:STUDIO_TEST_DIST, Env:STUDIO_TEST_GPU, Env:STUDIO_TEST_HISTORY -ErrorAction SilentlyContinue` 清除本次 PowerShell 設定。[整合測試](../../backend/catalog_integration_test.go) · [量測腳本](../../scripts/check-catalog-performance.py)
