---
category: 01-architecture
summary: 依問題定位前後端、腳本與設定檔
keywords: [原始碼, 前端, 後端, 腳本, 設定檔]
---

# 原始碼導覽

可由功能頁追到對應的檔案，也可從這份清單反查模組位置。此處列工作站自行維護的程式、設定、腳本和內建工作圖。下載的上游原始碼、套件、編譯輸出、模型權重與個人工作區資料不屬於此目錄。範例資料和帳戶內容均不收錄。

| 要查的問題 | 建議起點 |
| --- | --- |
| 頁面怎麼到另一頁、為何讀到這個角色？ | 桌面先看 `subRoute.ts`、`handoff.ts`、對應 View 與 `catalog.ts`，網頁先看 `workspace.ts`、`store.ts`。 |
| 列表上的狀態或圖與任務不同？ | 比對 `production.ts`、`catalog.ts`、`main.go` 與 `worker.py`。 |
| 匯入後的工作流、外部圖或 LoRA 為何找不到？ | 查 `artwork_metadata.py`、`reference_resources.py`、`desktop_workflow.py` 與 `configs/`，確認是資料庫 ID、作品相對檔名或模型相對路徑。 |
| 執行檔與修改後的 Vue 畫面對不上？ | 分別核對 `desktop/build.ps1` 與 `scripts/build-studio.ps1` 的輸出目錄。 |
| 轉場太快、太慢或想關掉動畫？ | 桌面節奏與共用寫法在 `motion.ts`，動態效果設定在 `useSettings.ts`，大廳入口轉場在 `App.vue`；說明見[轉場與動態效果](../02-interfaces/motion.md)。 |

## 專案根目錄

[.gitignore](../../.gitignore)、[Start.cmd](../../Start.cmd)、[Stop.cmd](../../Stop.cmd)。

## `backend/`

Go HTTP 與 Python 目錄、執行器、工作流和媒體處理。

[artwork_groups.py](../../backend/artwork_groups.py)、[artwork_metadata.py](../../backend/artwork_metadata.py)、[artworks.go](../../backend/artworks.go)、[desktop_api.py](../../backend/desktop_api.py)、[desktop_assistant.py](../../backend/desktop_assistant.py)、[assistant_context.py](../../backend/assistant_context.py)、[assistant_evidence.py](../../backend/assistant_evidence.py)、[desktop_workflow.py](../../backend/desktop_workflow.py)、[workflow_loras.py](../../backend/workflow_loras.py)（存工作流時移除選取的 LoRA）、[gallery_picker.py](../../backend/gallery_picker.py)、[go.mod](../../backend/go.mod)、[go.sum](../../backend/go.sum)、[image_deletion.py](../../backend/image_deletion.py)、[image_move.py](../../backend/image_move.py)、[main.go](../../backend/main.go)、[逐筆同步](../../backend/catalog.go)、[Python 程序重用](../../backend/python_bridge.go)、[reference_download.py](../../backend/reference_download.py)、[reference_gallery.py](../../backend/reference_gallery.py)、[reference_resources.py](../../backend/reference_resources.py)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)。

## `configs/`

模型與 Python 環境設定；檔案用途見[操作頁](../06-operations/operations.md)。

[reference-galleries](../../configs/reference-galleries)、[anima-base-v1.json](../../configs/anima-base-v1.json)、[comfy-env.constraints.txt](../../configs/comfy-env.constraints.txt)、[generation-models.json](../../configs/generation-models.json)、[krea-loras.json](../../configs/krea-loras.json)、[models.json](../../configs/models.json)、[official-loras.json](../../configs/official-loras.json)、[paths.yaml](../../configs/paths.yaml)、[tagger.json](../../configs/tagger.json)、[upscale-models.json](../../configs/upscale-models.json)、[trainer-env.constraints.txt](../../configs/trainer-env.constraints.txt)。

## `desktop/`

[build.ps1](../../desktop/build.ps1)。

## `desktop/host/`

原生分頁、視窗框架、WebView2 及發布。

[navigation.js](../../desktop/host/navigation.js)、[Program.cs](../../desktop/host/Program.cs)、[Studio.csproj](../../desktop/host/Studio.csproj)、[WindowChrome.cs](../../desktop/host/WindowChrome.cs)。

