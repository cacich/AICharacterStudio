---
category: 04-assets-and-refs
summary: 指定生成用的角色、服裝與姿勢參考
keywords: [選圖器, 角色參考, 服裝參考, 姿勢參考]
---

# 生成用角色、服裝與姿勢參考

把角色圖片及可重用的服裝、姿勢圖指定給生成配方。

## 入口

一般網頁 `/#/generate` → 視覺參考選擇器；桌面 `/desktop/#/generate` → 參考槽與圖片選擇器。

## 使用流程

1. 選角色或來源圖。網頁選圖器可按角色查圖片；桌面可從既有圖片、外部作品或上傳取得槽位來源。
2. 桌面與網頁的動作／服裝槽可直接搜尋[本機圖庫](reference-galleries.md)，選擇已匯入的圖片。僅有目錄的項目可匯入本機檔或明確選擇從原站取得單張。桌面的 AI 對話設定也提供這兩個槽。在換角視窗從服裝庫選定的圖會先顯示為可移除的草稿縮圖，確認送出後隨換角要求提供給助手，並保存到生成方案的服裝槽。
3. 調整參考強度、服裝描述、模式後送出；後端先驗證來源類別與角色歸屬，再由 worker 將圖上傳給 ComfyUI。

## 資料與其他功能的關聯

資料表 `records` 區分角色 `image` 和全域 `reference`，外部圖庫只能產生 `pose/outfit`。桌面 `POST /api/desktop` 的 `upload` 與 `slot` 還支援對話附件。全域參考原檔寫在 `workspace/references/<類別>/`。來源圖以 `reference` 和可選 `referenceCharacter` 查角色圖片，服裝與姿勢以對應 `reference` 紀錄 ID 查。

## 限制與已知問題

離線時可查完整索引及使用已匯入的圖片。首次從原站取得某張圖需要連線。非 Anima 內建模式不接受這些影像槽作採樣輸入；AI 協作依附件改編提示詞屬另一流程。

## 程式入口

[VisualReferencePicker.vue](../../frontend/src/components/VisualReferencePicker.vue)、[GenImagePicker.vue](../../desktop/ui/src/components/generate/GenImagePicker.vue)、[GenSlot.vue](../../desktop/ui/src/components/generate/GenSlot.vue)、[gallery_picker.py](../../backend/gallery_picker.py)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)。

跨角色選圖清單會隨來源資料更新。一般網頁送出使用來源圖的配方前會核對圖片仍屬於該角色。
