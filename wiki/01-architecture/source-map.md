---
category: 01-architecture
summary: 依問題定位前後端、腳本與設定檔
keywords: [原始碼, 前端, 後端, 腳本, 設定檔]
---

# 原始碼導覽

可由功能頁追到對應的檔案，也可從這份清單反查模組位置。此處列工作站自行維護的程式、設定、腳本和內建工作圖。下載的上游原始碼、套件、編譯輸出、模型權重與個人工作區資料不屬於此目錄。範例資料和帳戶內容均不收錄。

| 要查的問題 | 建議起點 |
| --- | --- |
| 頁面怎麼到另一頁、為何讀到這個角色？ | 先看 `subRoute.ts`（`travel()` 與回到來源）、`handoff.ts`、對應 View 與 `catalog.ts`。 |
| 直接開某個功能時畫面少了樣式？ | 在 `desktop/ui` 執行 `npm run check:styles`，把跨功能共用的 class 移到 `style.css` 或 `src/shared/*.css`。 |
| 啟動畫面卡住、頂列出現斷線提示？ | 啟動畫面在 `index.html` 與 `main.ts`，進度來自 `catalog.ts` 的 `initialize()`；執行中斷線看 `data/connection.ts` 與 `catalogSync.ts` 的 `monitorCatalog`。 |
| 列表上的狀態或圖與任務不同？ | 比對 `production.ts`、`catalog.ts`、`main.go` 與 `worker.py`。 |
| 匯入後的工作流、外部圖或 LoRA 為何找不到？ | 查 `artwork_metadata.py`、`reference_resources.py`、`desktop_workflow.py` 與 `configs/`，確認是資料庫 ID、作品相對檔名或模型相對路徑。 |
| 執行檔與修改後的 Vue 畫面對不上？ | 兩支建置腳本都把 `desktop/ui/dist` 發行到 `Windows版/web`；核對 `desktop/build.ps1` 或 `scripts/build-studio.ps1` 是否在修改後重新執行。 |
| 轉場太快、太慢或想關掉動畫？ | 桌面節奏與共用寫法在 `motion.ts`，動態效果設定在 `useSettings.ts`，大廳入口轉場在 `App.vue`；說明見[轉場與動態效果](../02-interfaces/motion.md)。 |

## 專案根目錄

[.gitignore](../../.gitignore)、[Start.cmd](../../Start.cmd)、[Stop.cmd](../../Stop.cmd)。

## `backend/`

Go HTTP 與 Python 目錄、執行器、工作流和媒體處理。 圖片的永久刪除與歷史連動分別見 [image_deletion.py](../../backend/image_deletion.py) 和 [image_history.py](../../backend/image_history.py)。

[artwork_groups.py](../../backend/artwork_groups.py)、[artwork_metadata.py](../../backend/artwork_metadata.py)、[artworks.go](../../backend/artworks.go)、[generation_check.py](../../backend/generation_check.py)（生成前檢查的規則與訊息）、[desktop_api.py](../../backend/desktop_api.py)、[desktop_assistant.py](../../backend/desktop_assistant.py)、[assistant_context.py](../../backend/assistant_context.py)、[assistant_evidence.py](../../backend/assistant_evidence.py)、[desktop_workflow.py](../../backend/desktop_workflow.py)、[workflow_loras.py](../../backend/workflow_loras.py)（存工作流時移除選取的 LoRA）、[gallery_picker.py](../../backend/gallery_picker.py)、[go.mod](../../backend/go.mod)、[go.sum](../../backend/go.sum)、[image_deletion.py](../../backend/image_deletion.py)、[image_move.py](../../backend/image_move.py)、[main.go](../../backend/main.go)、[逐筆同步](../../backend/catalog.go)、[Python 程序重用](../../backend/python_bridge.go)、[reference_download.py](../../backend/reference_download.py)、[reference_gallery.py](../../backend/reference_gallery.py)、[reference_resources.py](../../backend/reference_resources.py)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)。

## `configs/`

模型與 Python 環境設定；檔案用途見[操作頁](../06-operations/operations.md)。

