# AIYO Property Web App — 開發時程計劃

- 版本：1.1.0
- 日期：2026-12-29
- 狀態：Accepted（單一真相來源）
- 關聯文件：[PRD.md](./PRD.md)、[TESTING.md](./TESTING.md)

時程按里程碑推進，一個 milestone 只結一次：範圍全交付、測試執行欄逐類勾選、PRD／TESTING 同步更新，三者缺一就順延，不拆半結。

## M1. 試點基座（已完成，2026-12-29）

Assistant 對話 tab 端到端（模型選擇、檔案＋資料夾上傳、跨專案記憶、tool 調用）、檔案刪除 UI（兩階段刪除、確認框、重試）、本機 DB 治癒（plain service names migration、自癒驗收）。交付驗收：`local_verify.py` ALL PASS、production build 過、`npm test` 過、Chrome 手動驗收 dev-overlay 0 錯誤、bundle 無 key。測試執行：03、21 全綠，08 手動走完。

## M2. 對話歷史重載（已完成，2026-12-29）

目標：重整頁面或切回 Assistant，歷史對話讀得回來，不再只留 session。範圍：threads 列表讀取（按 user、按更新倒序）、選 thread 載入 messages（含附件 refs）、新對話開新 thread、沿用既有 RLS（只能讀自己的）。不做：跨裝置同步、thread 改名、刪除 thread（有需求另排）。

驗收節點：建三個 thread 各講兩輪，重整後列表三筆順序正確，點任一還原完整訊息和 refs；換帳號看不到別人的。測試執行：03 加 thread 讀寫案例，06 對 AC，08 走 Chrome（列表、切換、重整、空列表）。

## M3. 原生 function calling

目標：tool 調用從 fenced ` ```aiyo ` JSON 換成供應商原生 function calling，減少解析失敗。範圍：openai／anthropic／gemini 三個 adapter 宣告 tool schema，proxy 跑呼叫迴圈（call→執行→追問），沿用現有 5 支 tool 語義和 SSE 事件名，前端不改。ollama 看模型支援度決定跟進或維持 fenced。

驗收節點：同一批 intake 提示詞，新舊兩路各跑 20 輪，原生路 tool 成功率不低於 fenced 路，且無 fenced 殘留輸出。測試執行：03 加雙路比對案例（可放 23_TAP_COMPARE），05 鎖 SSE 事件名不變，06 對 AC。

## M4. 試點硬化

目標：把試點欠的測試和體驗補齊，達到可演示。範圍：08 補上傳／刪除／對話三流程的固定手動腳本，22 補 env 接線檢查，P0／P1 逐條掛自動案例編號，無障礙掃一輪（鍵盤全程可走、朗讀正確），窄螢幕不斷版（允許捲動）。

驗收節點：TESTING 行為門檻全達標，release gates 連跑三次全綠。測試執行：03、05、06、08、21、22。

## M5. 正式規劃（試點外）

Sydney 正式環境、部署管線、多語、行動版都在試點範圍外。進 M5 之前先寫 ADR（架構選型、資料切換、Sydney 與本機的關係），PRD 出 2.0 版，TESTING 補行覆蓋率門檻（17）和發佈監控（30）。時程等 M4 結了再排。

## 開發順序總表

| 順序 | 里程碑 | 動的頁面／層 | 測試類別 |
|---|---|---|---|
| 1 | M1 基座 | 全站＋chat＋delete-input＋migrations | 03、21、08 手動 |
| 2 | M2 歷史重載 | Assistant（列表＋載入） | 03、06、08 |
| 3 | M3 原生呼叫 | chat proxy（三 adapter） | 03、05、06、23 |
| 4 | M4 硬化 | 全站體驗＋測試補齊 | 03、05、06、08、21、22 |
| 5 | M5 正式規劃 | ADR＋PRD 2.0 | 17、30 先行 |

依賴：M2 不依賴 M3 也不被依賴，可對調；M4 必須在 M2／M3 之後；M5 必須在 M4 之後。插單規則：P0 缺陷隨時插，插了必補回歸案例（07）；新功能一律排進下一個未開始的 milestone，不中途加塞。

## 變更紀錄

- 1.0.0（2026-12-29）：初版。M1 結案，M2／M3 範圍凍結，M4／M5 只列方向。
- 1.1.0（2026-12-29）：M2 結案。
