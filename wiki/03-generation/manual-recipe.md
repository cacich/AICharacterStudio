---
category: 03-generation
summary: 編排提示詞模板、採樣與批次變體
keywords: [手動配方, 提示詞模板, 批次變體, seed]
---

# 手動配方、提示詞模板與批次變體

手動配方可將提示詞分欄編寫、保存模板，並在一次送出時依規則產生多張變體。

## 入口

桌面「功能大廳 → 圖片生成」的 `/desktop/#/generate`，在右上角選「手動配方」。提示詞區的「Prompt Builder」開啟編輯抽屜，變體面板位於同一畫面。

在角色卡下方的「目前造型」可直接換裝。選到的服裝提示詞立即帶入手動配方，也會在按「套用角色核心」時讀取。[角色造型](../04-assets-and-refs/character-outfits.md)

## 使用流程

1. 選模型、角色與採樣參數，再開 Prompt Builder。模型清單在三個內建模型下方列出「已下載的模型」，選了之後多一項「CLIP 跳過層數」，LoRA 挑選視窗可以只看相容的 LoRA。[已下載的模型與模型家族](checkpoint-models.md)可填寫 Quality、Identity、Appearance、Outfit、Expression、Action、Environment、Camera、Shot、Lighting、Style、Negative 十二欄。套用角色設定時，Identity 會帶入角色核心及[目前造型](../04-assets-and-refs/character-outfits.md)的提示詞，Negative 帶入角色負向提示詞。換到 Krea 2（內建或已下載的 Krea 2 家族檔案）時，負向框若是空的會填入 Krea 2 的預設負向字串；CFG 為 1 時採樣參數多一項「負向強度」（預設 4），控制 NAG 推離負向內容的力道，0 表示不使用負向提示詞。[Krea 2 的負向提示詞](generation.md)
2. 可將目前各欄存成具名模板。載入模板時優先沿用編輯中的 Identity。按組合後，系統按欄位順序重寫主提示詞；只有 Negative 有內容時才更新負向提示詞。
3. 在變體面板輸入各張要追加的文字與任務數，設定每批張數。送出時把每個變體接在主提示詞後，按「變體任務數 × 每批張數」展開，為每張建立一筆任務。
4. 手動配方送到 `POST /api/desktop`（`op=queueRound`）後，依回傳的 job ID 建立本輪結果。可以從生成頁或任務監控查看每張進度。送出期間按鈕停用，連按只會排入一輪；送出失敗時左下角顯示原因，按鈕恢復可用。生成方式缺少必要的圖時不會送出，見[圖片生成](generation.md)的「生成方式需要的圖」。

生成方式的選項下方會列出這個方式需要的圖（例如「需要：來源圖」）。會送進採樣器的圖片格標「送進生成」，必要而還沒放的格子標「必要」並以提醒色框出。放了圖、但目前的生成方式用不到的格子，改列在「只給助手看的圖」；風格參考在 Anima 可以直接按「當來源圖（圖生圖）」或「當動作參考」拿來生成。

送出鈕上方的清單列出目前還不能生成的原因，每項附可以一鍵套用的修正；有任何一項時送出鈕停用。清單內容與方案卡相同，規則見[模型能力表與生成前檢查](generation-capabilities.md)。

比例按鈕換算出的寬高不會超過模型的尺寸上限，也不會低於 128，並維持 16 的倍數。基底模型與目前模型不同的 LoRA 不能開啟，已經開著的仍可關閉。

在局部重繪模式選好來源圖後，按「繪製遮罩」可用筆刷標記重繪範圍。也可以在大圖的標記工具按「轉成遮罩重繪」，直接開到這裡的 Anima 局部重繪，見[圖片標記](../04-assets-and-refs/image-annotations.md)。內建的局部重繪會把遮罩外擴 6 像素再重繪，解碼後用 12 像素柔邊的遮罩把結果貼回原圖，遮罩外的像素維持原圖，不會被 VAE 重新編碼而變質。按取消或 Esc 會收起視窗並保留原來源圖。按「套用遮罩」會等待 PNG 上傳成功，再收起視窗並更新配方，上傳失敗時保留筆跡供重試。[桌面彈窗退場](../02-interfaces/motion.md)

## 資料與其他功能的關聯

從參考資源帶入後，「工作流」選單中的結構描述與「內建配方」會標示目前配方的模型。重選同一個結構描述會保留模型與採樣設定；改選已存工作流則套用該版本的設定。

桌面模板由 `POST /api/desktop`（`op=meta`）保存於 `workspace/database/studio.sqlite` 的 `desktop_meta` 表，鍵為 `kind=templates, id=all`。生成任務寫入同一資料庫的 `records(kind=job)`。角色檔案提供核心提示詞；對話與手動介面共用目前配方。資料庫中另有角色層級的 `template` 紀錄，見[儲存說明](../01-architecture/storage.md)。

## 限制與已知問題

每個變體在介面可設 1 至 20 筆任務，展開後每輪上限 128 張，主提示詞須有內容。指定非負 seed 時，第一張用該值，之後逐張加一。要以**完全相同的 seed** 比較不同提示詞，可分次送出單張。比較同一 LoRA 不同強度的效果，可用 LoRA 詳情的[效果預覽](../05-training/loras.md)。

## 程式入口

[手動配方畫面](../../desktop/ui/src/components/generate/GenManual.vue)、[提示詞編輯器](../../desktop/ui/src/components/generate/GenBuilder.vue)、[變體展開與送出](../../desktop/ui/src/data/generateStore.ts)、[模板同步](../../desktop/ui/src/data/catalog.ts)、[後端操作](../../backend/desktop_api.py)。

提示詞模板的變更會更新其他分頁的模板清單。已選工作流保留版本 ID，若該版本已移除，需重新選擇再排程。

桌面提示詞標籤支援半形逗號、全形逗號與換行，會去除前後空白及空項目。試產差異比對、素材標籤、LoRA 觸發詞及參考作品的正向標籤沿用相同規則。
