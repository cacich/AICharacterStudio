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

**其他語言的版面**：簡體中文、英文、日文在 1024 與 1366 寬已用腳本檢查過各工作區沒有橫向溢出、頂列元素不互相擠壓、快照建立器的按鈕看得到（日文的「建立」按鈕較長，會換到取消鈕下一列）。空狀態、啟動畫面與斷線提示的文字還沒有逐頁用眼睛看過，需要切換語言確認沒有不自然的截斷或換行。

**淺色主題紅字的對比**：直接以 `color: var(--bad)` 顯示的小字（例如角色檔案的欄位錯誤、工作流選單的危險項目）在淺色主題約 4.0～4.4:1，未達 4.5:1。需要決定是否新增專給文字用的 `--bad-text`，並找出所有直接用 `--bad` 當字色的地方。

**以原圖為底時來源圖不會縮放**：圖生圖與局部重繪直接以來源圖的原尺寸編碼（[workflow.py](../../scripts/workflow.py) 的 `VAEEncode`），配方的寬高不生效。選「以原圖為底修改」的預設時，參考作品會原樣放進來源圖；作品尺寸超過模型的尺寸上限時，生成會以那個尺寸進行，可能很慢、顯存不足或畫面崩壞。這條路徑沒有實際生成驗證過。需要決定是否在圖裡加上縮放到尺寸上限的節點，或在排入前擋下並提示。[圖片生成](../03-generation/generation.md)

**設定視窗推算生成方式的邏輯是複本**：工作內容設定視窗為了在按下確認前標出每張圖是「送進生成」還是「給助手看」，在 [GenTaskDialog.vue](../../desktop/ui/src/components/generate/GenTaskDialog.vue) 的 `plannedRecipe` 自己推算確認後的模型與生成方式，內容比照 `generateStore.ts` 的 `applySetup()` 與 `setWorkflow()`，但沒有共用程式。已知一種不一致：正式介面選用一個文生圖的 Anima 工作流、而目前是圖生圖或局部重繪時，視窗推算會留在原生成方式，實際套用後是文生圖，確認前的標示會錯。需要決定是否把這段推算搬進資料層共用。[圖片生成](../03-generation/generation.md)

**共用元件是否再合併**：生成頁的 `GenSelect` 與共用的 `UiSelect`、參考資源的 `refs/WorkflowMenu.vue` 與共用的 `FilterMenu.vue` 仍是兩套實作（`GenSelect` 掛在生成頁自己的浮層上）。需要決定是否合併，合併前要確認生成頁浮層與 Esc 的處理順序不受影響。[原始碼導覽](../01-architecture/source-map.md)

**仍寫死在元件裡的介面文字**：`GenComposer`、`MaskEditor`、`GeminiHandoff`、`ImageAnnotationEditor` 與動作／服飾一覽的文字已搬進 i18n，但下列元件仍有寫死的中文，切換語言時不會跟著換：`OutputViewer.vue`（符合視窗、原始大小、放大、上一張、下一張、標記、交給 Gemini）、`AnnotationColorPicker.vue`、`GenProposal.vue`（生成方案卡的多數標題與按鈕）、`GenManual.vue`、`GenRecipeSide.vue`、`GenRound.vue`、`GenThread.vue`、`GenRemixTools.vue`、`GenLightbox.vue`、`GenImagePicker.vue`、`GenAssistantSetup.vue`、`JobRow.vue`、`LoraDetail.vue`、`SnapshotRecovery.vue`、`OutputsView.vue`；`ImageContextMenu.vue` 與 `SettingsPanel.vue` 各自帶一份四語對照表。需要決定是否全部搬進 `i18n/sections`，其中 `GeminiHandoff` 送給 Gemini 的提示詞範本刻意維持中文。[介面用語](../02-interfaces/glossary.md)

**跨頁同步測試在短檔名的暫存路徑下會失敗**：[test-catalog-sync.py](../../scripts/test-catalog-sync.py) 一開始比對 `studio.WORK.parent == root`；`TEMP` 是 8.3 短檔名路徑（例如 `C:\Users\ABCDEF~1\...`）時，後端解析成長路徑，兩者不相等而中止。把 `TEMP`、`TMP` 設成長路徑後測試可完整通過。需要決定是否在測試裡先把暫存路徑解析成長路徑。[建置與驗證腳本](operations.md)

工作流與快照的清理條件、參考索引更新及助手提案確認，分別見[工作流](../03-generation/workflows.md)、[資料集快照](../05-training/datasets.md)、[參考資源](../04-assets-and-refs/references.md)與[AI 協作助手](../03-generation/assistants.md)。
