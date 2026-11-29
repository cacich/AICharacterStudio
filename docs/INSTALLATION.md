# Windows 安裝與診斷

在專案根目錄開啟 PowerShell。現有機器使用 Python 3.11.9、Git 2.52.0、Node 24.12.0 與 npm 11.6.2。Go 1.27.4 位於 runtime/go；專案不需要系統級 CUDA Toolkit。PyTorch wheel 自帶 CUDA runtime，此機 NVIDIA 驅動 617.14。

```powershell
.\scripts\doctor.ps1
.\scripts\setup.ps1
.\scripts\setup.ps1 -Trainer
.\scripts\download-models.ps1
.\scripts\build-studio.ps1
.\scripts\start.ps1
```

首次安裝需要網路、數 GB 模型與另外數 GB 的 Python 套件。下載前請閱讀 [Anima 模型授權](https://huggingface.co/circlestone-labs/Anima/blob/main/LICENSE.md)及[官方 LoRA 授權](https://huggingface.co/circlestone-labs/Anima-Official-LoRAs/blob/main/LICENSE.md)。安裝不變更系統 PATH 或防毒設定。下載腳本驗證每個模型的 SHA-256，保留未完成的 .partial 檔以便續傳。如果已存在的檔案雜湊不符，腳本會指出該檔案並停止。

AniFrame v1.1 需登入 [Civitai 模型版本頁](https://civitai.com/models/3048873?modelVersionId=3474823)，下載 ANIFR_V1.1.safetensors 到 shared_models/loras，再重跑 download-models.ps1。預期 SHA-256 為 1d3079ad8f6feba40da19701f6c2b6959ace273cbe827882a74324edb8767cb9。此機已提供該檔。

```powershell
.\scripts\stop.ps1
```

此機已建置工作站，可在檔案總管雙擊 Start.cmd，或直接執行 scripts/start.ps1。角色操作介面位於 http://127.0.0.1:8190 ，啟動腳本會開啟預設瀏覽器。Stop.cmd 會檢查佇列並關閉本工作站的程序。訓練期間由工作站暫停 ComfyUI，結束後恢復。

ComfyUI 的本機位址為 http://127.0.0.1:8189 。啟動紀錄位於 runtime/comfy-server.log。停止前先完成或取消佇列。工作站的建立與停止均不需要管理員權限。

