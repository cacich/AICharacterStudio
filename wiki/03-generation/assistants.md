---
category: 03-generation
summary: 設定助手連線與視覺附件傳遞
keywords: [Codex, Claude, CLI, 助手, 附件]
---

# AI 協作助手

將對話、當前配方和選定圖片交給指定助手，取得調整提示詞與配方的建議。

## 入口

`/desktop/#/generate` → AI 協作 → 助手選單或設定。新對話與進行中的對話都使用此功能。

## 使用流程

1. 選 Codex、Claude 或 Gemini，設定 CLI／API、模型和可用的推理選項。可測試助手回應，CLI 登入按鈕啟動該供應商的登入程序。其中 Gemini 的 CLI 模式透過 **Antigravity CLI（`agy`）**呼叫，支援 `gemini-4-neon`、`gemini-4-carbon`、`gemini-4-hydrogen` 與 Orchestrator 等模型；`gemini-4-neon` 與 `gemini-4-hydrogen` 的推理強度可選 `low`、`medium`、`high`、`xhigh`（Orchestrator 與已帶強度尾碼的模型 slug 不另調整推理強度）。
2. 可以先討論、查工作流、看原圖或指定輪次。助手回傳文字時只新增訊息。工作站依本次需求提供近期歷史、摘要及相關方案，查詢任務時可按輪次與張號取得證據。換角時帶入原圖、服裝選擇及可取得的角色肖像。
3. 請助手提出配方時，方案卡列出理由、預計使用的圖片和生成按鈕。LoRA 建議可確認或略過；選定方案後可按單張／批量，或用明確文字要求生成。出圖後可繼續看圖找原因。見[對話方案、生成與成品檢視](collaborative-generation.md)與[LoRA 建議](lora-proposals.md)。

## 資料與其他功能的關聯

生成協作對 Codex 和 Claude 使用同一份分鏡指引。對話帶入的原稿文字、當前風格圖、工作流模板、目前配方與上一版提案按回合選取，相同長提示詞以引用共用。帶入外部作品時，對話保存當時的原稿提示詞及作品識別碼。舊對話會嘗試依最早方案中的風格圖補回來源。僅有早期手動配方時會標示其用途。沒有原稿或選定風格圖時，工作站可附上一筆本機同工作流的參考提示詞，優先選設定一致的作品；只有接線一致時會註明。助手依使用者要求區分另創場景、沿用構圖換角與局部修改。

一般方案在一次回覆完成設計與說明。在輸入框勾選「精細複核」，才會將本次方案再交同一助手檢查場景完整性、風格與正負向衝突。[用量與資料選取](assistant-context.md)。複核未取得有效結果時，對話顯示錯誤。一般討論與結果檢視的文字回覆直接顯示。

`POST /api/desktop` 的 `assistantLogin`、`testAssistant`、`assistant` 分別處理登入、測試、對話。助手選項存在 `desktop_meta(assistants)`；訊息與版本屬 `sessions`。後端從 `external_artworks` 或工作室的 `image/reference` 讀實檔，最多取前八張，等比縮到 1280 × 1280 內、轉 JPEG。Gemini 的 Antigravity CLI 模式以 `--input-format stream-json --output-format stream-json --disable-slash-commands` 傳送請求，並透過 `--settings` 限制僅能讀取暫存工作目錄的圖片（禁止寫檔與執行指令）。

## 限制與已知問題

在 Windows 使用 Codex CLI 時，助手設定的路徑可填 `codex`。後端依序檢查服務程序的 PATH、`CODEX_APP_RUNTIME_CLI_PATH`、使用者安裝位置及 npm 啟動檔，再從目前 Windows 使用者的 Store 套件登錄找出已安裝的 Codex 隨附 CLI。若有多個可用的套件版本，選版本號最新者。填寫完整路徑時只使用指定執行檔；檔案不存在或無法讀取時，錯誤會列出該路徑。可由助手設定的連線測試確認服務能啟動 CLI 並取得回覆。

在 Windows 使用 Gemini CLI 模式時，後端呼叫 Antigravity CLI（`agy`）。設定指令填 `agy`（或沿用舊設定的 `gemini`）時，依序檢查服務程序的 PATH、`%LOCALAPPDATA%\agy\bin\agy.exe`、使用者 `.local/bin` 與 npm 啟動檔；填寫完整路徑時須指向 `agy.exe` 或 `agy.cmd`。與已登入的 Antigravity App 共用 Windows 憑證管理員中的驗證狀態；尚未登入時可按「登入助手」開啟 `agy` 完成瀏覽器登入。可用模型依帳戶方案而定（例如 `gemini-4-neon` 需付費方案或企業版，可在終端機以 `agy models` 查詢）。

API 模式從啟動 Studio 服務程序可讀取的環境變數取得 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 或 `GEMINI_API_KEY`。模型可用 `STUDIO_OPENAI_MODEL`、`STUDIO_CLAUDE_MODEL`、`STUDIO_GEMINI_MODEL` 設定。登入狀態、配額與遠端服務可用性需現場確認。只貼檔名時無法保證辨認圖片；舊改編文字以檔名及尺寸比對時必須唯一。

## 程式入口

[GenAssistantSetup.vue](../../desktop/ui/src/components/generate/GenAssistantSetup.vue)、[assistantChoices.ts](../../desktop/ui/src/components/generate/assistantChoices.ts)、[AssistantOptions.vue](../../desktop/ui/src/components/characters/AssistantOptions.vue)、[GenComposer.vue](../../desktop/ui/src/components/generate/GenComposer.vue)、[referenceRemix.ts](../../desktop/ui/src/data/referenceRemix.ts)、[production.ts](../../desktop/ui/src/data/production.ts)、[desktop_assistant.py](../../backend/desktop_assistant.py)、[desktop_api.py](../../backend/desktop_api.py)。
