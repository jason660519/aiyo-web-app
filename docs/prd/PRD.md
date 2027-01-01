# AIYO Property Web App — 產品需求文件（PRD）

- 版本：1.3.0
- 日期：2027-01-01
- 狀態：Accepted（單一真相來源）
- 適用範圍：`aiyo-web-app`（React + Vite 單頁應用＋ Supabase Edge Functions）
- 關聯文件：[TESTING.md](./TESTING.md)（TTD 42 測試規範）、[ROADMAP.md](./ROADMAP.md)（開發時程）

本文件是所有開發人員的單一真相來源。若程式碼行為與本文件衝突，以本文件為準並提 issue 修 code；若本文件落後於已驗收的行為，走附錄 A 的變更流程更新本文件，禁止私下分叉規格。

## 1. 產品概述

AIYO Property Web App 是地產概念研究（concept studies）的本地試點客戶端。使用者建研究案、上傳基地資料、選服務、下單送件，並用 Assistant 對話完成同樣的事。試點階段只跑本機 Supabase stack，只用合成資料，不接正式環境。

目標使用者是內部試點操作員。他們懂基本地產流程，需要在一個畫面完成建案、傳檔、送件、追狀態、收成果，不想切換工具。

範圍內：帳號登入、四個 tab（New project、Projects、Assistant、Account）、26 項服務選單、檔案上傳與刪除、Assistant 對話（含 tool 調用）、成果下載。範圍外：正式部署、多語 UI、行動版原生殼、金流、原生 function calling（排隊中，見 ROADMAP M3）。

## 2. 全域規格

### 2.1 版面框架

左側 sidebar＋右側 main 是所有頁面的固定框架。Sidebar 從上到下是 logo（`AIYO.`）、產品列（Property）、`WORKSPACE` 小標、三個 tab 按鈕（New project、Projects、Assistant）、footer（`LOCAL PILOT`、登入者 email＋Sign out，或 Sign in 按鈕）。Main 頂部是 header（`Property / {tab}`＋`Concept studies`），下方是 tab 內容，全域錯誤顯示在 main 底部的 `role="alert"` 段落。

切換 tab 會清空全域錯誤並清除已選專案（`setActive(null)`）。Busy（送件中）時 tab 按鈕 disabled，防止中途切走。登出後重整頁面，不留殘留狀態。

### 2.2 視覺與無障礙

背景 `#fafaf7`、文字 `#182f2a`、按鈕 hover `#ebeee9`、鍵盤焦點框 `#99b85c` 3px。字體用系統字，15px／行高 1.5。互動元件一律是原生 button／input／select，方便鍵盤操作。

所有錯誤都用 `role="alert"` 即時朗讀，狀態（如刪除成功）用 `role="status"`。刪除按鈕帶 `aria-label`（含檔名），服務開關帶 `aria-pressed`，刪除確認是原生 `dialog`（Esc 可關，刪除中禁止關）。色盲友善：狀態不只靠顏色，文字一定寫出 Draft／Submitted／Deletion pending。

### 2.3 響應式與空狀態

試點先保證桌機（≥1024px）完整可用：sidebar 固定寬，main 流式。窄螢幕允許水平捲動，不做漢堡選單（排隊功能之外，有需求才排）。

每個列表都有空狀態文案：無專案顯示 `No projects yet.`、無檔案顯示 `No supporting files`（Draft 下是 `No files yet. Drop files on the card to attach.`）、無成果顯示 `Awaiting local processing.`。未登入時 Projects 顯示登入按鈕，Assistant 顯示簽入提示，不直接報錯。

### 2.4 通用限制

上傳只收 JPG、PNG、PDF，單檔上限 6MB，超規整批退回並顯示原因。地址上限 240 字，檔名上限 255 字且不含控制字元與路徑分隔符。所有時間以伺服器時間為準，前端不自己算狀態。

## 3. 各頁面規格

### 3.1 Account（登入／註冊）