[reference-galleries](../../configs/reference-galleries)、[anima-base-v1.json](../../configs/anima-base-v1.json)、[disabled-guidance.json](../../configs/disabled-guidance.json)（ComfyUI 停用與工作流略過的節點）、[generation-capabilities.json](../../configs/generation-capabilities.json)（各模型支援的生成方式、輸入與數值範圍）、[comfy-env.constraints.txt](../../configs/comfy-env.constraints.txt)、[generation-models.json](../../configs/generation-models.json)、[krea-loras.json](../../configs/krea-loras.json)、[models.json](../../configs/models.json)、[official-loras.json](../../configs/official-loras.json)、[paths.yaml](../../configs/paths.yaml)、[tagger.json](../../configs/tagger.json)、[upscale-models.json](../../configs/upscale-models.json)、[trainer-env.constraints.txt](../../configs/trainer-env.constraints.txt)。

## `desktop/`

[build.ps1](../../desktop/build.ps1)。

## `desktop/host/`

原生分頁、視窗框架、WebView2 及發布。

[BootSplash.cs](../../desktop/host/BootSplash.cs)（外殼的啟動畫面）、[navigation.js](../../desktop/host/navigation.js)、[Program.cs](../../desktop/host/Program.cs)、[Studio.csproj](../../desktop/host/Studio.csproj)、[WindowChrome.cs](../../desktop/host/WindowChrome.cs)。

## `desktop/ui/`

[index.html](../../desktop/ui/index.html)（含不依賴 Vue 的啟動載入畫面 `#boot`）、[package-lock.json](../../desktop/ui/package-lock.json)、[package.json](../../desktop/ui/package.json)、[tsconfig.json](../../desktop/ui/tsconfig.json)、[vite.config.ts](../../desktop/ui/vite.config.ts)（開發伺服器另以中介層回應預覽用的圖庫假資料）、[mock/galleries.ts](../../desktop/ui/mock/galleries.ts)（動作與服飾圖庫的示意目錄與 SVG 圖，只在 `npm run dev` 使用）。

## `desktop/ui/scripts/`

彈窗與樣式的靜態檢查由 `npm run build` 的 `prebuild` 依序執行。另可手動執行 [check-image-similarity.mjs](../../desktop/ui/scripts/check-image-similarity.mjs) 比對快照的相似度檢查結果。

[check-dialogs.mjs](../../desktop/ui/scripts/check-dialogs.mjs)（`npm run check:dialogs`，找出繞過共用關閉流程的彈窗寫法）、[check-styles.mjs](../../desktop/ui/scripts/check-styles.mjs)（`npm run check:styles`，找出用了只定義在別的功能裡的 class）。

## `desktop/ui/src/`

Vue 啟動、共用樣式、根視圖與型別。

[App.vue](../../desktop/ui/src/App.vue)、[env.d.ts](../../desktop/ui/src/env.d.ts)、[main.ts](../../desktop/ui/src/main.ts)（推進啟動畫面的步驟與重新連線，載入完成後掛載 App）、[style.css](../../desktop/ui/src/style.css)。

## `desktop/ui/src/components/`

[AccentPicker.vue](../../desktop/ui/src/components/AccentPicker.vue)、[ConnectionBanner.vue](../../desktop/ui/src/components/ConnectionBanner.vue)（執行中斷線時頂列下方的提示與「立即重試」）、[ErrorDetails.vue](../../desktop/ui/src/components/ErrorDetails.vue)、[FeatureArt.vue](../../desktop/ui/src/components/FeatureArt.vue)、[FeatureCard.vue](../../desktop/ui/src/components/FeatureCard.vue)、[GeminiHandoff.vue](../../desktop/ui/src/components/GeminiHandoff.vue)（交給 Gemini 精修）、[ImageAnnotationEditor.vue](../../desktop/ui/src/components/ImageAnnotationEditor.vue)、[ImageContextMenu.vue](../../desktop/ui/src/components/ImageContextMenu.vue)、[ImagePreview.vue](../../desktop/ui/src/components/ImagePreview.vue)、[LobbyView.vue](../../desktop/ui/src/components/LobbyView.vue)、[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[SettingsPanel.vue](../../desktop/ui/src/components/SettingsPanel.vue)、[TaskToasts.vue](../../desktop/ui/src/components/TaskToasts.vue)（右下角任務完成通知）、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)（子頁頂列：返回、切換工作區、任務捷徑）。