## `desktop/ui/`

[index.html](../../desktop/ui/index.html)、[package-lock.json](../../desktop/ui/package-lock.json)、[package.json](../../desktop/ui/package.json)、[tsconfig.json](../../desktop/ui/tsconfig.json)、[vite.config.ts](../../desktop/ui/vite.config.ts)（開發伺服器另以中介層回應預覽用的圖庫假資料）、[mock/galleries.ts](../../desktop/ui/mock/galleries.ts)（動作與服飾圖庫的示意目錄與 SVG 圖，只在 `npm run dev` 使用）。

## `desktop/ui/src/`

Vue 啟動、共用樣式、根視圖與型別。

[App.vue](../../desktop/ui/src/App.vue)、[env.d.ts](../../desktop/ui/src/env.d.ts)、[main.ts](../../desktop/ui/src/main.ts)、[style.css](../../desktop/ui/src/style.css)。

## `desktop/ui/src/components/`

[AccentPicker.vue](../../desktop/ui/src/components/AccentPicker.vue)、[ErrorDetails.vue](../../desktop/ui/src/components/ErrorDetails.vue)、[FeatureArt.vue](../../desktop/ui/src/components/FeatureArt.vue)、[FeatureCard.vue](../../desktop/ui/src/components/FeatureCard.vue)、[GeminiHandoff.vue](../../desktop/ui/src/components/GeminiHandoff.vue)（交給 Gemini 精修）、[ImageAnnotationEditor.vue](../../desktop/ui/src/components/ImageAnnotationEditor.vue)、[ImageContextMenu.vue](../../desktop/ui/src/components/ImageContextMenu.vue)、[ImagePreview.vue](../../desktop/ui/src/components/ImagePreview.vue)、[LobbyView.vue](../../desktop/ui/src/components/LobbyView.vue)、[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[SettingsPanel.vue](../../desktop/ui/src/components/SettingsPanel.vue)、[TaskToasts.vue](../../desktop/ui/src/components/TaskToasts.vue)（右下角任務完成通知）、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)。

## `desktop/ui/src/components/assets/`

[AssetConfirm.vue](../../desktop/ui/src/components/assets/AssetConfirm.vue)、[AssetDetailsPanel.vue](../../desktop/ui/src/components/assets/AssetDetailsPanel.vue)、[AssetImportDialog.vue](../../desktop/ui/src/components/assets/AssetImportDialog.vue)、[AssetMoveDialog.vue](../../desktop/ui/src/components/assets/AssetMoveDialog.vue)、[AssetThumbnail.vue](../../desktop/ui/src/components/assets/AssetThumbnail.vue)、[CharacterPicker.vue](../../desktop/ui/src/components/assets/CharacterPicker.vue)、[CharacterSwitch.vue](../../desktop/ui/src/components/assets/CharacterSwitch.vue)、[CullMode.vue](../../desktop/ui/src/components/assets/CullMode.vue)、[OutputsView.vue](../../desktop/ui/src/components/assets/OutputsView.vue)、[TrainingAssets.vue](../../desktop/ui/src/components/assets/TrainingAssets.vue)。

## `desktop/ui/src/components/characters/`

[CharacterAutofill.vue](../../desktop/ui/src/components/characters/CharacterAutofill.vue)（AI 填寫角色資料）、[CharacterTestTab.vue](../../desktop/ui/src/components/characters/CharacterTestTab.vue)（試產對照分頁）、[promptDiff.ts](../../desktop/ui/src/components/characters/promptDiff.ts)（修改建議的差異比對）、[AssistantOptions.vue](../../desktop/ui/src/components/characters/AssistantOptions.vue)（助手、模型與推理強度選項）、[CharacterConfirm.vue](../../desktop/ui/src/components/characters/CharacterConfirm.vue)、[CharacterFile.vue](../../desktop/ui/src/components/characters/CharacterFile.vue)、[CharacterLoraStack.vue](../../desktop/ui/src/components/characters/CharacterLoraStack.vue)、[CharacterRoster.vue](../../desktop/ui/src/components/characters/CharacterRoster.vue)、[CharacterWorks.vue](../../desktop/ui/src/components/characters/CharacterWorks.vue)、[PortraitFramer.vue](../../desktop/ui/src/components/characters/PortraitFramer.vue)（選擇立繪顯示範圍）、[SlantText.vue](../../desktop/ui/src/components/characters/SlantText.vue)（沿斜邊排字的多行文字框）、[shared.ts](../../desktop/ui/src/components/characters/shared.ts)。