Account 不是 sidebar tab，只能從 footer 的 Sign in 或被守衛導過來。畫面是窄面板：Back 連結、標題（Sign in／Create local account）、合成資料提醒、Email＋Password（最少 10 字）、主按鈕、登入／註冊切換連結、錯誤區。

註冊成功但拿不到 session 時顯示 `Check the local confirmation inbox.`，不跳轉。登入失敗顯示伺服器訊息原文。登入成功後若停在 Account 自動跳 New project；登出清空專案列表與已選專案。

使用者故事 US-AUTH-1：操作員用測試帳號登入，成功後直接開始建案，不用再點一次。驗收：登入後 tab 自動切到 New project，sidebar footer 顯示該 email。

### 3.2 New project（建案送件）

這是預設首頁。頂部 hero 寫 `01 / PROJECT INTAKE`、標題 `Start a site study`、試點提醒，右側 Tower 插圖。表單依序是：地址輸入（必填、MapPin 圖示、placeholder 給格式範例）、建築類型下拉（Shop top housing、Residential apartments、Boarding house、Childcare centre、Undecided）、檔案拖放區、上傳清單、Services 區（已選數量、試點說明、26 項開關，依四個階段分組並顯示含 GST 價格）、送出列（Private workspace 標籤、主按鈕）。

服務開關第一格（Site Information）永遠鎖定並標 Required，有 `workspace_service` 的項目可自由切換並即時更新已選數；沒有的顯示 `Not available to order yet` 且不能選。共用同一個 `workspace_service` 的項目（SVC-DES-08／09、SVC-AER-01／02）可同時選，案件會記錄選了哪幾項與當時價格。檔案區只接受 JPG／PNG／PDF 且單檔 ≤6MB，違規整批清空並報錯，不接受半批。

送出流程固定五步：未登入先去 Account；呼叫 `create_study`（地址、建築、`offers` 的 SVC 代碼、`request_id`）；逐檔算 SHA-256 傳 Storage（409 視為已存在）；逐檔 `register_input`（pid、檔名、digest，不帶 path）；`submit_intake` 送件。成功後進 Projects 並打開剛建的案子，表單清空。失敗保留 `pending` id，主按鈕變 `Retry submission`，同一個 `request_id` 重送不會建出重複案子；`Edit as new study` 可放棄重試並提示先去 Projects 確認。

使用者故事 US-INTAKE-1：操作員填地址、選服務、丟三張圖按送出，一次做完建案傳檔送件。驗收：Projects 出現該案，compute_jobs 筆數等於所選項目的不重複 `workspace_service` 數，Storage 有三個物件。

使用者故事 US-INTAKE-2：送件到一半斷線，重送不會建出重複案子。驗收：用同 `request_id` 打兩次 `create_study` 只留一案。

### 3.3 Projects（案件列表與詳情）

列表模式是面板加 rows：空時顯示 `No projects yet.`，每 row 是地址加箭頭，點 row 進詳情。詳情模式有 Back（All projects）、地址標題、用途和管轄區、三個區塊：服務狀態、Supporting files、Outputs。

服務狀態每列顯示服務名稱加狀態：未送件一律 `Draft`；已送件時第一服務顯示真實 job 狀態（queued／running／succeeded…），其餘顯示 `Requested · pending review`。Supporting files 顯示相對路徑（無 path 才退回檔名），刪除中的檔案加註 `Deletion pending`。Outputs 每個成果是下載按鈕，下載後驗 SHA-256，不合就報 `File integrity check failed` 且不存檔；尚無成果顯示 `Awaiting local processing.`。

Projects 和 Assistant 每 5 秒重查一次，帶版本號丟棄過期回包，刪除後先本地移除再重查。未登入只看到登入按鈕，看不到任何案件資料。

使用者故事 US-PROJ-1：操作員打開案件，一眼看到服務進度、附件和可下載成果。驗收：詳情三區塊齊全，成果下載後 hash 與 `artifacts.sha256` 一致。