## `desktop/ui/src/components/assets/`

[AssetConfirm.vue](../../desktop/ui/src/components/assets/AssetConfirm.vue)、[AssetDetailsPanel.vue](../../desktop/ui/src/components/assets/AssetDetailsPanel.vue)、[AssetImportDialog.vue](../../desktop/ui/src/components/assets/AssetImportDialog.vue)、[AssetMoveDialog.vue](../../desktop/ui/src/components/assets/AssetMoveDialog.vue)、[AssetThumbnail.vue](../../desktop/ui/src/components/assets/AssetThumbnail.vue)、[CharacterPicker.vue](../../desktop/ui/src/components/assets/CharacterPicker.vue)、[CharacterSwitch.vue](../../desktop/ui/src/components/assets/CharacterSwitch.vue)、[CullMode.vue](../../desktop/ui/src/components/assets/CullMode.vue)、[OutputsView.vue](../../desktop/ui/src/components/assets/OutputsView.vue)、[TrainingAssets.vue](../../desktop/ui/src/components/assets/TrainingAssets.vue)、[AssetPreview.vue](../../desktop/ui/src/components/assets/AssetPreview.vue)、[MarkStatus.vue](../../desktop/ui/src/components/assets/MarkStatus.vue)。

## `desktop/ui/src/components/characters/`

[CharacterAutofill.vue](../../desktop/ui/src/components/characters/CharacterAutofill.vue)（AI 填寫角色資料）、[CharacterTestTab.vue](../../desktop/ui/src/components/characters/CharacterTestTab.vue)（試產對照分頁）、[promptDiff.ts](../../desktop/ui/src/components/characters/promptDiff.ts)（修改建議的差異比對）、[AssistantOptions.vue](../../desktop/ui/src/components/characters/AssistantOptions.vue)（助手、模型與推理強度選項）、[CharacterConfirm.vue](../../desktop/ui/src/components/characters/CharacterConfirm.vue)、[CharacterFile.vue](../../desktop/ui/src/components/characters/CharacterFile.vue)、[CharacterLoraStack.vue](../../desktop/ui/src/components/characters/CharacterLoraStack.vue)、[CharacterRoster.vue](../../desktop/ui/src/components/characters/CharacterRoster.vue)、[useRosterRail.ts](../../desktop/ui/src/components/characters/useRosterRail.ts)（立繪條尺寸與循環操作）、[CharacterWorks.vue](../../desktop/ui/src/components/characters/CharacterWorks.vue)、[PortraitFramer.vue](../../desktop/ui/src/components/characters/PortraitFramer.vue)（選擇立繪顯示範圍）、[SlantText.vue](../../desktop/ui/src/components/characters/SlantText.vue)（沿斜邊排字的多行文字框）、[shared.ts](../../desktop/ui/src/components/characters/shared.ts)。

## `desktop/ui/src/components/generate/`

