---
category: 04-assets-and-refs
summary: 從參考圖辨識與下載模型
keywords: [模型, 安裝狀態, Civitai, checkpoint, 雜湊]
---

# 從參考圖下載模型

在「參考資源 → 配方 → 模型」點名稱可篩選使用同一模型的作品。點安裝狀態可展開本機路徑、來源與下載操作。

- Civitai checkpoint 優先用原圖的模型雜湊查詢，其次使用內嵌版本，最後搜尋名稱。原圖無雜湊時可依內嵌版本或相符檔名選取權重。
- 部分 PNG 在生成參數的 `Civitai resources` 內以 `air` 識別碼記錄模型和版本。資源清單只有一個 checkpoint 時，配方中 `Model` 記下的本機檔名可直接用這個版本查來源，即使發布檔名不同。清單含多個 checkpoint 時，各自依資源名稱列出來源。
- 原圖雜湊與候選檔不同時，展開列會顯示兩個雜湊及可能原因。版本不同或重新打包都可能改變雜湊，實際原因需從發布紀錄確認。可辨識到具完整 SHA-256 的 safetensors 時，按「下載此發布檔」安裝該候選。下載完成後，這一列的狀態變成「已安裝發布檔」（不是「已安裝」，那只算雜湊完全相符的檔案），候選旁顯示「此發布檔已安裝」。
- 來源與檔案身分可核對時，按「下載」會使用[設定中的金鑰](../02-interfaces/settings.md)，驗證完整 SHA-256 與 safetensors 內容，存入 `shared_models/checkpoints/Civitai/<sha256>/<filename>`。重新整理後，原圖的舊檔名也能透過下載紀錄對應到本機檔案。
- 模型若對應工作站清單內有完整雜湊的 safetensors，可在同一列直接下載到清單指定的 `shared_models/` 子目錄。這類下載使用清單中的網址。

下載的進度、取消與失敗後的重試見[下載進度與下載紀錄](download-tasks.md)。

「已安裝」表示本機已有模型檔。下載好的模型會出現在圖片生成的模型清單，可以直接選來生成，見[已下載的模型與模型家族](../03-generation/checkpoint-models.md)。ComfyUI 啟動時從 `configs/paths.yaml` 載入 checkpoint 搜尋目錄，更新前已開啟的 ComfyUI 須重新啟動才會載入新增的目錄。