## `desktop/ui/src/components/generate/`

[AssistantMarkdown.vue](../../desktop/ui/src/components/generate/AssistantMarkdown.vue)、[assistantChoices.ts](../../desktop/ui/src/components/generate/assistantChoices.ts)（各助手的模型與推理強度選項）、[flip.ts](../../desktop/ui/src/components/generate/flip.ts)、[GenAiStudio.vue](../../desktop/ui/src/components/generate/GenAiStudio.vue)、[GenAssistantPick.vue](../../desktop/ui/src/components/generate/GenAssistantPick.vue)、[GenAssistantSetup.vue](../../desktop/ui/src/components/generate/GenAssistantSetup.vue)、[GenBuilder.vue](../../desktop/ui/src/components/generate/GenBuilder.vue)、[GenCharacterPicker.vue](../../desktop/ui/src/components/generate/GenCharacterPicker.vue)、[GenComposer.vue](../../desktop/ui/src/components/generate/GenComposer.vue)、[GenFailure.vue](../../desktop/ui/src/components/generate/GenFailure.vue)、[GenImagePicker.vue](../../desktop/ui/src/components/generate/GenImagePicker.vue)、[GenLightbox.vue](../../desktop/ui/src/components/generate/GenLightbox.vue)、[GenLoraPicker.vue](../../desktop/ui/src/components/generate/GenLoraPicker.vue)、[GenManual.vue](../../desktop/ui/src/components/generate/GenManual.vue)、[GenMessageAttachments.vue](../../desktop/ui/src/components/generate/GenMessageAttachments.vue)、[GenNewChat.vue](../../desktop/ui/src/components/generate/GenNewChat.vue)、[GenProgress.vue](../../desktop/ui/src/components/generate/GenProgress.vue)、[GenProposal.vue](../../desktop/ui/src/components/generate/GenProposal.vue)、[GenRecipeSide.vue](../../desktop/ui/src/components/generate/GenRecipeSide.vue)、[GenRemixTools.vue](../../desktop/ui/src/components/generate/GenRemixTools.vue)（參考圖改編預設與換角視窗）、[GenRound.vue](../../desktop/ui/src/components/generate/GenRound.vue)、[GenSelect.vue](../../desktop/ui/src/components/generate/GenSelect.vue)、[GenSessions.vue](../../desktop/ui/src/components/generate/GenSessions.vue)、[GenSetupChips.vue](../../desktop/ui/src/components/generate/GenSetupChips.vue)、[GenSlider.vue](../../desktop/ui/src/components/generate/GenSlider.vue)、[GenSlot.vue](../../desktop/ui/src/components/generate/GenSlot.vue)、[GenTaskDialog.vue](../../desktop/ui/src/components/generate/GenTaskDialog.vue)、[GenThread.vue](../../desktop/ui/src/components/generate/GenThread.vue)、[genUi.ts](../../desktop/ui/src/components/generate/genUi.ts)、[MaskEditor.vue](../../desktop/ui/src/components/generate/MaskEditor.vue)、[menu.ts](../../desktop/ui/src/components/generate/menu.ts)、[taskIcons.ts](../../desktop/ui/src/components/generate/taskIcons.ts)。

## `desktop/ui/src/components/jobs/`

[FilterMenu.vue](../../desktop/ui/src/components/jobs/FilterMenu.vue)、[format.ts](../../desktop/ui/src/components/jobs/format.ts)、[HistoryPanel.vue](../../desktop/ui/src/components/jobs/HistoryPanel.vue)、[HwWindow.vue](../../desktop/ui/src/components/jobs/HwWindow.vue)、[JobIcon.vue](../../desktop/ui/src/components/jobs/JobIcon.vue)、[JobRow.vue](../../desktop/ui/src/components/jobs/JobRow.vue)、[NodeGraph.vue](../../desktop/ui/src/components/jobs/NodeGraph.vue)。