[AssistantMarkdown.vue](../../desktop/ui/src/components/generate/AssistantMarkdown.vue)、[assistantChoices.ts](../../desktop/ui/src/components/generate/assistantChoices.ts)（各助手的模型與推理強度選項）、[flip.ts](../../desktop/ui/src/components/generate/flip.ts)、[GenAiStudio.vue](../../desktop/ui/src/components/generate/GenAiStudio.vue)、[GenAssistantPick.vue](../../desktop/ui/src/components/generate/GenAssistantPick.vue)、[GenAssistantSetup.vue](../../desktop/ui/src/components/generate/GenAssistantSetup.vue)、[GenBuilder.vue](../../desktop/ui/src/components/generate/GenBuilder.vue)、[GenCharacterPicker.vue](../../desktop/ui/src/components/generate/GenCharacterPicker.vue)、[GenComposer.vue](../../desktop/ui/src/components/generate/GenComposer.vue)、[GenFailure.vue](../../desktop/ui/src/components/generate/GenFailure.vue)、[GenImagePicker.vue](../../desktop/ui/src/components/generate/GenImagePicker.vue)、[GenLightbox.vue](../../desktop/ui/src/components/generate/GenLightbox.vue)、[GenLoraPicker.vue](../../desktop/ui/src/components/generate/GenLoraPicker.vue)、[GenManual.vue](../../desktop/ui/src/components/generate/GenManual.vue)、[GenMessageAttachments.vue](../../desktop/ui/src/components/generate/GenMessageAttachments.vue)、[GenNewChat.vue](../../desktop/ui/src/components/generate/GenNewChat.vue)、[GenProgress.vue](../../desktop/ui/src/components/generate/GenProgress.vue)、[GenProposal.vue](../../desktop/ui/src/components/generate/GenProposal.vue)、[GenRecipeSide.vue](../../desktop/ui/src/components/generate/GenRecipeSide.vue)、[GenRemixTools.vue](../../desktop/ui/src/components/generate/GenRemixTools.vue)（參考圖改編預設與換角視窗）、[GenRound.vue](../../desktop/ui/src/components/generate/GenRound.vue)、[GenSelect.vue](../../desktop/ui/src/components/generate/GenSelect.vue)、[GenSessions.vue](../../desktop/ui/src/components/generate/GenSessions.vue)、[GenSummaryLine.vue](../../desktop/ui/src/components/generate/GenSummaryLine.vue)（輸入框下方與對話頂部的「這次要做」摘要）、[GenSlider.vue](../../desktop/ui/src/components/generate/GenSlider.vue)、[GenSlot.vue](../../desktop/ui/src/components/generate/GenSlot.vue)、[GenTaskDialog.vue](../../desktop/ui/src/components/generate/GenTaskDialog.vue)、[GenThread.vue](../../desktop/ui/src/components/generate/GenThread.vue)、[genUi.ts](../../desktop/ui/src/components/generate/genUi.ts)、[MaskEditor.vue](../../desktop/ui/src/components/generate/MaskEditor.vue)、[menu.ts](../../desktop/ui/src/components/generate/menu.ts)、[taskIcons.ts](../../desktop/ui/src/components/generate/taskIcons.ts)、[unsent.ts](../../desktop/ui/src/components/generate/unsent.ts)（依對話保存還沒送出的輸入文字，只在記憶體）。

## `desktop/ui/src/components/jobs/`

[format.ts](../../desktop/ui/src/components/jobs/format.ts)、[HistoryPanel.vue](../../desktop/ui/src/components/jobs/HistoryPanel.vue)、[HwWindow.vue](../../desktop/ui/src/components/jobs/HwWindow.vue)、[JobIcon.vue](../../desktop/ui/src/components/jobs/JobIcon.vue)、[JobRow.vue](../../desktop/ui/src/components/jobs/JobRow.vue)、[NodeGraph.vue](../../desktop/ui/src/components/jobs/NodeGraph.vue)。

## `desktop/ui/src/components/lora/`

[LoraCard.vue](../../desktop/ui/src/components/lora/LoraCard.vue)、[LoraDetail.vue](../../desktop/ui/src/components/lora/LoraDetail.vue)、[LoraLibrary.vue](../../desktop/ui/src/components/lora/LoraLibrary.vue)、[SnapshotBuilder.vue](../../desktop/ui/src/components/lora/SnapshotBuilder.vue)、[SnapshotRecovery.vue](../../desktop/ui/src/components/lora/SnapshotRecovery.vue)、[TrainBench.vue](../../desktop/ui/src/components/lora/TrainBench.vue)。

## `desktop/ui/src/components/refs/`