使用者故事 US-PROJ-2：有人在別處動了案子，五秒內畫面跟上。驗收：外部改一個 job 狀態，詳情頁自動更新且不跳轉。

### 3.4 Assistant（對話工作台）

Assistant 是單欄工作台，從上到下：標題、Ridge 插圖、提醒條（有 notice 才出現）、composer 卡片、dock 列、對話串（有訊息才出現）、底部提示列。

Composer 卡片內含附件條（資料夾摘要：名稱、件數、大小，可按 × 展開為單檔；單檔顯示名稱和大小，× 只 detach 不刪伺服器檔；上傳狀態顯示 Uploading／Uploaded／Upload failed）、輸入框（placeholder `Use / to use Skill`，Enter 送出、Shift+Enter 換行，/ 開啟指令選單、@ 開啟提及選單，上下鍵選、Esc 關）、動作列（+ 按鈕、model chip、profile chip、send 鈕；有字或有附件時 send 亮起，busy 時 disabled）。

彈出選單共八種：history（New chat 加最近 20 串）、plus（Attach files、Upload local folder、Attach images or video、Voice input、Select workspace；語音試點只顯示未串接提示）、slash（/intake、/files、/services、/status、/help）、mention（專案地址＋附件路徑，選了只貼進輸入框）、model（可搜尋，ollama 顯示 Cpu 圖示其餘 Cloud，顯示中英文標籤）、files（Case files）、profile（26 服務，顯示名稱加含稅價，尚不能訂購的不能選）、project（案件地址加用途，空時提示先建案）。點選單外或按鈕以外區域關閉。

Case files 顯示專案地址和狀態（Draft／Submitted · Read only），每列是檔名、相對路徑、刪除中標籤。Draft 才有垃圾桶（刪除中顯示重試圖示），已送件唯讀無按鈕。點垃圾桶開確認框：顯示路徑和地址、警告不可復原、Cancel／Delete（失敗或 pending 顯示 Retry），刪除中 loading 並鎖 Esc。成功顯示 `Deleted {path}` 並同步清掉 composer 裡同專案同 hash 的附件。

Dock 列五顆按鈕：Select project、History、Case files、Services 開對應選單，Review requests 跳 Projects。對話串只留本次 session：user 訊息附 refs，bot 訊息串流逐字長出，失敗顯示 `Assistant unavailable: {原因}`。Thread id 留在記憶體，離開 Assistant tab 或重整後從 History 找回；History 列出最近 20 串（按最後活動倒序），點選載入最新 100 則訊息並還原專案，New chat 開新串，回覆進行中兩者都鎖定。底部提示列：已登入顯示 email 和附件歸屬說明，未登入顯示簽入提示。

附件上傳規則和 New project 一致（JPG／PNG／PDF、6MB），資料夾可用按鈕選或整包拖進卡片（含子目錄），超規檔案逐個點名退回。選了專案立刻上傳並綁 pid；沒選專案先標 pending，等選了專案或 tool 建出案子才補傳。

使用者故事 US-ASST-1：操作員打字選模型送出，看到串流回答且 thread 被記住。驗收：POST 回 SSE，`done` 帶 `thread_id`，`messages` 多 user＋assistant 兩筆。

使用者故事 US-ASST-2：操作員在對話裡建案傳檔，附件自動歸到新案子。驗收：tool 事件 `create_study done` 後 projectId 切換，pending 附件上傳成功。

使用者故事 US-ASST-3：操作員刪 Draft 附件，誤點有確認可反悔。驗收：Cancel 資料不變；Delete 後 DB 和 Storage 都移除，Projects 詳情同步消失。

## 4. 頁面串接與資訊架構

### 4.1 導覽邏輯

全站沒有 router，`main.jsx` 的 `tab` state 就是路由：`New project`、`Projects`、`Assistant`、`Account`。Sidebar 切前三者；Account 只能由守衛（未登入送件、未登入看案）和 footer Sign in 進入。跨 tab 共享三份狀態：`user`／`session`（登入）、`projects`（案件快取，Projects 和 Assistant 共用）、`active`（已選專案 id，Assistant 建案後寫入，Projects 詳情讀取）。

