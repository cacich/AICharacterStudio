---
category: 04-assets-and-refs
summary: 挑片、標記待刪除及回用生成參數
keywords: [我的產出, 挑片, 待刪除, 重用參數]
---

# 我的產出與挑片

整理生成結果、查看實際參數、保留或標為待刪除，並將適合的產出加入訓練素材。

## 入口

素材整理 → 我的產出 `/desktop/#/assets/outputs`；按「開始挑片」到 `/desktop/#/assets/outputs/cull`，挑片畫面的頂列標題是「挑片」（`nav.cullTitle`），返回鈕仍回我的產出。

## 挑片範圍

「開始挑片」旁的數字是目前篩選結果的總張數。未篩選或直接開啟挑片網址時，依產出清單順序從第一張開始，包含未整理、保留與待刪除。若只想處理未整理的圖，先點「未整理」。只選「保留」也能開始挑片。右側「這一批」的挑片按鈕仍限該批全部產出。

從按鈕進入時會記住這次的圖片 ID。修改整理狀態或收藏不會讓圖片離開這次挑片，回到清單才套用新的篩選結果。其他分頁永久刪圖後，挑片會盡量維持目前的圖片，整份清單都被刪除時返回「我的產出」。進入時若全都已整理，可以直接檢視，不會被完成提示遮住。

產出牆只建立可視列和前後緩衝列的卡片。開啟側欄或改變視窗大小時盡量保留正在看的圖片，挑片期間暫停背景作品牆的排版，返回時沿用捲動位置。底部縮圖列保留完整捲軸，依每張圖的寬高比定位，在可視範圍左右各預留約 400 px。連續換圖會先顯示當張縮圖，停下來才載入[原圖](../02-interfaces/image-zoom.md)。

## 使用流程

1. 依文字、整理狀態、收藏、角色、模型、工作流或 LoRA 篩選。方格等比例置中裁切。超過 64 張時，先讀可視區與前後緩衝列的本機縮圖，快速捲動時就能提早顯示。點一下圖片會選取並打開右側資訊欄，可查看生成參數或帶回配方；再點同一張，或點資訊欄上方的圖，才開啟放大檢視（和訓練素材相同）。缺少可用縮圖的舊素材會使用原圖。一張產出都沒有時顯示「還沒有產出」與「去圖片生成」；篩選後沒有結果時有「清除篩選」。
2. 開啟右上刪除模式，點圖直接加入待刪除。挑片模式可釘住一張並排比較；標為保留或待刪除後會前往下一張。點挑片中的大圖會開啟放大檢視，可左右切換。右側「這一批」的「未保留的標為待刪除」是一般按鈕，只把這一批還是「未整理」的圖標成待刪除，可以復原；這一批沒有未整理的圖時停用。
3. 有待刪除的圖時，篩選列右側會出現「待刪除 N 張」「全部復原」「清空待刪除」，不蓋在圖上。按「清空待刪除」執行永久刪除。或選產出「加入訓練素材」：後端以 `promotedFrom` 和 `promoted` 連回原圖與素材，並自動送出一個 WD14 標註任務，完成時把建議填進新素材的 caption；同一張產出再按一次只回傳既有素材，不會重複標註。加入後右側面板的按鈕變成「在訓練素材查看」，點下切到該角色並選中由這張產出加入的素材（實際模式等目錄同步到該圖後才選中），返回鈕顯示「回到我的產出」。「帶回圖片生成」同樣以 `travel()` 跳轉，返回鈕回到我的產出。
4. 產出其實屬於另一個角色時（例如在「自由創作」用別人的提示詞與角色 LoRA 生成），先在角色管理建立該角色，再選圖後在右側「這一批」按「移到其他角色」，於移動視窗挑角色。同一批生成的圖與生成任務一起歸到新角色，圖檔搬到新角色的資料夾（核對雜湊後，舊檔交由清理），生成參數、配方、挑片狀態與收藏保留；已加入訓練素材的副本留在原角色，原角色指向這批圖的立繪設定會清除。排隊或執行中的任務、不能移到「自由創作」。