## `desktop/ui/src/components/lora/`

[LoraCard.vue](../../desktop/ui/src/components/lora/LoraCard.vue)、[LoraDetail.vue](../../desktop/ui/src/components/lora/LoraDetail.vue)、[LoraLibrary.vue](../../desktop/ui/src/components/lora/LoraLibrary.vue)、[SnapshotBuilder.vue](../../desktop/ui/src/components/lora/SnapshotBuilder.vue)、[SnapshotRecovery.vue](../../desktop/ui/src/components/lora/SnapshotRecovery.vue)、[TrainBench.vue](../../desktop/ui/src/components/lora/TrainBench.vue)。

## `desktop/ui/src/components/refs/`

[AddArtwork.vue](../../desktop/ui/src/components/refs/AddArtwork.vue)、[art.ts](../../desktop/ui/src/components/refs/art.ts)、[MiniGraph.vue](../../desktop/ui/src/components/refs/MiniGraph.vue)、[RefDetail.vue](../../desktop/ui/src/components/refs/RefDetail.vue)、[RefResource.vue](../../desktop/ui/src/components/refs/RefResource.vue)、[RefWall.vue](../../desktop/ui/src/components/refs/RefWall.vue)、[wallRows.ts](../../desktop/ui/src/components/refs/wallRows.ts)、[WorkflowMenu.vue](../../desktop/ui/src/components/refs/WorkflowMenu.vue)。

## `desktop/ui/src/components/workflows/`

[WflCard.vue](../../desktop/ui/src/components/workflows/WflCard.vue)、[WflConfirm.vue](../../desktop/ui/src/components/workflows/WflConfirm.vue)、[WflCover.vue](../../desktop/ui/src/components/workflows/WflCover.vue)、[WflDetail.vue](../../desktop/ui/src/components/workflows/WflDetail.vue)、[WflImport.vue](../../desktop/ui/src/components/workflows/WflImport.vue)、[WflLibrary.vue](../../desktop/ui/src/components/workflows/WflLibrary.vue)、[WflLoraChoice.vue](../../desktop/ui/src/components/workflows/WflLoraChoice.vue)（另存或另存新版本時勾選要保留的 LoRA）。

## `desktop/ui/src/composables/`

[color.ts](../../desktop/ui/src/composables/color.ts)、[motion.ts](../../desktop/ui/src/composables/motion.ts)、[escape.ts](../../desktop/ui/src/composables/escape.ts)（彈窗與下拉選單優先處理 Esc）、[lobbyPresentation.ts](../../desktop/ui/src/composables/lobbyPresentation.ts)（首頁只看背景的收起與展開轉場）、[popover.ts](../../desktop/ui/src/composables/popover.ts)、[subRoute.ts](../../desktop/ui/src/composables/subRoute.ts)、[usePersisted.ts](../../desktop/ui/src/composables/usePersisted.ts)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)。

## `desktop/ui/src/data/`

桌面資料形狀、實際 API 呼叫、讀取投影與跨頁傳遞；追查 UI 變化時也要看這層。

