---
category: 04-assets-and-refs
summary: 挑片、標記待刪除及回用生成參數
keywords: [我的產出, 挑片, 待刪除, 重用參數]
---

# 我的產出與挑片

整理生成結果、查看實際參數、保留或淘汰圖片，並將適合的作品加入訓練素材。

## 入口

素材整理 → 我的產出 `/desktop/#/assets/outputs`；按「開始挑片」到 `/desktop/#/assets/outputs/cull`。

## 使用流程

1. 依文字、整理狀態、收藏、角色、模型、工作流或 LoRA 篩選。方格依瀏覽位置延遲載入本機縮圖，等比例置中裁切。點一下圖片會選取並打開右側資訊欄，可查看生成參數或帶回配方；再點同一張，或點資訊欄上方的圖，才開啟放大檢視（和訓練素材相同）。缺少可用縮圖的舊素材會使用原圖。
2. 開啟右上刪除模式，點圖直接加入待刪除。挑片模式可釘住一張並排比較；保留或淘汰後會前往下一張。點挑片中的大圖會開啟放大檢視，可左右切換。
3. 在待刪除清單執行刪除，或選產出「加入訓練素材」。後端以 `promotedFrom` 和 `promoted` 連回原圖與素材，並自動送出一個 WD14 標註任務，完成時把建議填進新素材的 caption；同一張產出再按一次只回傳既有素材，不會重複標註。
4. 產出其實屬於另一個角色時（例如在「自由創作」用別人的提示詞與角色 LoRA 生成），先在角色管理建立該角色，再選圖後在右側「這一批」按「移到其他角色」，於移動視窗挑角色。同一批生成的圖與生成任務一起歸到新角色，圖檔搬到新角色的資料夾（核對雜湊後，舊檔交由清理），生成參數、配方、挑片狀態與收藏保留；已加入訓練素材的副本留在原角色，原角色指向這批圖的立繪設定會清除。排隊或執行中的任務、不能移到「自由創作」。

整批產出移動期間會鎖定取消與確認，作業結束後收起移動視窗。[桌面彈窗退場](../02-interfaces/motion.md)

「清空待刪除」確認框在退場後才送出刪除請求。退場中再次確認只會執行一次。[桌面彈窗退場](../02-interfaces/motion.md)

## 資料與其他功能的關聯

桌面[背景選圖視窗](../02-interfaces/background-picker.md)可從未標記待刪除的產出建立單張背景或加入幻燈片。

`POST /api/desktop` 的 `cull` 寫 `records` 裡的 `image.data.cull`，值為 `new/keep/trash`；`POST /api/review` 可寫收藏；同一桌面端點的 `promote` 建立同角色的 `Synthetic` 圖，保留 lineage，並排入 `task=tag`、`fillEmpty: true` 的標註任務。`POST /api/deleteImages` 清理記錄、縮圖與符合命名規則的 ComfyUI 產出；監控仍可保留任務。

## 限制與已知問題

生成回合與素材依圖片 ID 共用保留狀態。開啟清空待刪除的確認框後，若另一頁已保留、移動或重新標記同一張圖，確認時會略過並顯示數量。輪次內永久刪除的成品會離開選圖清單。[跨頁資料同步](../06-operations/catalog-sync.md)

快捷鍵限定挑片畫面：A／← 上一張、D／→ 下一張、W／↑ 保留、S／↓／Delete 淘汰、X 取消標記、F 收藏、C 比較、Esc 離開。淘汰可還原，真正刪除是另一項操作。

## 程式入口

[OutputsView.vue](../../desktop/ui/src/components/assets/OutputsView.vue)、[CullMode.vue](../../desktop/ui/src/components/assets/CullMode.vue)、[AssetDetailsPanel.vue](../../desktop/ui/src/components/assets/AssetDetailsPanel.vue)、[desktop_api.py](../../backend/desktop_api.py)、[image_deletion.py](../../backend/image_deletion.py)。

同一批產出搬回先前的角色時，搬移交易會撤銷目的地原圖及縮圖的清理項目。即使前一次清理因占用而延後，仍可從新歸屬開啟成品。
