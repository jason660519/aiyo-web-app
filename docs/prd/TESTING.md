# AIYO Property Web App — TTD 測試目錄規範（42 類）

- 版本：1.0.0
- 日期：2026-12-29
- 狀態：Accepted（單一真相來源）
- 適用範圍：`aiyo-web-app/tests/` 全樹
- 關聯文件：[PRD.md](./PRD.md)、[ROADMAP.md](./ROADMAP.md)

分類架構從 `aiyo-governance/tests/` 鏡像而來，42 類鎖定（owner 2026-12-29 確認，不擴編）。機器可讀真相是 `tests/TEST_CATEGORIES.json`，每類一個 `CATEGORY` 標記檔，標記不可改名、不可刪、不可挪用。

## 1. 目錄架構

`tests/` 下一類一目錄，測試檔只住對應目錄，不許散放根目錄或跨類借放。根目錄只留 `README.md`、`TEST_CATEGORIES.json` 和 42 個類別目錄。

| 類別 | 名稱 | 用途 | 本 repo 現況 |
|---|---|---|---|
| 01 | UNIT_TESTS | 純函式單元測試 | 保留 |
| 02 | COMPONENT_TESTS | React 元件測試 | 保留 |
| 03 | INTEGRATION_TESTS | 代理、RPC、Storage 流程 | `local_verify.py`（驗收，不改 schema） |
| 04 | FUNCTIONAL_TESTS | 功能路徑測試 | 保留 |
| 05 | CONTRACT_TESTS | API／RPC 契約測試 | 保留 |
| 06 | ACCEPTANCE_TESTS | 驗收測試 | 保留 |
| 07 | REGRESSION_TESTS | 回歸測試 | 保留 |
| 08 | UI_UX_TESTS | Assistant、模型選擇、上傳流程 | 指定用途，待補 |
| 09 | USABILITY_TESTS | 易用性測試 | 保留 |
| 10 | PERFORMANCE_TESTS | 效能測試 | 保留 |
| 11 | BENCHMARK_TESTS | 基準測試 | 保留 |
| 12 | PENETRATION_TESTS | 滲透測試 | 保留 |
| 13 | THREAT_MODELING | 威脅建模 | 保留 |
| 14 | STATIC_ANALYSIS | 靜態分析 | 保留 |
| 15 | LINT_TESTS | Lint 測試 | 保留 |
| 16 | FORMAL_VERIFICATION | 形式驗證 | 保留 |
| 17 | COVERAGE_TESTS | 覆蓋率測試 | 保留 |
| 18 | MUTATION_TESTS | 變異測試 | 保留 |
| 19 | FUZZ_TESTS | 模糊測試 | 保留 |
| 20 | PROPERTY_BASED_TESTS | 性質測試 | 保留 |
| 21 | SMOKE_TESTS | 建置與頁面載入冒煙 | `smoke.mjs`（`npm test`） |
| 22 | CONFIG_TESTS | env 與 secrets 接線 | 指定用途，待補 |
| 23 | TAP_COMPARE | 並行比對 | 保留 |
| 24 | SHADOWING | 影子驗證 | 保留 |
| 25 | LOAD_TESTS | 負載測試 | 保留 |
| 26 | SOAK_TESTS | 浸泡測試 | 保留 |
| 27 | CANARYING | 金絲雀發佈 | 保留 |
| 28 | TRAFFIC_SHAPING | 流量塑形 | 保留 |
| 29 | FEATURE_FLAGGING | 功能旗標 | 保留 |
| 30 | RELEASE_MONITORING | 發佈監控 | 保留 |
| 31 | EXCEPTION_TRACKING | 例外追蹤 | 保留 |
| 32 | TEEING | 流量複製 | 保留 |
| 33 | A_B_TESTS | A/B 測試 | 保留 |
| 34 | CHAOS_TESTING | 混沌測試 | 保留 |
| 35 | DYNAMIC_EXPLORATION | 動態探索 | 保留 |
| 36 | PROFILING | 效能剖析 | 保留 |
| 37 | TRACING | 追蹤 | 保留 |
| 38 | LOGS_EVENTS | 日誌事件 | 保留 |
| 39 | SLO_MONITORING | SLO 監控 | 保留 |
| 40 | REAL_USER_MONITORING | 真實使用者監控 | 保留 |
| 41 | AUDITING | 稽核 | 保留 |
| 42 | ONCALL_EXPERIENCE | 值班體驗 | 保留 |

