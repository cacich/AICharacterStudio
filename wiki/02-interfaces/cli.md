---
category: 02-interfaces
summary: 從命令列建立角色、分鏡與任務
keywords: [CLI, 角色建檔, 分鏡, 命令列]
---

# 角色建檔與分鏡命令列

專案內提供兩個可重用的 Python 入口，以規格 JSON 建角色與素材，或產生分鏡配方、保存模板與排程。

## 入口

由專案根執行 `python skills/studio-character-project/scripts/project.py <spec.json>` 或 `python skills/studio-character-shot/scripts/shot.py <spec.json>`。這些是 CLI 入口，與工作站通訊使用 `http://127.0.0.1:8190/api/`。

## 使用流程

1. 建檔工具讀規格的 game、name、trigger，比對現有角色或新建，依規格匯入原圖。多視圖可給裁切框，產物保留 parent 關聯。
2. 分鏡工具將 Quality、Identity、Appearance、Outfit 等分段組成正向及負向 prompt，預設僅輸出配方。
3. 提供角色 ID 時，`--save-template` 可儲存模板，`--render` 會送出任務；`--status <jobId>` 查該角色的狀態、進度或結果。

## 資料與其他功能的關聯

建檔工具以 `GET /api/records` 找角色與既有圖片，必要時用 `POST /api/character` 建檔，並以 `POST /api/import` 傳入圖片。分鏡工具在 `--save-template` 時寫入或重用 `records(kind=template)`，在 `--render` 時以 `POST /api/enqueue` 建立 `records(kind=job)`。`--status` 讀取該角色的任務紀錄。

## 限制與已知問題

建檔的裁切框須位於原圖內。分鏡工具有固定可用欄位，`--render` 與 `--status` 互斥。單獨執行分鏡腳本時，配方只輸出到終端。儲存模板或送出任務時，對應的提示詞會傳給本機 Studio 並保存。

## 程式入口

[project.py](../../skills/studio-character-project/scripts/project.py)、[shot.py](../../skills/studio-character-shot/scripts/shot.py)、[studio.py](../../backend/studio.py)。
