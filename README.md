# 日日進度（TaskDay）

依照手寫設計實作的每日與重複任務網站，整合「今日待辦」與「雙欄一日時間軸（預計 vs 實際）」。前端使用 React + Vite + TypeScript；正式資料使用 Supabase Auth 與 Postgres，部署目標為 Vercel。未設定 Supabase 時可直接試用瀏覽器本機示範模式。

---

## 本次版本重點功能

1. **今日待辦與一日行程表整合（單一頁面、無重複清單）**
   - 取消側邊欄與手機底部重複的「一日行程表」分頁，將「一日時間軸（Beta）」直接整合在 **今日待辦** 頁面下方，共用頂部同一組日期切換器。
   - **待完成清單**右側新增「排程」快捷按鈕（若已排入時間軸則直接顯示預計時段，例如 `09:00`），點選後自動捲動至時間軸並開啟時段設定視窗；行程方塊與待辦清單雙向同步完成狀態，避免重複勾選或維護兩份清單。
2. **任務設定：不重複任務依日期篩選**
   - 「不重複任務」區塊預設只顯示 **今天** 的一次性任務，並提供獨立的日期切換列（`←` 前一天、`今天`、`→` 後一天），方便檢視昨天或明天的單次任務，不再一次列出所有歷史與未來任務。

---

## 本機啟動方式

需要 **Node.js 20** 以上版本：

```bash
npm install
npm run dev
```

打開終端機顯示的本機網址（預設 `http://localhost:5173`）即可使用。
- 若尚未建立 `.env.local`，網站會自動進入**示範模式**（資料儲存在瀏覽器 `localStorage`，且預設開放一日時間軸體驗）。

---

## Supabase 完整設定步驟（請依序操作，勿跳過）

請登入 [Supabase Dashboard](https://supabase.com/dashboard) 並進入你的專案（若無專案請先點擊 **New project** 建立），依下列 5 個步驟設定：

### 步驟 1：在 SQL Editor 建立資料表與升級結構

1. 點擊左側選單的 **SQL Editor**（圖示為 `>_`）→ 點擊 **New query**。
2. 依序開啟本專案 `supabase/` 資料夾內的 **4 份 SQL 檔案**，每次貼入一份完整內容並點擊右下角 **Run**（確認出現 `Success. No rows returned`）：
   1. [`supabase/schema.sql`](supabase/schema.sql)（建立 `tasks`、`completions`、`settings` 資料表與 RLS 權限規則）
   2. [`supabase/beta_upgrade.sql`](supabase/beta_upgrade.sql)（建立 `user_roles` 角色表與 `schedule_entries` 行程表）
   3. [`supabase/beta_timeline_upgrade.sql`](supabase/beta_timeline_upgrade.sql)（新增 `lane` 預計/實際雙欄、`start_hour`、`end_hour` 與 `task_id` 待辦關聯外鍵）
   4. [`supabase/beta_scoring_upgrade.sql`](supabase/beta_scoring_upgrade.sql)（開放 `once` 不重複任務類型、自訂比例權重與 0–100 單項積分上限）
   - 💡 *註：若你的舊專案先前已跑過其中幾份，只需從尚未執行過的那一份開始往下執行即可；所有升級檔皆可安全重複執行。*

### 步驟 2：開啟 Email 登入驗證（Authentication → Providers）

1. 點擊左側選單的 **Authentication** → 點擊 **Providers**（或 **Sign In / Up**）。
2. 點開 **Email** 區塊，確認 **Enable Email provider** 為開啟狀態（綠色）。
3. 若為個人或測試用途，可將 **Confirm email** 關閉，註冊後即可直接登入；若保持開啟，新註冊帳號需先點擊驗證信連結才能登入。記得點擊 **Save**。

### 步驟 3：設定網址白名單（Authentication → URL Configuration）

1. 在左側 **Authentication** 選單下，點擊 **URL Configuration**。
2. 設定 **Site URL**：
   - 本機開發填：`http://localhost:5173`
   - 正式上線後改填你的 Vercel 網址（例如：`https://your-app.vercel.app`）
3. 在 **Redirect URLs** 點擊 **Add URL**，加入以下網址並儲存：
   - `http://localhost:5173/**`
   - 若有部署 Vercel，也請加入 `https://your-app.vercel.app/**`

### 步驟 4：取得 API 金鑰並設定環境變數（Project Settings → API）

1. 點擊左側選單最下方的 **Project Settings**（齒輪圖示）→ 點擊 **API**（或 **Data API** / **API Keys**）。
2. 複製以下兩個值：
   - **Project URL**（格式為 `https://xxxxxxxxxxxx.supabase.co`）
   - **Publishable key**（舊版介面稱為 `anon` `public` key；**切勿**使用 `service_role` / `secret` key）
3. 在本專案根目錄複製 `.env.example` 為 `.env.local`，填入剛複製的兩個值：

```dotenv
VITE_SUPABASE_URL=https://你的專案ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=你的_PUBLISHABLE_KEY
```

4. 重新啟動本機開發伺服器（`npm run dev`），畫面即會出現登入／註冊介面。

### 步驟 5：開通帳號的「一日時間軸（Beta）」開發者權限（Authentication → Users ＋ SQL Editor）

資料庫 RLS 預設僅允許 `developer` 角色讀寫 `schedule_entries`（一日時間軸），一般註冊帳號不會顯示時間軸區塊。請依下列步驟為自己的帳號開通：

1. 先在網站上註冊並登入你的帳號。
2. 回到 Supabase Dashboard，點擊左側 **Authentication** → **Users**，找到你的 Email 帳號，點擊右側複製 **User UID**（一串 UUID，例如 `a1b2c3d4-...`）。
3. 點擊左側 **SQL Editor** → **New query**，貼上並執行以下 SQL（記得將 `YOUR_USER_UID` 替換成剛複製的 UUID）：

```sql
insert into public.user_roles(user_id, role)
values ('YOUR_USER_UID'::uuid, 'developer')
on conflict (user_id) do update set role = excluded.role;
```

4. 回到網站重新整理頁面，左側帳號資訊會顯示「開發者 · Beta 已開啟」，且「今日待辦」頁面下方即會出現完整的「一日時間軸（預計要做 / 實際做了）」。

---

## 部署至 Vercel

1. 將專案推送至 GitHub / GitLab / Bitbucket，於 Vercel 匯入專案，Framework Preset 選擇 **Vite**（Build Command：`npm run build`、Output Directory：`dist`）。
2. 在 Vercel 專案的 **Settings → Environment Variables** 新增 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_PUBLISHABLE_KEY`，並重新部署（Redeploy）。
3. 部署完成後，記得回到 Supabase **Authentication → URL Configuration** 將正式網址加入 **Site URL** 與 **Redirect URLs**。