[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[taskNotify.ts](../../desktop/ui/src/data/taskNotify.ts)（任務完成偵測與通知）、[chatAttachment.ts](../../desktop/ui/src/data/chatAttachment.ts)、[chatGeneration.ts](../../desktop/ui/src/data/chatGeneration.ts)、[displayImage.ts](../../desktop/ui/src/data/displayImage.ts)、[errorDetails.ts](../../desktop/ui/src/data/errorDetails.ts)、[features.ts](../../desktop/ui/src/data/features.ts)、[handoff.ts](../../desktop/ui/src/data/handoff.ts)、[jobGraph.ts](../../desktop/ui/src/data/jobGraph.ts)、[assetsStore.ts](../../desktop/ui/src/data/assetsStore.ts)、[charactersStore.ts](../../desktop/ui/src/data/charactersStore.ts)、[datasetsStore.ts](../../desktop/ui/src/data/datasetsStore.ts)、[generateStore.ts](../../desktop/ui/src/data/generateStore.ts)、[jobsStore.ts](../../desktop/ui/src/data/jobsStore.ts)、[lorasStore.ts](../../desktop/ui/src/data/lorasStore.ts)、[refsStore.ts](../../desktop/ui/src/data/refsStore.ts)、[workflowsStore.ts](../../desktop/ui/src/data/workflowsStore.ts)、[workflowLoras.ts](../../desktop/ui/src/data/workflowLoras.ts)、[production.ts](../../desktop/ui/src/data/production.ts)、[referenceDownloads.ts](../../desktop/ui/src/data/referenceDownloads.ts)、[referenceRemix.ts](../../desktop/ui/src/data/referenceRemix.ts)、[refGraph.ts](../../desktop/ui/src/data/refGraph.ts)、[workstation.ts](../../desktop/ui/src/data/workstation.ts)。

## `desktop/ui/src/i18n/`

[en.ts](../../desktop/ui/src/i18n/en.ts)、[index.ts](../../desktop/ui/src/i18n/index.ts)、[ja.ts](../../desktop/ui/src/i18n/ja.ts)、[locales.ts](../../desktop/ui/src/i18n/locales.ts)、[section.ts](../../desktop/ui/src/i18n/section.ts)、[types.ts](../../desktop/ui/src/i18n/types.ts)、[zh-CN.ts](../../desktop/ui/src/i18n/zh-CN.ts)、[zh-TW.ts](../../desktop/ui/src/i18n/zh-TW.ts)。

## `desktop/ui/src/i18n/sections/`

[characters.ts](../../desktop/ui/src/i18n/sections/characters.ts)、[generate.ts](../../desktop/ui/src/i18n/sections/generate.ts)、[snapshot.ts](../../desktop/ui/src/i18n/sections/snapshot.ts)、[workflows.ts](../../desktop/ui/src/i18n/sections/workflows.ts)。

## `desktop/ui/src/views/`

[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)、[CharactersView.vue](../../desktop/ui/src/views/CharactersView.vue)、[GenerateView.vue](../../desktop/ui/src/views/GenerateView.vue)、[JobsView.vue](../../desktop/ui/src/views/JobsView.vue)、[LoraView.vue](../../desktop/ui/src/views/LoraView.vue)、[ReferencesView.vue](../../desktop/ui/src/views/ReferencesView.vue)、[WorkflowsView.vue](../../desktop/ui/src/views/WorkflowsView.vue)。

## `frontend/`

[index.html](../../frontend/index.html)、[package-lock.json](../../frontend/package-lock.json)、[package.json](../../frontend/package.json)、[tsconfig.json](../../frontend/tsconfig.json)、[vite.config.ts](../../frontend/vite.config.ts)。

## `frontend/src/`

網頁的 Router、Pinia、配方選項與跨頁表單。`scrollbars.css` 的主題捲軸也由桌面 `style.css` 匯入。

[App.vue](../../frontend/src/App.vue)、[generationModels.ts](../../frontend/src/generationModels.ts)、[main.ts](../../frontend/src/main.ts)、[scrollbars.css](../../frontend/src/scrollbars.css)、[store.ts](../../frontend/src/store.ts)、[style.css](../../frontend/src/style.css)、[workspace.ts](../../frontend/src/workspace.ts)。

## `frontend/src/components/`

網頁版預覽、審核、圖庫選擇及顯示元件。`ImageZoomStage.vue`、`ReferenceGallery.vue` 也由桌面版直接引用。

[AssetViewer.vue](../../frontend/src/components/AssetViewer.vue)、[DeleteImagesDialog.vue](../../frontend/src/components/DeleteImagesDialog.vue)、[ImageZoomStage.vue](../../frontend/src/components/ImageZoomStage.vue)、[Lightbox.vue](../../frontend/src/components/Lightbox.vue)、[LossTrace.vue](../../frontend/src/components/LossTrace.vue)、[StateBadge.vue](../../frontend/src/components/StateBadge.vue)、[StudioIcon.vue](../../frontend/src/components/StudioIcon.vue)、[StudioPanel.vue](../../frontend/src/components/StudioPanel.vue)、[ReferenceGallery.vue](../../frontend/src/components/ReferenceGallery.vue)、[UiSelect.vue](../../frontend/src/components/UiSelect.vue)（共用下拉選單，可輸入或單選，清單顯示在最上層）、[VisualReferencePicker.vue](../../frontend/src/components/VisualReferencePicker.vue)。

## `frontend/src/views/`

[ArtworksView.vue](../../frontend/src/views/ArtworksView.vue)、[CompareView.vue](../../frontend/src/views/CompareView.vue)、[DatasetsView.vue](../../frontend/src/views/DatasetsView.vue)、[GalleryView.vue](../../frontend/src/views/GalleryView.vue)、[GenerateView.vue](../../frontend/src/views/GenerateView.vue)、[JobsView.vue](../../frontend/src/views/JobsView.vue)、[LibraryView.vue](../../frontend/src/views/LibraryView.vue)、[ProjectsView.vue](../../frontend/src/views/ProjectsView.vue)、[TrainingView.vue](../../frontend/src/views/TrainingView.vue)。

## `runtime/`

專案內附的實機驗證小程式，會讀取本機環境或工作站資料。

[check-installed-generation-model.py](../../runtime/check-installed-generation-model.py)、[ui-verify.py](../../runtime/ui-verify.py)。

## `scripts/`

環境準備、啟停、建置、驗證與工作圖生成，執行效果見[操作頁](../06-operations/operations.md)。

[build-studio.ps1](../../scripts/build-studio.ps1)、[check-artwork-copy.py](../../scripts/check-artwork-copy.py)、[check-character-assist.py](../../scripts/check-character-assist.py)、[check-dataset.py](../../scripts/check-dataset.py)、[build-reference-catalogs.py](../../scripts/build-reference-catalogs.py)、[check-reference-galleries.py](../../scripts/check-reference-galleries.py)、[check-desktop.py](../../scripts/check-desktop.py)、[check-image-deletion.py](../../scripts/check-image-deletion.py)、[check-image-move.py](../../scripts/check-image-move.py)、[check-ui.py](../../scripts/check-ui.py)、[check-workflows.py](../../scripts/check-workflows.py)、[comfy-service.py](../../scripts/comfy-service.py)、[doctor.ps1](../../scripts/doctor.ps1)、[download-models.ps1](../../scripts/download-models.ps1)、[gpu_lock.py](../../scripts/gpu_lock.py)、[install-generation-model.py](../../scripts/install-generation-model.py)、[setup.ps1](../../scripts/setup.ps1)、[smoke-generation.py](../../scripts/smoke-generation.py)、[smoke-studio.py](../../scripts/smoke-studio.py)、[start.ps1](../../scripts/start.ps1)、[stop.ps1](../../scripts/stop.ps1)、[studio-service.py](../../scripts/studio-service.py)、[test-assistant-chat.py](../../scripts/test-assistant-chat.py)、[test-desktop-asset-thumbnails.py](../../scripts/test-desktop-asset-thumbnails.py)、[test-desktop-collaboration.py](../../scripts/test-desktop-collaboration.py)、[test-workflow-loras.py](../../scripts/test-workflow-loras.py)、[verify-iteration.py](../../scripts/verify-iteration.py)、[workflow.py](../../scripts/workflow.py)。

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

[catalog_sync.py](../../backend/catalog_sync.py) 管理版本與文件合併。[catalogSync.ts](../../frontend/src/catalogSync.ts) 提供兩版共用通知與斷線補查。[fieldDraft.ts](../../frontend/src/fieldDraft.ts) 比對表單欄位。[test-catalog-sync.py](../../scripts/test-catalog-sync.py) 驗證隔離資料庫、網頁與原生桌面分頁。

[catalog_schema.py](../../backend/catalog_schema.py) 負責共用遷移，[catalog.go](../../backend/catalog.go) 提供版本查詢及跨分頁取樣快取。[model_config.py](../../backend/model_config.py) 讀取模型設定，[lora_names.py](../../backend/lora_names.py) 區分檔案路徑與比對別名。兩套前端共用 [api.ts](../../frontend/src/api.ts) 的 HTTP 傳輸及讀檔，桌面標籤與權重名稱分別在 [tags.ts](../../desktop/ui/src/data/tags.ts) 和 [loraNames.ts](../../desktop/ui/src/data/loraNames.ts)。