[AddArtwork.vue](../../desktop/ui/src/components/refs/AddArtwork.vue)、[art.ts](../../desktop/ui/src/components/refs/art.ts)、[MiniGraph.vue](../../desktop/ui/src/components/refs/MiniGraph.vue)、[RefDetail.vue](../../desktop/ui/src/components/refs/RefDetail.vue)、[RefResource.vue](../../desktop/ui/src/components/refs/RefResource.vue)、[RefWall.vue](../../desktop/ui/src/components/refs/RefWall.vue)、[wallRows.ts](../../desktop/ui/src/components/refs/wallRows.ts)、[WorkflowMenu.vue](../../desktop/ui/src/components/refs/WorkflowMenu.vue)。

## `desktop/ui/src/components/workflows/`

[WflCard.vue](../../desktop/ui/src/components/workflows/WflCard.vue)、[WflConfirm.vue](../../desktop/ui/src/components/workflows/WflConfirm.vue)、[WflCover.vue](../../desktop/ui/src/components/workflows/WflCover.vue)、[WflDetail.vue](../../desktop/ui/src/components/workflows/WflDetail.vue)、[WflImport.vue](../../desktop/ui/src/components/workflows/WflImport.vue)、[WflLibrary.vue](../../desktop/ui/src/components/workflows/WflLibrary.vue)、[WflLoraChoice.vue](../../desktop/ui/src/components/workflows/WflLoraChoice.vue)（另存或另存新版本時勾選要保留的 LoRA）。

## `desktop/ui/src/composables/`

[color.ts](../../desktop/ui/src/composables/color.ts)、[motion.ts](../../desktop/ui/src/composables/motion.ts)、[escape.ts](../../desktop/ui/src/composables/escape.ts)（Esc 的讓出順序：`escapeOwnedByOverlay()`、`escapeInField()`、`leaveFieldOnEscape()`，以及給確認框判斷的 `escapeHeld()`）、[lobbyPresentation.ts](../../desktop/ui/src/composables/lobbyPresentation.ts)（首頁只看背景的收起與展開轉場）、[popover.ts](../../desktop/ui/src/composables/popover.ts)、[subRoute.ts](../../desktop/ui/src/composables/subRoute.ts)（子頁路由、`subBar`，以及跨工作區跳轉的 `travel()`、`origin`、`returnToOrigin()`）、[usePersisted.ts](../../desktop/ui/src/composables/usePersisted.ts)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)、[useToast.ts](../../desktop/ui/src/composables/useToast.ts)（各功能頁底部的提示訊息與計時）、[usePreviewSource.ts](../../desktop/ui/src/composables/usePreviewSource.ts)。

## `desktop/ui/src/data/`

桌面資料形狀、實際 API 呼叫、讀取投影與跨頁傳遞；追查 UI 變化時也要看這層。

生成以 [generationState.ts](../../desktop/ui/src/data/generationState.ts) 保存狀態，[generationRecipe.ts](../../desktop/ui/src/data/generationRecipe.ts) 轉換配方，[generationQueue.ts](../../desktop/ui/src/data/generationQueue.ts) 負責排程與恢復。[sessionSync.ts](../../desktop/ui/src/data/sessionSync.ts) 監看對話，[studioChanges.ts](../../desktop/ui/src/data/studioChanges.ts) 依編輯鍵序列化寫入。[outputMarks.ts](../../desktop/ui/src/data/outputMarks.ts) 管理單張及批次挑片。

