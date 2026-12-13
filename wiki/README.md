---
category: index
summary: 依任務定位工作站文件
keywords: [索引, 導覽, 關鍵字]
---

# 工作站知識庫導覽索引

這個本機工作站串接角色、參考圖、圖片生成、素材審核及 LoRA 訓練。操作介面為桌面版（也可在瀏覽器開啟），Studio 保存資料與任務，ComfyUI 執行生成，AI 助手協助討論與調整配方。

先從下列索引選與任務直接相關的頁面，再循頁內連結看程式碼。涉及跨功能交接、資料寫入、刪除或任務生命週期時，加讀「跨功能流程與資料交接」的相關段落。追查歷史時才讀[變更紀錄](CHANGELOG.md)。[專案工作規則](../AGENTS.md)

從專案根目錄可用關鍵字定位文件，例如輸入 `rg -l '^keywords:.*畫圈' wiki` 會找到圖片標記頁。

## 架構與資料流

- [專案開發規範](01-architecture/development-standards.md) — 修改專案時必須遵守的開發規範。
- [整體架構與服務邊界](01-architecture/architecture.md) — 辨認服務邊界、連線與啟動入口。
- [跨功能流程與資料交接](01-architecture/flows.md) — 追蹤角色、素材、訓練與生成的資料交接。
- [資料表、磁碟與命名](01-architecture/storage.md) — 查資料表、目錄、檔名與清理機制。
- [原始碼導覽](01-architecture/source-map.md) — 依問題定位前後端、腳本與設定檔。

## 介面與入口

- [功能大廳](02-interfaces/lobby.md) — 從功能大廳進入各工作區。
- [首頁只看背景與全螢幕](02-interfaces/lobby-presentation.md) — 用眼睛按鈕收起介面，以 F11 全螢幕觀看。
- [首頁背景](02-interfaces/lobby-background.md) — 設定大廳單張背景與幻燈片。
- [功能入口卡片材質](02-interfaces/lobby-card-materials.md) — 調整背景取色與霧面半透明效果。
- [從工作室選擇背景圖片](02-interfaces/background-picker.md) — 從生成與參考作品選取背景。
- [桌面設定、導覽與圖片檢視](02-interfaces/settings.md) — 調整桌面偏好、分頁與圖片檢視。
- [轉場與動態效果](02-interfaces/motion.md) — 調整轉場節奏與精簡動態。
- [任務完成通知](02-interfaces/notifications.md) — 背景任務完成時跳出通知。
- [介面用語表](02-interfaces/glossary.md) — 介面文字統一使用的用語。
- [大圖縮放與拖曳](02-interfaces/image-zoom.md) — 用點擊、滑鼠滾輪與拖曳查看圖片細節。
- [角色建檔與分鏡命令列](02-interfaces/cli.md) — 從命令列建立角色、分鏡與任務。
- [後端 API 一覽](02-interfaces/api.md) — 查後端端點、桌面操作與事件。

## 圖片生成與 AI 協作

- [圖片生成](03-generation/generation.md) — 選模型與生成模式，提交出圖任務。
- [模型能力表與生成前檢查](03-generation/generation-capabilities.md) — 模型能力表與排入前的檢查規則。
- [已下載的模型與模型家族](03-generation/checkpoint-models.md) — 用下載的模型生成，LoRA 依家族判斷。
- [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) — 從對話提案、提交生成到檢討成品。
- [AI 協作助手](03-generation/assistants.md) — 設定助手連線與視覺附件傳遞。
- [助手用量與方案複核](03-generation/assistant-context.md) — 按回合選擇助手資料與複核方式。
- [手動配方、提示詞模板與批次變體](03-generation/manual-recipe.md) — 編排提示詞模板、採樣與批次變體。
- [工作流管理](03-generation/workflows.md) — 管理工作流匯入、版本與生成接線。
- [對話中的 LoRA 建議與確認](03-generation/lora-proposals.md) — 確認對話建議的權重、強度與理由。
- [只放大不重畫](03-generation/upscale.md) — 用放大模型放大圖片，不重畫內容。
- [交給 Gemini 精修](03-generation/gemini-handoff.md) — 複製圖片與提示詞給 Gemini 修圖再匯回。

