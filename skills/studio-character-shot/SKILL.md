---
name: studio-character-shot
description: 為本機 AI Character Studio 與 Anima 設計角色二創分鏡、具體英文正負提示詞及採樣參數，可依角色名稱、文字或圖片工作，並在使用者要出圖時實際生成與檢視。
---

# 角色分鏡與生成

先辨別需求是「給配方」還是「幫我出圖」。只要配方時可直接交付英文 Positive／Negative、中文鏡頭說明、參考圖用途及參數，不必已有專案或運行工作站。要實際出圖時，由 8190 的 `/api/records?character=` 查作品和角色，再用角色 ID 查可用圖片、服裝及姿勢。若有附件，目視確認實際畫面；同名角色以作品或可見特徵消歧。使用既有角色或依任務授權建檔。

## 設計一個可拍攝的瞬間

把使用者的情境落到具體動作。交代人在何處、正在做什麼、視線落在哪裡、身體朝向，以及畫面要讓觀者看清哪個身分特徵。依鏡位描述實際可見的配件。換裝時寫出替換後的衣著；使用者只點名角色時可提出一個可修改的場景試案。

讓環境與光線有因果，例如雨後玻璃透進左側冷天光、室內桌燈在右側袖緣留一道暖光。指定景別、拍攝高度、視角、主體在畫面的位置、焦點及前後景清晰度。焦段與光圈是視覺語彙，搭配「雙眼與髮飾清楚，後排書架模糊」一類結果描述。避免同時要求大特寫與鞋子入鏡，或用同一隻手執行兩個動作。

Negative 對應這一鏡的失敗形式，例如多視圖殘留、髮型被換成全束雙馬尾、手指黏在道具、文字水印。只在確有必要時壓制背景虛化或某種特徵，以免與場景或換裝要求衝突。

## 圖像與採樣

- 有角色圖時用 reference 與適合鏡頭的一張單人圖。正面、側面、背面的選擇取決於要保留的輪廓。只有文字時用 text，把身分特徵寫進 Positive。
- 有姿勢圖時使用 `pose` 的素材 ID。自己的姿勢圖可先於生成頁「姿勢 → 匯入本機圖片」加入，或用 `POST /api/import` 傳角色 ID、`referenceType: "pose"`、原檔名與 Base64 bytes。保留與圖一致的一句姿勢說明。沒有圖就描述重心、手勢及視線。姿勢圖重繪幅度約 0.78 可作起點；要更貼近底稿可降低，若帶出灰色人偶線條則提高。
- 服裝素材填 `outfit` ID。角色優先模式要同時提供 `outfitGuide: "description"` 和 `outfitText`；要合用兩張原圖則填 `"image"`。將手動服裝或姿勢描述放在專用欄位或 Positive 其中一處，以便重用。
- 單張試稿可從 er_sde、simple、約 28–30 steps、CFG 4.5、batch 1 起步。依景別選比例，例如直幅 640×832。參考模式可先試 guidance 4.5、reference_strength 1.0。用已記錄的 seed 比較單一調整；參數是起點，依實際輸出修正。

## 保存與執行

使用工作站 Python 執行本技能的 `scripts/shot.py <shot.json>`，預設只組合與列印配方，可離線。JSON 的頂層為 `name`、`character`（角色 ID）、`blocks`、`settings`。blocks 對應工作室的 Quality、Identity、Appearance、Outfit、Expression、Action、Environment、Camera、Shot、Lighting、Style、Negative。settings 接受 seed、採樣與參考設定，包含 `reference`、跨專案時的 `referenceCharacter`、`pose`、`outfit`、`poseDenoise` 及選用的 LoRA。若沒有角色圖，略過 reference。

需要保存文字模板時加 `--save-template`；實際出圖加 `--render`，兩者可合用。取得任務 ID 後用 `shot.py <shot.json> --status <job-id>` 查詢原任務直至 done 或終止。若提交時連線中斷，先查任務紀錄確認是否已入列。完成後打開實際圖片，對照辨識特徵、動作、構圖與光向，指出成功與偏差，回傳成品連結。需要重現完整參數時由圖片審核頁「重用生成參數」載入；Prompt Builder 的模板只保存文字分組，參考模式的「略過外觀」選項也會影響重新組合。
