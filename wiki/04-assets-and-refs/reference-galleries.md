---
category: 04-assets-and-refs
summary: 離線搜尋與匯入動作及服飾素材
keywords: [動作一覽, 服飾一覽, 姿勢庫, 服裝庫, 匯入]
---

# 動作一覽與服飾一覽

兩個圖庫提供離線的素材索引、搜尋與選圖。姿勢按動作和視角編目，服裝使用不含人物的二次元穿搭參考。已載入本機的圖片可在桌面各選圖入口重複選用。

## 入口與操作

1. 桌面「素材整理」左下進入動作一覽 `#/assets/poses`，右下進入服飾一覽 `#/assets/outfits`。產圖頁的姿勢或服裝槽也會開啟同一個圖庫元件。桌面生成對話的「保留構圖、替換角色」可按「從服裝庫選擇」，搜尋後可在加大的選圖視窗查看完整圖片與說明。底部中央可翻頁，右下角「使用這張圖」會套用選取項目。清單與長說明可獨立捲動。
2. 以名稱、編號、中文、原文或英文關鍵詞搜尋，可按來源、分類及是否已有本機圖片篩選。動作另有體系、角度與「按姿勢分組」。點選分組後可切換符合篩選條件的視角。
   一覽頁的工具列使用全站共用的搜尋框（含清除鈕）、`.tchip` 切換鈕與斜切按鈕，左右邊距與其他清單頁同為 `--gutter`。第一列依序是搜尋、筆數與「匯入其他來源」；第二列是「按姿勢分組」（僅動作）、「已有本機圖片」兩個切換鈕，以及來源、體系、分類、角度的下拉（`UiSelect`，體系與角度僅動作），已選條件的下拉以主色框標出；按「匯入其他來源」時表單展開成第三列。筆數平常顯示「N 筆」，有篩選時顯示「符合數 / 全部 筆」，分組時顯示「N 組」。選圖模式（生成頁的選圖面板、服裝替換彈窗）的工具列收成一列、邊距較小，沒有「匯入其他來源」，筆數放在頁碼列左側。介面文字放在 `i18n/sections/gallery.ts`，跟著語言切換。
3. 一覽頁以緊貼圖格顯示縮圖，只有文字索引的項目顯示編號與名稱。每頁筆數依清單區域放得下的欄數與列數決定，先填滿目前畫面再排到下一頁；視窗或詳情欄改變寬度時重新換算，並停在原本第一筆或選取項目所在的頁。有圖的格子是正方形、只有文字的格子較矮，以最矮的一列估算；剩餘高度超過三分之一列就多放一列，因此頁面可能需要稍微捲動，底部不會空出將近一整列。點選素材會顯示來源、編號與描述。有本機圖時顯示圖片。桌面一覽頁再點一次已選取的圖格，或點詳情中的圖片，會開啟放大檢視，可左右切換目前篩選結果，清單跟著翻頁並選取；僅有索引時可從本機加入檔案，或按「從原站取得這張圖」連線取得選中的單張原圖。下載或匯入完成後，選圖器中的「使用這張圖」會回填目前的槽。
4. 若要加入另一位整理者的素材，在一覽頁按「匯入其他來源」，填寫來源名稱、分類及關鍵詞再選一張本機圖片。不同來源可共用搜尋頁，同一類型的相同圖片以 SHA-256 共用圖檔。

「從原站取得這張圖」會在背景使用本機 Microsoft Edge，依編號開啟原站預覽並核對下載連結。動作素材會核對到所選視角。等待時詳情顯示下載狀態，成功後顯示本機圖片與儲存提示。若原站無回應、連結與編號不符或下載失敗，原因會顯示在同一張圖的按鈕下方，可再次點擊或從本機加入檔案。

## 來源與儲存

| 類型 | 原始資料與文字索引 | 本機目錄 |
| --- | --- | --- |
| 姿勢 | ギア的 [AI Pose Gallery](https://ai-pose-gallery.pages.dev/) 與 [Anhao 中文索引](https://github.com/anhao/ai-pose-gallery-zh/blob/main/data/pose-zh.json) | `configs/reference-galleries/pose.json` |
| 二次元服裝 | ギア的 [AI Costume Anime Gallery](https://ai-costume-anime-gallery.pages.dev/) 與 [Deeyu 中文索引](https://github.com/Deeyu/ai-costume-gallery-zh/blob/main/costume-anime/data/costume-zh.json) | `configs/reference-galleries/anime.json` |

Windows 下以 `runtime\comfy-env\Scripts\python.exe scripts/build-reference-catalogs.py` 更新內建文字目錄。腳本以原站公開頁面的 ID 為準，合併翻譯、原文、分類與原圖網址，不讀取圖片。兩站的注意事項允許逐張作創作參考，禁止批次下載圖片。未存的圖片需個別取得後才能離線預覽與套用。

可將其他整理者的 JSON 索引放進 `workspace/reference-catalogs/*.json`。每份含唯一的 `source`、顯示名 `label`、類型 `kind`（`pose` 或 `outfit`）與陣列 `items`。每項必填 `id` 與 `name`，可附 `category`、`keywords`、`aliases`，多角度資料可附 `family`、`group`、`angle`。同一來源內 ID 唯一。自訂索引可在詳情從本機加入單張圖片。

圖片由 `records(kind=reference)` 保存，原檔位於 `workspace/references/pose/` 或 `outfit/`，縮圖在 `workspace/references/thumbs/`。目錄項以 `<source>:<id>` 連結到參考圖紀錄的 `galleryKeys`。舊圖依原圖網址對應，其他本機圖列在自己的來源。從其他介面另存的姿勢或服裝參考有獨立紀錄與檔案，移除外部作品不會連帶刪除這份副本。

## 涉及檔案與關聯

[共用圖庫元件](../../desktop/ui/src/shared/components/ReferenceGallery.vue)（介面文字在 [gallery.ts](../../desktop/ui/src/i18n/sections/gallery.ts)，下拉使用 [UiSelect.vue](../../desktop/ui/src/shared/components/UiSelect.vue)）經 `POST /api/desktop` 的 `referenceGallery` 與 `referenceGalleryImport` 讀取目錄及建立圖片關聯。[圖庫後端](../../backend/reference_gallery.py) 在本機合併索引與參考圖紀錄。[桌面選圖器](../../desktop/ui/src/components/generate/GenImagePicker.vue)讀取同一份參考圖。選用後的模型限制見[生成用視覺參考](visual-references.md)。

其他分頁匯入動作或服飾後，已開的同類圖庫會重讀本機圖片與匯入標記。在檔案系統移除或還原本機原圖，也會在目錄版本檢查後更新標記。
