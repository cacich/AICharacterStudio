# 工作站架構

所有權重集中在 shared_models，ComfyUI 透過 configs/paths.yaml 讀取；Kohya 直接引用同一個檔案。推論使用 ComfyUI 的本機 API，編輯工作流可用原生節點介面。角色工作區與上游程式位於不同目錄。程式更新時保留 workspace 與 shared_models。

推論端固定到 ComfyUI 0.46.0，提交 b27006af3d753e4a94cd703d9a2432b68a7e6865。僅載入 ArcAnima 參考圖節點 f02d54dd34593b4d4ce27b38de2a996049aeac58。檢查過套件初始化、權重讀取與前端請求，該節點本身可在首次使用時從 Hugging Face 下載權重。本機預先核對 SHA-256，並以 HF_HUB_OFFLINE 與 ComfyUI 的 offline 模式啟動。

選用 Anima Base v1.0、Qwen3 0.6B 與 Qwen Image VAE。參考圖模式使用 v2 rank 64 adapter；一張圖控制外觀，提示詞控制動作與環境。普通 LoRA 在 adapter 前套用。AniFrame 原版 v1.1 的 Civitai 版本編號為 3474823，觸發詞 @anifr、權重 0.8–1、30 steps、CFG 4.5、er_sde 與 simple 或 beta。其 API 欄位為 allowNoCredit=true、allowDerivatives=true、allowDifferentLicense=false、allowCommercialUse=["RentCivit"]。Anima 與衍生權重同時受 CircleStone 非商業條款約束。ComfyUI 採 GPL-3.0，adapter 程式採 Apache-2.0，sd-scripts 倉庫標示 Apache-2.0；各套件內的第三方材料依原授權。

訓練整合點為 sd-scripts 88ff6b5391e89822d0463df8769591273d0d28b1 的 anima_train_network.py，network_module 為 networks.lora_anima。Fresh 從 Base 開始、Continued 以 network_weights 起始、Resume 讀取 save_state 產生的完整目錄。生成與訓練使用各自的虛擬環境。

Vue 3、TypeScript、Vite、Pinia 與 Vue Router 提供操作介面。Go 提供本機 HTTP、WebSocket、檔案下載與 SQLite 任務佇列。Python 處理 Pillow 圖片輸入、SHA-256、dHash、快照、ComfyUI API、WD14 及 Kohya CLI。SQLite WAL 資料庫位於 workspace/database/studio.sqlite，原圖與衍生檔均採用唯一 ID。版本檔與模型註冊之間優先使用 NTFS 硬連結。

生成工作保存完整 API graph、canvas、seed、原圖 ID、模型校驗資訊及輸出 PNG。任務經單一 worker 排隊；Windows 檔案鎖提供生成與訓練互斥。訓練開始前檢查並停止本專案的 ComfyUI，結束後重啟。手動操作原生 ComfyUI 時，仍有進行中作業會令訓練暫停啟動並回報原因。

訓練複製已驗證的快照進入該輪的個別目錄，再建立 bucket 設定與快取。基於 sd-scripts 的 run_control 讀取實際步數、Loss、LR、速度與 ETA，並在一致的步驟邊界寫出 Checkpoint 或安全停止。顯存與 RAM 是整卡及整機的採樣用量，包含同時執行的其他 Windows 應用程式。

本機 Caption 由 sd-scripts 的 WD14 CLI 搭配 SmilingWolf ConvNeXtV2 與 ONNX Runtime CPU 執行。輸出寫入待採用建議，經人工選擇才會取代 caption。所有模型下載 URL、revision 與雜湊見 configs。生成與訓練環境的套件分別由 constraints 檔鎖定。階段測試狀態見 PROGRESS.md。

## 上游

- [ComfyUI](https://github.com/Comfy-Org/ComfyUI) 與 [本機 API](https://docs.comfy.org/development/comfyui-server/comms_routes)
- [Anima 模型卡](https://huggingface.co/circlestone-labs/Anima) 與 [權重條款](https://huggingface.co/circlestone-labs/Anima/blob/main/LICENSE.md)
- [參考圖節點](https://github.com/ArcAnima/ComfyUI-Anima-Ref-Adapter) 與 [權重](https://huggingface.co/ElectronGirl/anima-ref-adapter)
- [AniFrame 發布頁](https://civitai.com/models/3048873?modelVersionId=3474823) 與 [模型資料](https://civitai.com/api/v1/models/3048873)
- [官方備用 LoRA 與 v1.0 授權](https://huggingface.co/circlestone-labs/Anima-Official-LoRAs) 與 [WD14 本機標註模型](https://huggingface.co/SmilingWolf/wd-v1-4-convnextv2-tagger-v2)
- [Anima LoRA 訓練文件](https://github.com/kohya-ss/sd-scripts/blob/88ff6b5391e89822d0463df8769591273d0d28b1/docs/anima_train_network.md)

