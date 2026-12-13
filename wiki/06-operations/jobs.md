---
category: 06-operations
summary: 查看任務進度、預覽與歷史重現
keywords: [任務監控, 歷史紀錄, 生成進度, 即時預覽, 重現]
---

# 任務監控、即時預覽與歷史

追蹤生成、訓練及標註的執行與失敗原因，從歷史找回參數、日誌或產出。

## 入口

`/desktop/#/jobs`；從生成對話右下角進入時是 `/desktop/#/jobs/from-generate/<sessionId>`。其他工作區的子頁頂列在有任務執行中或等待中時顯示任務捷徑「執行中 n · 等待 n」（視窗寬 1240px 以下只顯示數字），點下來到這一頁，返回鈕顯示「回到〈來源〉」；在任務監控頁不顯示捷徑。[桌面設定、導覽與圖片檢視](../02-interfaces/settings.md)

## 使用流程

1. 有模型或 LoRA 在下載時，執行中任務下方多一區「下載」，列出進度、失敗原因、「取消」與「開啟參考圖」，可按「清除已結束」。下載不佔生成佇列。[下載進度與下載紀錄](../04-assets-and-refs/download-tasks.md)
1. 查看執行中及等待中任務。生成時有當前預覽、步數、估計剩餘時間與節點圖；打開歷史面板可看正在生成和已結束的工作。
2. 沒有任務在跑時，主區顯示佇列閒置的提示與「去圖片生成」，歷史面板關著時另有「查看歷史紀錄」。此時若歷史面板開著且有紀錄、頁面寬於 720px，歷史面板自動展寬，主區只留約 340～460px 放提示、系統監控與等待列，分隔條暫時隱藏；任務開始後縮回使用者設定的寬度。
3. 依狀態、任務類型、角色、模型、工作流、LoRA 篩選歷史，點列展開參數、錯誤與產出。按 Esc 先收起展開的那一列（彈窗、展開的篩選選單、大圖檢視與輸入欄位優先處理 Esc）。點縮圖可檢視圖片；開啟前剛被刪除或舊紀錄遺失的產出會在畫面下方中央提示「該圖片已被刪除」，約三秒後淡出。歷史一筆都沒有時顯示「還沒有任務紀錄」；篩選後沒有結果時有「清除篩選」。
4. 可取消等待任務、停止執行中任務、訓練中保存 checkpoint，或從歷史重現、重用參數、查看 Console Log。「重用參數」與「去圖片生成」以 `travel()` 跳到圖片生成，返回鈕回到任務監控。從生成頁來可返回同一對話。
5. 節點圖左下角的系統監控可縮小成一條；沒調整過時，視窗寬度在 1600px 以下預設縮小（偏好存在 `jobs-hw`）。底部的連線指示平常是「本機工作站已連線」，與工作站斷線時顯示「連線中斷」，和頂列下方的斷線橫條共用同一個狀態。[跨頁資料同步與驗收](catalog-sync.md)

歷史清單只繪製可見範圍附近及已展開的列。篩選仍涵蓋全部歷史。已結束的生成任務可先載入摘要，展開時才讀取完整配方與日誌。取得參數失敗可在該列重試，收起會取消未完成的詳情讀取。

永久刪除圖片後，仍有作品的批次會更新張數。刪掉最後一張才清除已完成的生成歷史及其日誌、預覽和配方，無法再從那筆歷史重現。整理成「待刪除」仍可復原。[我的產出](../04-assets-and-refs/outputs.md)

## 資料與其他功能的關聯

`records(kind=job)` 是任務畫面的資料來源。桌面以 `POST /api/desktop`（`op=jobGraph`）讀取 `workspace/jobs/<jobId>/recipe.json` 的 API 圖，同端點的 `hardware` 提供硬體用量。worker 將 ComfyUI 節點事件、當前步、預覽時間、結果及錯誤寫回，`/files/<jobId>?field=log` 提供日誌。`POST /api/cancel` 會將等待中的任務改為 `cancelled`，對執行中的任務則以取消檔通知 worker。 [桌面目錄](../../desktop/ui/src/data/catalog.ts)沿用未變更的歷史列，切換執行中任務時釋放上一筆工作圖，進度更新不逐筆重建已完成的歷史。

## 限制與已知問題

監控頂列按目前步數／總步數計算；生成對話的整體進度則把採樣節點按步數加權，其他節點各算一份，匯入成品前最多 99%。兩者分母不同。Studio 服務重啟時原 `running` 任務會標成 `interrupted`。

## 程式入口

[JobsView.vue](../../desktop/ui/src/views/JobsView.vue)、[HistoryPanel.vue](../../desktop/ui/src/components/jobs/HistoryPanel.vue)、[JobRow.vue](../../desktop/ui/src/components/jobs/JobRow.vue)、[HwWindow.vue](../../desktop/ui/src/components/jobs/HwWindow.vue)、[NodeGraph.vue](../../desktop/ui/src/components/jobs/NodeGraph.vue)、[FilterMenu.vue](../../desktop/ui/src/shared/components/FilterMenu.vue)、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)（頂列任務捷徑）、[connection.ts](../../desktop/ui/src/data/connection.ts)、[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[main.go](../../backend/main.go)、[worker.py](../../backend/worker.py)。

展開歷史任務的日誌時，每八秒補讀追加內容。今日完成數使用目前日期的午夜為界。

桌面在佇列有工作或剛清空時讀取活動任務。只有開啟監控頁才讀硬體狀態，多個分頁共用服務最近五秒的取樣。

事件連線會帶回任務分類的版本。桌面按異動讀取任務進度及終態，連線中斷時仍有定期補查。[同步方式](catalog-sync.md)
