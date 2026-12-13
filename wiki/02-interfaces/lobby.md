---
category: 02-interfaces
summary: 從功能大廳進入各工作區
keywords: [首頁, 功能大廳, 導覽, 功能卡]
---

# 功能大廳

桌面工作站的首頁。卡片把使用者帶到對應功能，卡片數字取自工作站目錄。

## 入口

桌面外殼首頁、各子頁右上角的首頁鍵，或子頁頂列「切換工作區」選單的第一項「功能大廳」，網址 `/desktop/#/`。在子頁按 Esc 不會回到大廳，只會逐層收起到該功能的清單頁。[桌面設定、導覽與圖片檢視](settings.md)

## 使用流程

1. 點選角色管理、圖片生成、工作流管理、素材整理、LoRA 一覽、參考資源或任務監控卡片。七張卡依入口列寬度均分（卡寬 `clamp(150px, (100cqi − 6×間距)/7, 284px)`），標題字級、內距與說明字級隨卡寬縮放，約 1366 寬以上七個入口全部看得到。更窄時卡片維持最小寬度（任何寬度都不會放大成佔滿畫面的一張）、入口列改為橫向捲動，兩端出現箭頭（`.rail-nav`，只有符號、沒有外框，已捲到底的一側不顯示），每按一下移動一張卡；也可用左右方向鍵、滾輪或滑鼠拖曳。
2. 應用程式從 hash 選擇對應 View，卡片的邊線延伸並放大成子頁，回首頁時倒放；同一個分頁再次進入同一個功能時轉場較短。進入詳情時，子頁可改寫標題、返回按鈕和工具列，標題以淡出淡入換字。各段轉場與精簡動態見[轉場與動態效果](motion.md)。
3. 右上眼睛可切換[只看背景](lobby-presentation.md)，點畫面或按 Esc 返回。可從右上開設定或重新載入；外殼分頁可各自停留在不同畫面。
4. 右上齒輪的[首頁背景](lobby-background.md)可加入單張圖片或輪播清單。滑鼠移入任一入口，其他入口會淡至 55% 不透明度，移出後恢復。此效果適用於所有背景。功能卡預設跟隨背景取色，也可疊加[霧面半透明材質](lobby-card-materials.md)。

## 資料與其他功能的關聯

`features.ts` 決定七個入口與順序，語系檔提供名稱。正式介面啟動時，`catalog.ts` 以 `GET /api/records?scope=all&sync=1` 取得 `records` 與同步游標，另以 `POST /api/desktop` 的 `loras`、`references`、`flowList` 載入已安裝權重、外部作品和工作流，據此更新各張卡片的數量。大廳本身沒有獨立資料表或寫入 API。

## 限制與已知問題

桌面預覽與正式服務由路徑辨識。要核對實際目錄和任務，請使用 `/desktop/` 入口。卡片中的裝飾圖片屬導覽背景。

## 程式入口

[App.vue](../../desktop/ui/src/App.vue)、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)、[LobbyView.vue](../../desktop/ui/src/components/LobbyView.vue)、[RailArrow.vue](../../desktop/ui/src/shared/components/RailArrow.vue)（與角色陣容共用箭頭，入口列維持首尾邊界）、[FeatureCard.vue](../../desktop/ui/src/components/FeatureCard.vue)、[features.ts](../../desktop/ui/src/data/features.ts)、[workstation.ts](../../desktop/ui/src/data/workstation.ts)、[subRoute.ts](../../desktop/ui/src/composables/subRoute.ts)。
