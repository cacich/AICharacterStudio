---
category: 06-operations
summary: 查已知限制與仍待確認的行為
keywords: [已知問題, 待確認, 限制, 量測]
---

# 已知問題與待確認事項

## 目錄與生成效能的量測範圍

目錄同步已支援逐筆更新。初次讀取或游標過期仍需載入完整範圍。可用隔離的 10,000 筆目錄測試比較回應大小、單筆異動耗時及外部寫入到畫面更新的延遲。前景視窗的心跳約每兩秒一次，背景瀏覽器可能延後排程。[跨頁同步](catalog-sync.md) · [重跑量測](operations.md)

實機出圖耗時受模型、步數、解析度、GPU 佇列及權重快取影響。附有從 HTTP 排程到取得可解碼成品的測試，供比較同一台工作站的結果。

## 交給 Gemini 的剪貼簿在 Windows 版是否可寫入

「交給 Gemini」用瀏覽器剪貼簿 API 複製 PNG 與提示詞。在開發用的預覽瀏覽器裡寫入被拒，已改為下載圖片、選取提示詞的退路；Windows 版的 WebView2 是否允許直接寫入，需要在 app 內實際按一次「複製」並貼到 Gemini 確認。若不允許，可考慮由桌面外殼提供原生剪貼簿。[交給 Gemini 精修](../03-generation/gemini-handoff.md)

## 生成成品沒有縮圖

上傳的角色圖與參考作品會建立最大 400 × 400 的縮圖，生成任務的成品目前沒有。工作流卡片、詳情主視覺與作品牆都直接載入原圖，4K PNG 第一次顯示約需 70 毫秒解碼。工作流詳情已改為點開前先解碼，以避免轉場掉格；作品很多時，作品牆仍會一次解碼多張原圖。需要決定是否在生成完成時建立較大尺寸的預覽圖，以及刪除、搬移時一併清理。[工作流管理](../03-generation/workflows.md) · [資料表與儲存](../01-architecture/storage.md)

## LoRA Manager 節點的移除結果

存工作流時移除 LoRA，對 LoRA Manager 節點是把 `loras` 清單中的項目設為停用，節點的文字欄位維持原樣。目前沒有實際的 LoRA Manager 工作流可驗證該節點執行時是否改依文字欄位重新載入權重。需要一份含 LoRA Manager 節點的參考作品，另存後在 ComfyUI 載入，確認被移除的權重沒有生效。[工作流管理](../03-generation/workflows.md)

## 移除網頁版後仍待確認的項目

[跨頁同步](catalog-sync.md)寫著「跨角色來源圖在送出前重驗歸屬」，但桌面選圖器裡找不到對應的檢查，這可能原本只是網頁版的行為。需要在桌面從另一個角色選來源圖、送出前改變該圖歸屬，確認後端是否拒絕；確認後修正或刪除這句。

版本比較矩陣隨網頁版移除，後端 `POST /api/evaluation` 與 `records(kind=evaluation)` 仍保留，但沒有介面會寫入。需要決定是否在桌面 LoRA 頁重做版本比較，或移除這個端點。[後端 API](../02-interfaces/api.md) · [LoRA 一覽](../05-training/loras.md)

## 介面排佈修正後仍待確認的項目

**首頁背景測試的兩個斷言**：[首頁背景測試](../../scripts/test-desktop-lobby-background.py)在「只看背景」時期待 `.bg-photo__wash` 隱藏，但它是以透明度 0 收起，Playwright 仍判定為可見；略過這個斷言後，「快轉 11 秒後幻燈片換圖」的斷言也不成立。在這批修改之前的已發布建置（`Windows版/web`）就會失敗。需要對照首頁背景的設計，決定是更新測試（改判透明度、調整快轉時間）還是修正幻燈片在只看背景時的換圖行為。[首頁只看背景](../02-interfaces/lobby-presentation.md) · [首頁背景](../02-interfaces/lobby-background.md)

**刪除 LoRA 被後端拒絕時的畫面**：仍在使用時的原因常駐在刪除鈕下方、可再按一次重試，目前只在程式層確認。需要以實際後端，讓一個 LoRA 被等待中的任務或角色預設組合使用後按刪除，確認訊息內容（含角色名稱）與重試結果。[LoRA 一覽](../05-training/loras.md)