整批產出移動期間會鎖定取消與確認，作業結束後收起移動視窗。[桌面彈窗退場](../02-interfaces/motion.md)

「帶回圖片生成」和在「修改既有的圖」選此產出，都會讀圖片保存的生成參數。原任務的模型檔、工作流版本、採樣器與排程器、LoRA 的模型及 CLIP 權重、第二階段設定會一併帶入。

單張標記後可以立即換圖，縮圖會提示儲存中或失敗。按「查看」可回到未存好的圖，按「重試」只重送失敗項目。「全部復原」與同批標記共用批次請求。另一分頁已修改或搬移圖片時，保留最新狀態並顯示衝突張數。

「清空待刪除」確認框在退場後才送出刪除請求。退場中再次確認只會執行一次。[桌面彈窗退場](../02-interfaces/motion.md)

## 資料與其他功能的關聯

桌面[背景選圖視窗](../02-interfaces/background-picker.md)可從未標記待刪除的產出建立單張背景或加入幻燈片。

桌面統一使用 `POST /api/desktop` 的 `cullBatch`（單張也傳一筆）。後端另保留舊介面使用的 `cull`。兩者都寫入 `image.data.cull`（`new/keep/trash`）及 `cullVersion`。`POST /api/review` 寫收藏。`promote` 建立同角色的 `Synthetic` 訓練副本，保留 lineage 並排入 `task=tag`、`fillEmpty: true` 的標註任務。

永久刪除會清除圖片、縮圖、同一圖片的顯示版快取及能確認歸屬的 ComfyUI 副本。同一任務還有成品時，歷史保留其餘成品與配方。刪掉最後一張時，會移除該筆已完成的生成任務、任務目錄與相關選圖位置，之後無法從該筆歷史重現。對話文字、獨立加入的訓練素材與訓練快照仍保留。[刪除流程](../01-architecture/flows.md) · [歷史清理](../../backend/image_history.py)

## 限制與已知問題

生成回合與素材依圖片 ID 共用保留狀態。開啟清空待刪除的確認框後，若另一頁已保留、移動或重新標記同一張圖，確認時會略過並顯示數量。輪次內永久刪除的成品會離開選圖清單。[跨頁資料同步](../06-operations/catalog-sync.md)

快捷鍵限定挑片畫面：A／← 上一張、D／→ 下一張、W／↑ 保留、S／↓／Delete 待刪除、X 取消標記、F 收藏、C 比較、Esc 離開。標為待刪除可還原，真正刪除是另一項操作。

## 程式入口

[OutputsView.vue](../../desktop/ui/src/components/assets/OutputsView.vue)、[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)（頂列標題）、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[FilterMenu.vue](../../desktop/ui/src/shared/components/FilterMenu.vue)、[assetTiles.css](../../desktop/ui/src/shared/assetTiles.css)、[handoff.ts](../../desktop/ui/src/data/handoff.ts)、[CullMode.vue](../../desktop/ui/src/components/assets/CullMode.vue)、[AssetThumbnail.vue](../../desktop/ui/src/components/assets/AssetThumbnail.vue)、[AssetDetailsPanel.vue](../../desktop/ui/src/components/assets/AssetDetailsPanel.vue)、[desktop_api.py](../../backend/desktop_api.py)、[image_deletion.py](../../backend/image_deletion.py)。

[標記佇列](../../desktop/ui/src/data/outputMarks.ts) · [儲存狀態](../../desktop/ui/src/components/assets/MarkStatus.vue) · [大量圖片測試](../06-operations/desktop-performance.md)

同一批產出搬回先前的角色時，搬移交易會撤銷目的地原圖及縮圖的清理項目。即使前一次清理因占用而延後，仍可從新歸屬開啟成品。
