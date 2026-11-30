---
category: 03-generation
summary: 複製圖片與提示詞給 Gemini 修圖再匯回
keywords: [交給 Gemini, 精修, Nano Banana, 三視圖, 修正素材]
---

# 交給 Gemini 精修

把圖片、角色原作與預先寫好的提示詞交給本機的 Gemini（Windows 版）修圖，使用 Gemini 訂閱的產圖額度，不經過 API。修好的圖貼回工作站，存成同角色的「修正」訓練素材。

## 入口

- 桌面共用檢視器底部的「交給 Gemini」：交出目前這張圖。
- 圖片標記中的「標記交給 Gemini」：交出含標記的副本，範本預設為「依標記修改」。[圖片標記](../04-assets-and-refs/image-annotations.md)

對話附件不屬於角色，不提供這兩個入口。

## 使用流程

1. **圖片**：視窗列出圖 1（這張圖或標記副本），以及這個角色在[試產對照](../04-assets-and-refs/character-test.md)設定的原作圖（沒設定過時用立繪），最多四張。逐張按「複製」，到 Gemini 按 Ctrl+V 貼上。Gemini 一次貼一張。
2. **提示詞**：選範本，可在「補充說明」寫具體要求，下方文字框可直接修改，再按「複製提示詞」。範本會帶入角色名稱與作品。

   | 範本 | 用途 |
   | --- | --- |
   | 依原作修正 | 保留圖 1 的構圖、光影與畫風，只把角色外觀改成和原作一致。 |
   | 依標記修改 | 依圖上的圈選、線條與文字修改，完成後去掉標記，其他區域不變。 |
   | 三視圖設定稿 | 依參考圖畫正面、側面、背面全身並排的設定稿，16:9。 |
   | 元素拆解設定集 | 中央全身立繪，四周排列服裝分層、配件、材質特寫與隨身物品，16:9。 |

3. **貼回結果**：在 Gemini 複製修好的圖，回到這個視窗按 Ctrl+V，或把檔案拖進來、用「選擇檔案」。確認預覽後按「存成修正素材」。
4. 存好後會自動送出 WD14 標註，完成時填進 caption。之後可在訓練素材審核，也能當作[只放大](upscale.md)或局部重繪的來源圖。

## 資料與其他功能的關聯

- 開啟視窗時送 `POST /api/desktop` 的 `handoffContext`（`id`），取回角色名稱、作品與原作圖 ID。
- 存回時送 `importRefined`（`id`、`bytes`、`name`、`tool`、`template`）。後端以 `image_record` 建立同角色的 `Corrected` 圖片，`origin` 寫「Gemini 精修，來源 <原檔名>」，另記 `refinedFrom`（來源圖 ID）、`refineTool` 與 `refineTemplate`，再排入 `fillEmpty` 的 WD14 任務。
- 新素材狀態為待審核，存在 `workspace/characters/<characterId>/corrected/`。

## 限制與已知問題

- 工作站不會開啟或操作 Gemini；圖片與提示詞都要自己貼。
- 剪貼簿不允許寫入時，「複製」改為下載 PNG，可把檔案拖進 Gemini；提示詞則改為選取全文，請按 Ctrl+C。
- 貼回只接受 PNG、JPEG、WebP、BMP，單張上限 50 MP。
- Gemini 反覆修改同一張圖會越改越糊，建議同一張只修一到兩次。

## 程式入口

[GeminiHandoff.vue](../../desktop/ui/src/components/GeminiHandoff.vue)、[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[ImageAnnotationEditor.vue](../../desktop/ui/src/components/ImageAnnotationEditor.vue)、[desktop_api.py](../../backend/desktop_api.py)（`handoffContext`、`importRefined`）、[character_test.py](../../backend/character_test.py)（`reference_ids`）、[check-desktop.py](../../scripts/check-desktop.py)。