導覽矩陣：New project 送件成功 → Projects 詳情（新案）；Projects row → 詳情，Back → 列表；Assistant 的 Review requests → Projects 列表；Assistant 建案 tool → 留在 Assistant 並綁定新案；任何守衛觸發 → Account，登入後回 New project。切 tab 永遠清錯誤、清已選專案（守衛跳轉除外）。

### 4.2 資料流

瀏覽器直連 Supabase 做讀寫（`supabase-js`＋ anon key＋ RLS），兩件事走 Edge Function：Assistant 對話（`chat`，SSE）、檔案刪除（`delete-input`）。LLM key 只活在 Function secrets，瀏覽器 bundle 含 key 即 fail（見 TESTING release gates）。

查詢只有一條主路：`load()` 取 projects 並內嵌 compute_jobs、artifacts、uploaded_assets，按建立時間倒序。Projects 和 Assistant 掛 5 秒輪詢，mutation（上傳、刪除）先改本地再重查，版本號擋掉過期回包。送件是三連 RPC（`create_study`→`register_input`→`submit_intake`），任一步失敗停下並保留現場給重試。

資訊架構圖：

```text
Sidebar (tabs) ──┬── New project ── create_study ──► Projects detail (new)
                 ├── Projects ── list ◄──► detail ── download(artifacts)
                 ├── Assistant ── chat (SSE) ── tools ──► projects (shared cache)
                 └── Account ── sign in/up ──► New project
Shared: user/session · projects cache · active id · 5s poll (Projects/Assistant)
```

### 4.3 服務目錄

服務名稱與價格的唯一來源是 `aiyo-database` 的 `service_catalog`。`src/services.json` 由該 repo 的 `scripts/export_price_list.py --with-service-ids` 產生，不手改；`local_verify.py` 比對兩者。26 項中 16 項可訂購，對應 14 個 `workspace_service` id。`SVC-DES-01`（`Site_Information_Service`）是每案必填，`submit_intake` 和 UI 兩端都強制。

## 5. 後端契約

所有 migration 都在 `aiyo-database`，本 repo 不放。資料表依用途分兩群。案件與運算：`projects`（案子，`intake_payload.services` 存服務陣列，`submitted` 旗標鎖定）、`uploaded_assets`（附件，`path` 存相對路徑，`delete_pending` 標刪除中）、`site_facts`、`design_scenarios`、`compute_jobs`（每服務一件，`worker_type` 固定 `local_cad`）、`artifacts`（成果，`sha256` 必驗）。Assistant 對話：`threads`（對話串，可綁專案）、`messages`（user／assistant，附件存 jsonb）、`memory`（address／building／service／preference，weight 累加）。

RPC 語義：`create_study` 用 `request_id` 冪等，同 hash 回傳舊案，不同內容同 id 報 `Request conflict`；`offers` 收 SVC 代碼，並把代碼與當時含稅價存進 `intake_payload.offers`；不帶 `offers` 時（Assistant 建案）服務限 14 個 id 且 1–14 項，地址 1–240 字。`submit_intake` 要求擁有者且服務含 Site_Information，否則 `Invalid intake`；刪除中有 pending 時 trigger 擋下並提示先完成刪除。`register_input` 驗檔名、digest、path（防 `..`），已送件報 `Intake closed`，Storage 無物件報 `Missing object`，同 uri 重複直接成功。`prepare_input_delete`＋`delete_input` 兩階段刪除：只許 Draft 擁有者，asset_id 對不上（stale dialog）拒絕，Storage 還在就等重試。

Storage 有 `case-inputs`（上傳，路徑 `projects/{pid}/inputs/{sha256}`）和 `deliverables`（成果）。刪除走 RLS：`delete_reserved_input` 只准刪已預約物件，`block_reserved_upload` 禁止覆寫刪除中的路徑。前端直刪 Storage 一律被拒，只能走 `delete-input` Function。