## 提示詞寫法參考

- [人物主導的構圖描述](07-prompt-writing/character-led-composition.md) — 用動作、鏡位與留白設計無字插畫。

## 素材、角色與參考

- [素材整理入口](04-assets-and-refs/assets.md) — 從素材整理進入產出、訓練素材與圖庫。
- [我的產出與挑片](04-assets-and-refs/outputs.md) — 挑片、標記待刪除及回用生成參數。
- [角色管理](04-assets-and-refs/characters.md) — 管理角色外觀、作品與預設權重。
- [角色造型](04-assets-and-refs/character-outfits.md) — 在同一個角色檔選造型並帶入提示詞。
- [角色陣容篩選](04-assets-and-refs/roster-filters.md) — 用作品、標籤、收藏、訓練資料與更新時間尋找角色。
- [試產對照](04-assets-and-refs/character-test.md) — 試產三視角並請 AI 比對原作修正提示詞。
- [參考資源與外部作品](04-assets-and-refs/references.md) — 從參考作品讀取配方並帶入對話。
- [從參考圖下載 Civitai LoRA](04-assets-and-refs/civitai-install.md) — 從安裝狀態下載權重、自動整理資料卡。
- [從參考圖下載模型](04-assets-and-refs/reference-model-install.md) — 從安裝狀態核對版本並下載 checkpoint。
- [下載進度與下載紀錄](04-assets-and-refs/download-tasks.md) — 查看、取消模型與 LoRA 的下載進度。
- [生成用角色、服裝與姿勢參考](04-assets-and-refs/visual-references.md) — 指定生成用的角色、服裝與姿勢參考。
- [動作一覽與服飾一覽](04-assets-and-refs/reference-galleries.md) — 離線搜尋與匯入動作及服飾素材。
- [參考圖改編預設](04-assets-and-refs/reference-discussion.md) — 選擇改編預設並與助手討論新畫面。
- [圖片標記](04-assets-and-refs/image-annotations.md) — 在附件或成品圈選修改位置。

## 資料集與 LoRA 訓練

- [訓練素材與標註](05-training/training-assets.md) — 審核訓練圖、修訂標註與驗證分割。
- [資料集快照與匯出](05-training/datasets.md) — 建立、驗證與匯出資料集快照。
- [中斷快照診斷與清理](05-training/snapshot-recovery.md) — 診斷並清理中斷的資料集快照。
- [LoRA 訓練與 checkpoint](05-training/training.md) — 建立或接續訓練，註冊模型權重。
- [LoRA 一覽與效果預覽](05-training/loras.md) — 查權重版本、觸發詞與強度效果。

## 維運與診斷

- [快速開始](06-operations/getting-started.md) — 新使用者從安裝到第一張圖。
- [安裝、建置、啟停與診斷](06-operations/operations.md) — 查安裝、建置、啟停與驗證腳本。
- [在另一台電腦重建工作站](06-operations/migration.md) — 在另一台電腦重建工作站與搬移資料。
- [任務監控、即時預覽與歷史](06-operations/jobs.md) — 查看任務進度、預覽與歷史重現。
- [模型記憶體](06-operations/model-memory.md) — 查看與釋放 ComfyUI 佔用的模型記憶體。
- [跨頁資料同步與驗收](06-operations/catalog-sync.md) — 查保留與刪除保護、各入口的同步時機與驗收方式。
- [桌面效能與大量圖片驗證](06-operations/desktop-performance.md) — 量測大量圖片、任務歷史、模型校驗與載入。
- [已知問題與待確認事項](06-operations/issues.md) — 查已知限制與仍待確認的行為。