[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[taskNotify.ts](../../desktop/ui/src/data/taskNotify.ts)（任務完成偵測與通知）、[chatAttachment.ts](../../desktop/ui/src/data/chatAttachment.ts)、[chatGeneration.ts](../../desktop/ui/src/data/chatGeneration.ts)、[connection.ts](../../desktop/ui/src/data/connection.ts)（與本機工作站的連線狀態，斷線橫條與任務監控共用）、[displayImage.ts](../../desktop/ui/src/data/displayImage.ts)、[errorDetails.ts](../../desktop/ui/src/data/errorDetails.ts)、[features.ts](../../desktop/ui/src/data/features.ts)、[handoff.ts](../../desktop/ui/src/data/handoff.ts)、[jobGraph.ts](../../desktop/ui/src/data/jobGraph.ts)、[assetsStore.ts](../../desktop/ui/src/data/assetsStore.ts)、[charactersStore.ts](../../desktop/ui/src/data/charactersStore.ts)、[datasetsStore.ts](../../desktop/ui/src/data/datasetsStore.ts)、[generateStore.ts](../../desktop/ui/src/data/generateStore.ts)、[jobsStore.ts](../../desktop/ui/src/data/jobsStore.ts)、[lorasStore.ts](../../desktop/ui/src/data/lorasStore.ts)、[refsStore.ts](../../desktop/ui/src/data/refsStore.ts)、[workflowsStore.ts](../../desktop/ui/src/data/workflowsStore.ts)、[workflowLoras.ts](../../desktop/ui/src/data/workflowLoras.ts)、[production.ts](../../desktop/ui/src/data/production.ts)、[referenceDownloads.ts](../../desktop/ui/src/data/referenceDownloads.ts)、[referenceRemix.ts](../../desktop/ui/src/data/referenceRemix.ts)、[refGraph.ts](../../desktop/ui/src/data/refGraph.ts)、[workstation.ts](../../desktop/ui/src/data/workstation.ts)。

## `desktop/ui/src/i18n/`

[en.ts](../../desktop/ui/src/i18n/en.ts)、[index.ts](../../desktop/ui/src/i18n/index.ts)、[ja.ts](../../desktop/ui/src/i18n/ja.ts)、[locales.ts](../../desktop/ui/src/i18n/locales.ts)、[section.ts](../../desktop/ui/src/i18n/section.ts)、[types.ts](../../desktop/ui/src/i18n/types.ts)、[zh-CN.ts](../../desktop/ui/src/i18n/zh-CN.ts)、[zh-TW.ts](../../desktop/ui/src/i18n/zh-TW.ts)。

## `desktop/ui/src/i18n/sections/`

[characters.ts](../../desktop/ui/src/i18n/sections/characters.ts)、[connection.ts](../../desktop/ui/src/i18n/sections/connection.ts)（斷線橫條與連線指示）、[empty.ts](../../desktop/ui/src/i18n/sections/empty.ts)（各清單的空狀態）、[gallery.ts](../../desktop/ui/src/i18n/sections/gallery.ts)（動作一覽與服飾一覽）、[generate.ts](../../desktop/ui/src/i18n/sections/generate.ts)、[generateExtra.ts](../../desktop/ui/src/i18n/sections/generateExtra.ts)（方案卡、LoRA 建議、輪次、附件、手動配方、助手登入與資料層的錯誤訊息）、[generationIssues.ts](../../desktop/ui/src/i18n/sections/generationIssues.ts)（生成前檢查的訊息、生成方式與圖片格名稱）、[generationRoles.ts](../../desktop/ui/src/i18n/sections/generationRoles.ts)（圖片用途標示與一鍵修正）、[generationIntents.ts](../../desktop/ui/src/i18n/sections/generationIntents.ts)（用途、保真度、預設提示詞、重現原圖）、[genManualChecks.ts](../../desktop/ui/src/i18n/sections/genManualChecks.ts)、[generateSummary.ts](../../desktop/ui/src/i18n/sections/generateSummary.ts)（「這次要做」摘要與「這次要做什麼」視窗）、[downloads.ts](../../desktop/ui/src/i18n/sections/downloads.ts)（下載進度與下載紀錄）、[checkpointModels.ts](../../desktop/ui/src/i18n/sections/checkpointModels.ts)（已下載的模型與家族）、[nav.ts](../../desktop/ui/src/i18n/sections/nav.ts)（返回來源、切換工作區、任務捷徑、離開訓練工作台的確認）、[snapshot.ts](../../desktop/ui/src/i18n/sections/snapshot.ts)、[workflows.ts](../../desktop/ui/src/i18n/sections/workflows.ts)、[imageStatus.ts](../../desktop/ui/src/i18n/sections/imageStatus.ts)。

## `desktop/ui/src/shared/`

HTTP 傳輸、目錄同步通知、表單欄位比對、生成模型設定、主題捲軸與跨功能共用的樣式，由桌面各功能共用。`scrollbars.css` 由 `style.css` 匯入；其餘 `*.css` 由用到的元件自己 import，直接開任何一個功能時樣式都在。 [useGridWindow.ts](../../desktop/ui/src/shared/useGridWindow.ts) 提供可見列與捲動定位，[imageSimilarity.ts](../../desktop/ui/src/shared/imageSimilarity.ts) 比對快照的相近圖片。

[api.ts](../../desktop/ui/src/shared/api.ts)、[assetTiles.css](../../desktop/ui/src/shared/assetTiles.css)（素材與產出圖格 `.otile*`、來源標籤 `.ttile__source`）、[catalogSync.ts](../../desktop/ui/src/shared/catalogSync.ts)、[controls.css](../../desktop/ui/src/shared/controls.css)（`.gen-ibtn`、`.gen-input`／`.gen-area`、`.lform__check`）、[dropZone.css](../../desktop/ui/src/shared/dropZone.css)（拖放或選檔的區塊 `.dropzone*`，匯入工作流與新增參考共用）、[fieldDraft.ts](../../desktop/ui/src/shared/fieldDraft.ts)、[generationCapabilities.ts](../../desktop/ui/src/shared/generationCapabilities.ts)（讀取 `configs/generation-capabilities.json`，推導生成方式與圖片格）、[generationCheck.ts](../../desktop/ui/src/shared/generationCheck.ts)（生成前檢查，與後端 `generation_check.py` 逐條對應）、[generationModels.ts](../../desktop/ui/src/shared/generationModels.ts)（讀取 `configs/generation-models.json`）、[http.ts](../../desktop/ui/src/shared/http.ts)、[loraRows.css](../../desktop/ui/src/shared/loraRows.css)（LoRA 組合的列，`.gman__loras` 等）、[scrollbars.css](../../desktop/ui/src/shared/scrollbars.css)。

## `desktop/ui/src/shared/components/`

多個功能共用的下拉選單、篩選選單、空狀態、圖庫及大圖縮放元件。

[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)（清單的空狀態：標題、說明與下一步按鈕）、[FilterMenu.vue](../../desktop/ui/src/shared/components/FilterMenu.vue)（任務歷史、我的產出、LoRA 一覽、工作流庫與參考資源的篩選下拉）、[ImageZoomStage.vue](../../desktop/ui/src/shared/components/ImageZoomStage.vue)（大圖縮放與拖曳）、[RailArrow.vue](../../desktop/ui/src/shared/components/RailArrow.vue)（功能大廳與角色陣容的左右箭頭）、[ReferenceGallery.vue](../../desktop/ui/src/shared/components/ReferenceGallery.vue)（動作與服飾圖庫）、[UiSelect.vue](../../desktop/ui/src/shared/components/UiSelect.vue)（共用下拉選單，可輸入或單選，清單顯示在最上層）。

## `desktop/ui/src/views/`

[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)、[CharactersView.vue](../../desktop/ui/src/views/CharactersView.vue)、[GenerateView.vue](../../desktop/ui/src/views/GenerateView.vue)、[JobsView.vue](../../desktop/ui/src/views/JobsView.vue)、[LoraView.vue](../../desktop/ui/src/views/LoraView.vue)、[ReferencesView.vue](../../desktop/ui/src/views/ReferencesView.vue)、[WorkflowsView.vue](../../desktop/ui/src/views/WorkflowsView.vue)。

## `scripts/`

環境準備、啟停、建置、驗證與工作圖生成，執行效果見[操作頁](../06-operations/operations.md)。

[大量圖片量測](../../scripts/test-desktop-performance.py) · [模型驗證與載入測試](../../scripts/test-model-loading.py) · [舊生成歷史盤點](../../scripts/clean-image-history.py)

[build-studio.ps1](../../scripts/build-studio.ps1)、[check-character-assist.py](../../scripts/check-character-assist.py)、[check-dataset.py](../../scripts/check-dataset.py)、[build-reference-catalogs.py](../../scripts/build-reference-catalogs.py)、[check-reference-galleries.py](../../scripts/check-reference-galleries.py)、[check-desktop.py](../../scripts/check-desktop.py)、[check-image-deletion.py](../../scripts/check-image-deletion.py)、[check-image-move.py](../../scripts/check-image-move.py)、[check-workflows.py](../../scripts/check-workflows.py)、[comfy-service.py](../../scripts/comfy-service.py)、[doctor.ps1](../../scripts/doctor.ps1)、[download-models.ps1](../../scripts/download-models.ps1)、[gpu_lock.py](../../scripts/gpu_lock.py)、[install-generation-model.py](../../scripts/install-generation-model.py)、[setup.ps1](../../scripts/setup.ps1)、[smoke-generation.py](../../scripts/smoke-generation.py)、[smoke-studio.py](../../scripts/smoke-studio.py)、[start.ps1](../../scripts/start.ps1)、[stop.ps1](../../scripts/stop.ps1)、[studio-service.py](../../scripts/studio-service.py)、[test-assistant-chat.py](../../scripts/test-assistant-chat.py)、[test-desktop-asset-thumbnails.py](../../scripts/test-desktop-asset-thumbnails.py)、[test-desktop-collaboration.py](../../scripts/test-desktop-collaboration.py)、[test-workflow-loras.py](../../scripts/test-workflow-loras.py)、[test-workflow-nag.py](../../scripts/test-workflow-nag.py)、[verify-iteration.py](../../scripts/verify-iteration.py)、[workflow.py](../../scripts/workflow.py)。

## `skills/studio-character-project/agents/`

[openai.yaml](../../skills/studio-character-project/agents/openai.yaml)。

## `skills/studio-character-project/scripts/`

[project.py](../../skills/studio-character-project/scripts/project.py)。

## `skills/studio-character-project/`

[SKILL.md](../../skills/studio-character-project/SKILL.md)。

## `skills/studio-character-shot/agents/`

[openai.yaml](../../skills/studio-character-shot/agents/openai.yaml)。

## `skills/studio-character-shot/scripts/`

[shot.py](../../skills/studio-character-shot/scripts/shot.py)。

## `skills/studio-character-shot/`

[SKILL.md](../../skills/studio-character-shot/SKILL.md)。

## `workflows/`

成對的 ComfyUI API 圖與 canvas 圖。

[aniframe.api.json](../../workflows/aniframe.api.json)、[aniframe.workflow.json](../../workflows/aniframe.workflow.json)、[img2img.api.json](../../workflows/img2img.api.json)、[img2img.workflow.json](../../workflows/img2img.workflow.json)、[inpaint.api.json](../../workflows/inpaint.api.json)、[inpaint.workflow.json](../../workflows/inpaint.workflow.json)、[multi-lora.api.json](../../workflows/multi-lora.api.json)、[multi-lora.workflow.json](../../workflows/multi-lora.workflow.json)、[reference.api.json](../../workflows/reference.api.json)、[reference.workflow.json](../../workflows/reference.workflow.json)、[text.api.json](../../workflows/text.api.json)、[text.workflow.json](../../workflows/text.workflow.json)。

[catalog_sync.py](../../backend/catalog_sync.py) 管理版本與文件合併。[catalogSync.ts](../../desktop/ui/src/shared/catalogSync.ts) 提供跨分頁通知與斷線補查。[fieldDraft.ts](../../desktop/ui/src/shared/fieldDraft.ts) 比對表單欄位。[test-catalog-sync.py](../../scripts/test-catalog-sync.py) 以隔離資料庫驗證桌面介面與原生桌面分頁。

[catalog_schema.py](../../backend/catalog_schema.py) 負責共用遷移，[catalog.go](../../backend/catalog.go) 提供版本查詢及跨分頁取樣快取。[model_config.py](../../backend/model_config.py) 讀取模型設定，[lora_names.py](../../backend/lora_names.py) 區分檔案路徑與比對別名。桌面介面以 [api.ts](../../desktop/ui/src/shared/api.ts) 處理 HTTP 傳輸及讀檔，桌面標籤與權重名稱分別在 [tags.ts](../../desktop/ui/src/data/tags.ts) 和 [loraNames.ts](../../desktop/ui/src/data/loraNames.ts)。