Edge Functions：`chat` 提供 GET 模型清單（只給 id／label／hint／adapter，絕無 key）和 POST SSE（401 無 token、404 不是自己的 thread、400 壞請求、500 無 key；串流 `delta`、tool 事件、`done` 帶 thread_id、`error` 收尾）；4 個 adapter（openai、anthropic、gemini、ollama）各自串流解析，tool 用 fenced ` ```aiyo ` JSON 調用 5 支（create_study、submit_intake、register_input、list_projects、project_status），建案後寫 memory 並追問一輪。`delete-input` 驗 JWT 和三個參數格式，按預約→刪檔→收尾順序走，回 200／400／401／403／405／409／503，對應前端的三種錯誤文案（重登、不可刪除、重試）。

## 6. 非功能需求

效能：首屏可互動 2 秒內（本機 pilot）；`load()` 單次往返不做 N+1；輪詢固定 5 秒不加密；SSE 首字 3 秒內（雲端看供應商，ollama 看本機模型）。安全：CSP 只放行 self、本機 Supabase 和 ws；JWT 過期打回 401 並提示重登；RLS 預設拒絕，瀏覽器直寫只限 RLS 白名單；bundle 掃到疑似 key 即 fail。隱私：repo 和日誌只留合成資料，真實客戶資料不出私有儲存；驗收腳本印 PASS／FAIL 不印 key、不印 traceback。可用性：送件、刪除、上傳任一步失敗都保留現場可重試，不留半寫狀態（刪除用兩階段＋trigger 擋送件）。

## 附錄 A. PRD 文件規範

本文件本身遵循以下規範，之後所有需求文件一體適用。

需求編號按域分配：AUTH（登入）、INTAKE（建案）、PROJ（案件）、ASST（對話）、API（函式與 RPC）、DATA（資料模型）、SEC（安全）、NFR（非功能）。格式 `REQ-{域}-{流水號}`，如 `REQ-ASST-014`；使用者故事用 `US-{域}-{流水號}`。編號只增不回收，刪除的需求標 Deprecated 不刪行。

優先級四檔：P0 試點阻塞（送件、登入、刪除資料一致性）；P1 核心流程（對話建案、成果下載）；P2 體驗（搜尋模型、資料夾摘要）；P3 nice-to-have（換膚、快捷鍵）。P0／P1 一定有驗收測試對應，P2／P3 可以只有手動檢查清單。

驗收標準寫法：每條需求至少一條 AC，格式 Given／When／Then，動詞可觀察（顯示、寫入、拒絕、回傳），數字寫死（秒數、筆數、HTTP 碼），禁止無法判定的詞。反例：`上傳應該很快`；正例：`Given 3 個 5MB PDF，When 按送出，Then 30 秒內三個物件都在 Storage 且 DB 有三筆`。

變更流程：誰都可以提 issue 建議改需求，owner（Jason）同意才改；改了需求必同步改 AC、改 ROADMAP 受影響里程碑、改 TESTING 對應類別；架構級變更（路由、資料模型、auth）另寫 ADR 並連回本文件。文件版本 semver：AC 加嚴或範圍縮小升 minor，錯字和澄清升 patch，附錄 A 本身改了升 major 並公告。

## 附錄 B. 名詞表

Draft：未送件的案子，可傳檔可刪除。Submitted：送件後鎖定，只能讀和下載。intake_payload.services：案子的服務 id 陣列，必含 Site_Information_Service，順序不保證。intake_payload.offers：所選 SVC 代碼與當時含稅價。Thread：一次對話串，id 由 proxy 發，訊息存 messages。Memory：跨案記住的 address／building／service／preference，照 weight 取前 20 餵 prompt。Service profile：對話用的服務視角，只影響 prompt 不建 job。Reservation：刪除預約，Storage 刪了但 RPC 沒收尾前的中間態，可重試收尾。


