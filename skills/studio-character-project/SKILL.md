---
name: studio-character-project
description: 在 Windows 本機 AI Character Studio 以角色名、文字設定、官方立繪或二創參考圖建立角色專案、整理辨識特徵，並準備可在縮圖選擇器使用的參考圖。
---

# 角色建檔與參考圖

對照使用者給的文字與畫面，整理髮型結構、眼睛、服裝分層和代表性配件。分開描述固定特徵、隨場景改變的元素與仍待確認的細節。角色有不同造型時，依使用者指定的版本建檔。只有角色名時可先建立文字專案，把無法確認的外觀標成待確認；作品同名、足以選錯角色時再詢問。

在此工作站以 `C:\AI Image\AICharacterStudio\runtime\comfy-env\Scripts\python.exe` 執行本技能的 `scripts/project.py <project.json>`。如果本機 8190 尚未啟動，使用工作站的 `scripts/start.ps1 -NoBrowser`。工具會透過本機 API 建檔與匯入，印出角色 ID 與各圖的 ID，供生成配方使用。

```json
{
  "character": {
    "game": "作品名稱或使用者的原創專案名", "name": "角色名與造型", "trigger": "project_slug",
    "core": "concise English identity anchors", "negative": "design-specific failure modes",
    "hair": "髮型", "eyes": "眼型與顏色", "outfit": "服裝層次", "items": "代表性配件",
    "fixed": "辨識特徵", "editable": "可變設定", "unknown": "待確認設定", "source": "來源及已知授權"
  },
  "images": [
    {"path": "sheet.png", "source": "Official", "origin": "實際來源",
     "views": [{"name": "front", "box": [10, 5, 310, 805]}]}
  ]
}
```

路徑可相對於 JSON。沒有圖片時使用空陣列。先檢視實圖與像素尺寸，再為多視圖指定不切到髮梢、手腳或衣襬的框；座標依序為左、上、右、下，右下為不含邊界的像素位置。單人原圖可略過 `views`。每張擷取圖會連到同一張母圖，日後劃分訓練與驗證資料時能追溯來源。

依素材實際來源選 `Official`、`Synthetic` 或 `Corrected`。使用者提供的 AI 重建設定稿用 Synthetic，來源未確定時在 origin 記錄已知資訊，分類有歧義時先確認或只建文字專案。Trigger 是專案自訂識別詞，未訓練前靠參考圖和可見特徵維持身分。工具會重用同作品、角色名、Trigger 的既有專案，保留其人工編修內容。需要更新時保留其他欄位再用工作室的角色編輯操作。

交付時告知縮圖名稱、建議起手視角、專案入口與仍待確認的設計。若同時要求出圖，帶入剛取得的角色與參考圖 ID；審核狀態與是否納入訓練依使用者的實際決定處理。
