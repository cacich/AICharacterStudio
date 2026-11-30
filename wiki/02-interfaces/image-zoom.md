---
category: 02-interfaces
summary: 在大圖檢視中縮放與拖曳
keywords: [大圖檢視, 放大, 切換圖片, 滾輪, 拖曳]
---

# 大圖縮放與拖曳

先從桌面或一般網頁的縮圖開啟大圖。桌面「圖片生成 → AI 協作」的生成方案卡也能點選參考圖縮圖，開啟該版方案的原圖。檢視器會等比例顯示整張圖片。

- 點一下想看的位置，以該處為中心放大到初始檢視的兩倍。放大後再點一下，回到整張圖片置中的檢視大小。
- 將游標移到細節上，向上滾動放大、向下滾動縮小。縮到初始比例時，圖片會重新置中。
- 放大時按住滑鼠左鍵拖曳可以移動畫面，放開後停在目前位置。切換圖片會回到新圖片的初始大小。
- 桌面共用檢視器另有「原始大小」按鈕，可將縮小顯示的原圖切到原始像素大小。圖片原本就能完整放入視窗時，按鈕顯示「放大」。
- 標記圖片時按 Esc 會先回到檢視器，再按一次才關閉。在角色作品按「設為立繪」，會先收起大圖，再開啟立繪取景。[桌面彈窗退場](motion.md)
- 桌面共用檢視器有多張圖時，圖片左右兩側有淡色、無外框的箭頭，滑過時變清楚；也可按左右方向鍵或 A、D 切換上一張、下一張。底部顯示「目前 / 總數」「標記」「放大 ×2」「放大 ×4」與「交給 Gemini」（對話附件只有「標記」），在標記中或輸入框裡按鍵不會換圖。[只放大不重畫](../03-generation/upscale.md) · [交給 Gemini 精修](../03-generation/gemini-handoff.md)
- 素材整理各區都能在檢視器裡左右切換：我的產出與訓練素材切換目前篩選出的圖，挑片模式切換這次挑片的所有圖（切到哪張，挑片就停在哪張），動作與服飾一覽切換目前篩選結果（跨頁時清單跟著翻頁並選取），角色檔案的「角色作品」切換同一區（角色作品或訓練素材）的圖，底部另有「設為立繪」。

桌面的生成結果、對話附件、素材展示與角色作品使用[共用檢視器](../../desktop/ui/src/components/OutputViewer.vue)。以 `data-image-zoom` 標記的圖片由 [ImagePreview.vue](../../desktop/ui/src/components/ImagePreview.vue) 開啟；只顯示一張大圖的區塊可在同一元素加 `data-image-list`（JSON：`[{ src, name }]`）提供可切換的清單，外層加 `data-image-owner` 時，換圖會送出 `imagepreviewselect` 事件讓該區塊跟著選取。[參考作品](../../desktop/ui/src/views/ReferencesView.vue)、[生成示意圖](../../desktop/ui/src/components/generate/GenLightbox.vue)及[一般網頁大圖](../../frontend/src/components/Lightbox.vue)也使用同一個[縮放元件](../../frontend/src/components/ImageZoomStage.vue)。
