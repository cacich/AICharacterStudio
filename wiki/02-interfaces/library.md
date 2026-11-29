---
category: 02-interfaces
summary: 在網頁版管理角色模型與工作流
keywords: [網頁版, 模型, 工作流, 匯入, LoRA]
---

# 模型與工作流（網頁版）

管理目前角色的工作流版本，以及可供生成使用的外部 Anima LoRA。

## 入口

一般網頁側欄 → 模型與工作流，`/#/library`。桌面版把兩項操作分在工作流管理及 LoRA 一覽。

## 使用流程

1. 選角色，輸入工作流名稱、版本，選擇 ComfyUI JSON。前端解析物件後送 `POST /api/workflow`。
2. 從版本列看格式或匯出 JSON。後端從 `/files/<workflowId>` 提供已登錄的檔案。
3. 若要登錄普通 Anima LoRA，先把權重放到 `shared_models/loras/`，填檔名、版本、類型、來源、授權，按「檢查並註冊」。

## 資料與其他功能的關聯

工作流存 `workspace/characters/<char>/workflows/<id>.json`；`workflow` 列含 hash 與格式。LoRA 由 `POST /api/register` 檢查後建立 `lora` 紀錄，供 worker 按 `registered` 取權重。

## 限制與已知問題

工作流需為後端可辨識的 canvas 或 API JSON；註冊操作只接受根層 safetensors 檔名及可驗證為普通 Anima LoRA 的權重結構。

## 程式入口

[LibraryView.vue](../../frontend/src/views/LibraryView.vue)、[workspace.ts](../../frontend/src/workspace.ts)、[studio.py](../../backend/studio.py)。
