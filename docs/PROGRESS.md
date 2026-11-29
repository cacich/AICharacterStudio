# 驗證紀錄

Phase 0 已完成環境盤點。Windows 11 Home 10.0.26200、實體 RAM 2×16 GiB、GPU RTX 4070 SUPER（12,282 MiB）、Compute Capability 8.9、驅動 617.14，C 槽起始剩餘約 2.48 TiB。工作區與常用 AI、專案、下載目錄中未找到可重用的 Anima 或 ComfyUI 安裝。保留原有全域 PyTorch 2.8.0+cu128，工作站使用獨立環境。模型版本及選型依據見 ARCHITECTURE.md。

## 已在這台機器驗證

| 階段 | 實際結果 |
|---|---|
| 1 生成核心 | 以固定 seed 49301、512×512、8 步，依序完成文生圖（8.34 秒）、AniFrame（9.08 秒）、參考圖（14.16 秒）、雙 LoRA（13.08 秒）、圖生圖（9.08 秒）、局部重繪（13.09 秒）。六個 canvas 均透過已安裝的 ComfyUI 前端匯入並轉回 API prompt，逐欄比對節點、參數與連線。 |
| 2 專案與圖片 | 從 Go API 建立 QA 角色，批次匯入兩張原創幾何機器人，執行參考圖任務並讀回 Gallery。八個工作站頁面、縮圖、完整預覽已用本機 Edge 實測。 |
| 3 快照 | 第一版含兩張原圖，第二版含兩張原圖與一張使用者明確核准的生成圖。已從下載的 ZIP 檢查每張圖片雜湊與 caption。測試覆蓋角色隔離、原圖保留、重複或跨集合近似拒絕及後續編輯不變動舊快照。 |
| 4 訓練與回載 | Fresh 使用 BF16、512、batch 1、rank 4、AdamW、12 個交換區塊與兩步訓練。產出 11,571,384 bytes 的 LoRA，與 AniFrame 同時載入並實際生成圖片。訓練進度列末值約 1.06 秒／步；含服務切換與初始化的任務採樣約 51.2 秒，期間整卡顯存最高觀測 10,332 MiB，整機 RAM 29,158 MiB。 |
| 5 迭代與比較 | 使用新快照從 v0.1 續訓 v0.2。完整狀態從第 2 步恢復到第 5 步。另一輪由原生 stop 指令在第 1 步保存，再恢復至第 3 步並產生訓練樣圖。兩版本 × 強度 0.7／1.0 的四張比較圖使用 seed 42、512×512、30 steps、er_sde、simple、CFG 4.5。 |
| 6 進階工具 | 已實測 WD14 CPU 標註並保存為建議、工作流版本匯入匯出、Checkpoint 註冊、矩陣結果、重啟後的資料與模型 SHA-256。原始資料、模型與處理工作均留在本機。 |

## 實測紀錄

- [六種工作流的實際耗時、輸出檔與雜湊](../workspace/validation/generation-902321ecd245/results.json)
- [第一輪角色、快照、自訓 LoRA 與 AniFrame 回載輸出](../workspace/validation/studio-ef8d2af15f02/results.json)
- [核准後的新快照與續訓任務](../workspace/validation/studio-ef8d2af15f02/iteration.json)
- [重啟後的檔案校驗、訓練資源採樣與比較圖 ID](../workspace/validation/studio-ef8d2af15f02/verification.json)
- [環境診斷](../workspace/doctor.txt)
- [歷史重現及取消測試](../workspace/validation/studio-ef8d2af15f02/queue.json)。重現工作成功，與原工作輸出的解碼像素完全一致；另一項排隊工作成功取消。
- [兩個版本的實際強度比較矩陣](../workspace/validation/benchmark-matrix.png)
- [工作站資料表](../workspace/database/studio.sqlite) 保存所有任務。各輪的 console.log、command.json、狀態與實際 LoRA 在 workspace/characters 下。

## 適用範圍

本次驗收聚焦 Anima Base v1.0 與非商業本機工作流程。參考圖生成實測一張圖；多參考角色拼圖可在原生 ComfyUI 自行使用上游工作流，工作站表單使用單張。模型庫可登錄額外的 Anima LoRA，其他底模架構需要另外實作及驗證。任意匯入的工作流以版本檔保存，可在原生 ComfyUI 開啟操作；工作站佇列提供上述六個已驗證的配方。

本次訓練資料為 QA 幾何機器人。實際遊戲角色的還原度、正式長時間訓練、較大 batch 與高解析度的顯存上限仍未驗證。預設先跑兩步，實際品質請用保留圖、固定 Prompt 與不同姿勢人工比較。訓練期間測得整機 RAM 接近 32 GiB，以上資源數據含背景應用程式。

正常停止與重啟已測試；作業系統強制關機、驅動重設與硬碟中途寫入失敗未做破壞性測試。回到任務頁可檢查中斷紀錄，再選已保存的完整狀態恢復。