「保留」表示類別佔位、試點階段不要求內容；「指定用途，待補」是 README 已指派用途、等里程碑補齊的類別。空類別不是 pass：release gate 只看有內容的類別全綠，不拿空類別充數。

## 2. 命名與放置規範

測試檔名小寫加底線，後綴看語言（`.py`、`.mjs`）；一個檔案測一條流程，檔名即流程名（如 `local_verify.py`、`smoke.mjs`）。測試案例編號 `T-{類別}-{流水號}`（如 `T-03-014`），寫在輸出步驟名或註解，PRD 的 AC 引用它，ROADMAP 的測試執行計劃也引用它，斷了就補。

新增測試四步：選最貼切的現有類別（不創新類別）；檔放對目錄；輸出每步 PASS／FAIL（Python 用 `local_verify.py` 的 `log()` 慣例，Node 比照 `smoke.mjs`）；更新本表「現況」欄和 `tests/README.md` 的 quick map。測試搬家不用問，直接搬並留一行註解說明。

## 3. 分層撰寫標準

單元測試（01）測純函式：輸入輸出斷言，不碰網路和 DB，跑完 10 秒內。元件測試（02）測 React 元件渲染和互動：斷言看得到的東西（文字、按鈕狀態、aria），不測內部 state 名。整合測試（03）是本 repo 主力：開真實本機 stack（Supabase＋Functions），打真 RPC 和 Storage，只用合成資料，每步可重跑且自清理。

契約測試（05）鎖 API 形狀：chat 的 SSE 事件名、delete-input 的狀態碼表、RPC 參數個數，形狀變了測試先紅。驗收測試（06）逐條對 PRD 的 AC，一條 AC 至少一個自動或手動案例。UI 流程（08）用 Chrome 手動走：取消／確認、清單同步、重整一致性、dev-overlay errors 為 0，全程合成帳號。

所有測試共用鐵律：只用合成資料；claim 前先跑，沒跑過不准說 pass；輸出不印 key、不印 traceback、不印客戶資料；改行為先補測試再改 code（TTD），測試紅了修 code 不修測試（規格變了走 PRD 變更流程）。

## 4. 覆蓋率與發佈門檻

試點階段不設行覆蓋率數字，設行為門檻：每條 P0／P1 需求至少一個自動案例（03／05／06）；每支 RPC 的正常、越權、重複三路徑都要有案例；每個 UI 流程至少一輪 Chrome 手動。覆蓋率類別（17）保留給正式階段的行覆蓋率門檻。

Release gates（全綠才准合併，順序照跑）：`vite build` 過；`npm test`（21_SMOKE_TESTS）過；`local_verify.py` 預設模式 ALL PASS；Chrome 手動驗收 dev-overlay errors 為 0；bundle 掃描無 key；`--live` 只在需要驗真實 LLM 時加跑，費用逐次確認。Gate 全紅處理：修 code 重跑整條，不跳步、不註解、不 `--deselect`。

## 5. 維護機制

測試是交付物的一部分：改行為的 PR 必含測試異動，測試檔和 code 同審。`local_verify.py` 只驗收，不套用 migration：本機資料庫落後時會停下，並提示到 `aiyo-database` 執行 `supabase migration up`。Migration 只放在 `aiyo-database`（預設讀同層的 `../aiyo-database`，可用 `AIYO_DATABASE_DIR` 指定），本 repo 不放；那邊新增本 app 依賴的 migration 時，這裡同步加對應的 `db:` 檢查。`CATEGORY` 標記和 `TEST_CATEGORIES.json` 與治理鏡像差異時，以治理為準提同步，不私自改名。

證據留存在 `dev-logs/`（工作日誌＋交接），問題回報貼測試輸出全文。含客戶資料的證據只放私有儲存，不進 repo。ROADMAP 每個里程碑的「測試執行」欄指名類別編號，里程碑驗收逐類勾選，勾不滿不結 milestone。

