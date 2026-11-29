---
category: 06-operations
summary: 查看任務進度、預覽與歷史重現
keywords: [任務監控, 歷史紀錄, 生成進度, 即時預覽, 重現]
---

# 任務監控、即時預覽與歷史

追蹤生成、訓練及標註的執行與失敗原因，從歷史找回參數、日誌或產出。

## 入口

`/desktop/#/jobs`；從生成對話右下角進入時是 `/desktop/#/jobs/from-generate/<sessionId>`。網頁版 `/#/jobs`。

## 使用流程

1. 查看執行中及等待中任務。生成時有當前預覽、步數、估計剩餘時間與節點圖；打開歷史面板可看正在生成和已結束的工作。
2. 依狀態、任務類型、角色、模型、工作流、LoRA 篩選歷史，點列展開參數、錯誤與輸出。點縮圖可檢視圖片；已刪除的輸出會在畫面下方中央提示「該圖片已被刪除」，約三秒後淡出。
3. 可取消等待任務、停止執行中任務、訓練中保存 checkpoint，或從歷史重現、重用參數、查看 Console Log。從生成頁來可返回同一對話。

## 資料與其他功能的關聯

`records(kind=job)` 是兩套介面的共同來源。桌面以 `POST /api/desktop`（`op=jobGraph`）讀取 `workspace/jobs/<jobId>/recipe.json` 的 API 圖，同端點的 `hardware` 提供硬體用量。worker 將 ComfyUI 節點事件、當前步、預覽時間、結果及錯誤寫回，`/files/<jobId>?field=log` 提供日誌。`POST /api/cancel` 會將等待中的任務改為 `cancelled`，對執行中的任務則以取消檔通知 worker。

## 限制與已知問題

監控頂列按目前步數／總步數計算；生成對話的整體進度則把採樣節點按步數加權，其他節點各算一份，匯入成品前最多 99%。兩者分母不同。Studio 服務重啟時原 `running` 任務會標成 `interrupted`。

## 程式入口

[JobsView.vue](../../desktop/ui/src/views/JobsView.vue)、[HistoryPanel.vue](../../desktop/ui/src/components/jobs/HistoryPanel.vue)、[NodeGraph.vue](../../desktop/ui/src/components/jobs/NodeGraph.vue)、[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[JobsView.vue](../../frontend/src/views/JobsView.vue)、[main.go](../../backend/main.go)、[worker.py](../../backend/worker.py)。

展開歷史任務的日誌時，每八秒補讀追加內容。今日完成數使用目前日期的午夜為界。

桌面在佇列有工作或剛清空時讀取活動任務。只有開啟監控頁才讀硬體狀態，多個分頁共用服務最近五秒的取樣。

事件連線會帶回任務分類的版本。網頁與桌面按異動讀取任務進度及終態，連線中斷時仍有定期補查。[同步方式](catalog-sync.md)