**服務尚未啟動時的外殼啟動畫面**：外殼的啟動畫面只在本機服務已經執行的情況下實際跑過（前兩步直接完成）。「啟動本機服務」那一步的等待畫面與啟動失敗時的紅色步驟只用獨立的繪圖程式確認過外觀，需要在服務停止的狀態下開啟 Windows 版確認一次。[桌面設定、導覽與圖片檢視](../02-interfaces/settings.md)

**WebView2 外殼與實際斷線**：Esc 規則、切換工作區選單、啟動載入畫面、斷線橫條等介面修改只在 Edge（headless）與開發伺服器、`desktop/ui/dist` 驗證，斷線是以攔截請求模擬。需要在 Windows 版外殼內實際操作一次，並在執行中停掉 Studio 服務，確認啟動畫面的重新連線、斷線橫條出現與恢復的時間。[桌面設定、導覽與圖片檢視](../02-interfaces/settings.md) · [跨頁資料同步](catalog-sync.md)

**其他語言的版面**：簡體中文、英文、日文在 1024 與 1366 寬已用腳本檢查過各工作區沒有橫向溢出、頂列元素不互相擠壓、快照建立器的按鈕看得到（日文的「建立」按鈕較長，會換到取消鈕下一列）。空狀態、啟動畫面與斷線提示的文字還沒有逐頁用眼睛看過，需要切換語言確認沒有不自然的截斷或換行。圖片生成的新對話、手動配方、方案卡（被擋下與修正後）、輪次的快速調整、「這次要做」摘要與「這次要做什麼」視窗，已在三種語言、兩種寬度用腳本檢查沒有溢出。

**後端產生的文字只有繁體中文**：參考作品沒有命名的工作流，名稱是後端依節點結構產生的標籤（例如「N 段採樣 · 模型放大」，[artwork_groups.py](../../backend/artwork_groups.py) 的 `classify()`），會存進目錄並出現在「這次要做什麼」視窗的工作流選單與方案卡標題；後端回報的錯誤訊息與任務說明也是繁體中文。切到其他語言時這些文字不會跟著換。需要決定後端是否改回傳結構化資料（段數、放大方式）由前端依語言組字，以及已存進目錄的舊標籤要不要轉換。手動配方內建的三個範本名稱同樣是繁體中文。[參考資源](../04-assets-and-refs/references.md) · [模型能力表與生成前檢查](../03-generation/generation-capabilities.md)

**淺色主題紅字的對比**：直接以 `color: var(--bad)` 顯示的小字（例如角色檔案的欄位錯誤、工作流選單的危險項目）在淺色主題約 4.0～4.4:1，未達 4.5:1。需要決定是否新增專給文字用的 `--bad-text`，並找出所有直接用 `--bad` 當字色的地方。

**自訂工作流裡的提示詞擴寫節點沒有偵測**：Krea 2、MOSS Image 等模型的 ComfyUI 官方範本帶有「提示詞擴寫」的開關，開著時會用語言模型改寫送進去的提示詞，助手寫好的標籤、觸發詞可能被改掉。匯入這類範本當自訂工作流時，工作站目前不會偵測或提示。需要一份實際的範本 JSON 才能確認這類節點的型別名稱與開關欄位，再決定匯入時是提示、預設關閉，還是在方案卡標示。[工作流管理](../03-generation/workflows.md)

**生成流程的修改沒有實際跑過任務**：圖片生成重構期間，worker 查 Anima LoRA 的段落改成與排程共用同一個函式，圖生圖的來源圖在超過尺寸上限時會先縮小。這些有隔離環境的測試涵蓋排程端與圖片處理，但沒有實際送生成任務到 ComfyUI 執行。重繪幅度的兩個起始值（重設光影 0.4、替換角色 0.6）也沒有實測。需要在有足夠顯存的機器上各跑一張文生圖（帶一個 LoRA）與一張以原圖為底的圖生圖來確認。[圖片生成](../03-generation/generation.md)

**已下載模型的實機覆蓋範圍**：已在本機 ComfyUI 驗證 Krea 2 NVFP4 擴散權重搭配獨立文字編碼器、VAE 與 LoRA，從子資料夾載入並完成文生圖。Krea 2 的局部重繪、其他家族使用 CLIP 跳過層數與 LoRA 的串接、V-pred 與 SD 2.x 的採樣仍待實機驗證。另已從手動配方選一個 SDXL 系的已下載模型，不帶 LoRA 跑完一張文生圖（1024 × 1024、28 步），確認子資料夾裡的模型路徑可用、成品正常登錄。仍需以 SDXL 系模型搭配同家族 LoRA 跑一張文生圖，並跑一張局部重繪，核對生成結果與遮罩外區域。家族判斷已核對實際 SDXL 模型、SD 1.5 與 Anima LoRA；LyCORIS、diffusers 格式的 LoRA 與合併模型尚缺樣本。[已下載的模型與模型家族](../03-generation/checkpoint-models.md)

**下載紀錄的整理方式**：畫面發現有超過 60 秒沒更新的下載時，會自動請後端把它改記為失敗；「清除已結束」會連失敗與取消的紀錄一起刪掉。需要確認這兩個行為是否符合使用習慣，或失敗的紀錄應該保留到使用者自己處理。另外下載沒有在真正的服務、WebView2 外殼與實際的大檔案上測過，只用模擬的來源驗證。[下載進度與下載紀錄](../04-assets-and-refs/download-tasks.md)

**排程前的檢查仍比 worker 寬的地方**：重構前後的比對發現，少數格式錯誤的請求（例如第二階段的 `seed` 給 -1、`refinement` 給 `true`、`seed` 給非數字字串、`mode` 或 `baseModel` 給空字串）排程時會被接受，到 worker 才失敗。這些在重構前也一樣會失敗，不是回歸；需要決定是否在排程時就擋下。[模型能力表與生成前檢查](../03-generation/generation-capabilities.md)

**共用元件是否再合併**：生成頁的 `GenSelect` 與共用的 `UiSelect`、參考資源的 `refs/WorkflowMenu.vue` 與共用的 `FilterMenu.vue` 仍是兩套實作（`GenSelect` 掛在生成頁自己的浮層上）。需要決定是否合併，合併前要確認生成頁浮層與 Esc 的處理順序不受影響。[原始碼導覽](../01-architecture/source-map.md)

**仍寫死在元件裡的介面文字**：`GenComposer`、`MaskEditor`、`GeminiHandoff`、`ImageAnnotationEditor`、動作／服飾一覽，以及圖片生成的方案卡、輪次、對話串、手動配方、配方側欄、改編工具、選圖器、燈箱、助手設定與資料層的錯誤訊息都已搬進 i18n。下列元件仍有寫死的中文，切換語言時不會跟著換：`OutputViewer.vue`（符合視窗、原始大小、放大、上一張、下一張、標記、交給 Gemini）、`AnnotationColorPicker.vue`、`JobRow.vue`、`LoraDetail.vue`、`SnapshotRecovery.vue`、`OutputsView.vue`、`WflDetail.vue`；`ImageContextMenu.vue` 與 `SettingsPanel.vue` 各自帶一份四語對照表。需要決定是否全部搬進 `i18n/sections`。刻意維持中文的有：`GeminiHandoff` 送給 Gemini 的提示詞範本、送給助手的圖片標籤，以及 `GenThread.vue` 辨識「批量」「再試一次」的多語比對字樣。[介面用語](../02-interfaces/glossary.md)

**跨頁同步測試在短檔名的暫存路徑下會失敗**：[test-catalog-sync.py](../../scripts/test-catalog-sync.py) 一開始比對 `studio.WORK.parent == root`；`TEMP` 是 8.3 短檔名路徑（例如 `C:\Users\ABCDEF~1\...`）時，後端解析成長路徑，兩者不相等而中止。把 `TEMP`、`TMP` 設成長路徑後測試可完整通過。需要決定是否在測試裡先把暫存路徑解析成長路徑。[建置與驗證腳本](operations.md)

工作流與快照的清理條件、參考索引更新及助手提案確認，分別見[工作流](../03-generation/workflows.md)、[資料集快照](../05-training/datasets.md)、[參考資源](../04-assets-and-refs/references.md)與[AI 協作助手](../03-generation/assistants.md)。
