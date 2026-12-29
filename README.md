# Travel Tool (`travel_tool`)

零伺服器成本、離線優先（Offline-First）的自助旅行 PWA。前端部署在 GitHub Pages，資料存在 Google Sheets，圖片存在 Google Drive，後端是一支 Google Apps Script。

相關文件：

| 文件 | 內容 |
| :--- | :--- |
| [SPEC.md](./SPEC.md) | 系統規格 |
| [WORKFLOW.md](./WORKFLOW.md) | 全旅程玩法與資料流程圖 |
| [ENV_GUIDE.md](./ENV_GUIDE.md) | 帳號與環境變數設定 |
| [docs/maps.md](./docs/maps.md) | Google Map 與 Naver Map 的用法、連結格式與限制 |
| [docs/poi-pool.md](./docs/poi-pool.md) | 地圖頁推薦景點池的兩個資料來源 |

## 目錄

- [核心功能](#核心功能)
- [專案結構](#專案結構)
- [快速啟動前端](#快速啟動前端)
- [本機執行爬蟲管線](#本機執行爬蟲管線)
- [建置與部署](#建置與部署)
- [GAS 後端設定](#gas-後端設定)

## 核心功能

App 底部有五個分頁：行程、地圖、會話卡、記帳、備忘錄。各分頁內的子分頁會記住上次的選擇。

### 多旅程與旅伴

- **多旅程切換**：點頁首的旅程名稱即可建立、編輯、切換、刪除旅程。行程、住宿、記帳、備忘錄、景點池都依旅程隔離。
- **國家預設值**：建立旅程時選國家（韓國、日本、泰國、越南、新加坡、歐洲、英國、澳洲、美國、台灣），自動帶入時區、預設幣別與參考匯率。
- **旅伴管理**：每趟旅程各自設定旅伴名單，記帳分帳、打包清單、購物清單都用這份名單；在畫面上選「我是誰」後，個人清單會依此顯示。
- **分享連結**：擁有者可為單一旅程產生分享連結（`#trip={tripId}&key={shareKey}`），旅伴開啟後只能存取這趟旅程，也能編輯這趟旅程的設定與旅伴，看不到其他旅程的資料。

### 行程

- **三種檢視**：單日時間軸、每週總覽、住宿。日期分頁依旅程開始日期自動推算。
- **行程卡**：分類有景點、食物、飲料、購物、住宿、交通、其他；每站可設定使用當地或台灣時間、附參考圖片與官網等連結，時間衝突會以紅字標示。
- **拖曳排序與交通時間**：可拖曳調整順序，並自行填入站與站之間的交通時間。
- **導航**：每張卡片有「從上一站導航」、「從飯店出發」、「目前位置導航」與地標資訊連結，開啟 Google Maps；韓國旅程可切換成 Naver Map（詳見 [docs/maps.md](./docs/maps.md)）。
- **住宿**：集中管理訂房代號、Wi-Fi 與門禁密碼、地址與圖片，可依地址自動定位。右下角 + 按鈕可新增行程或住宿。

### 地圖與景點探索池

- 以 Google Maps JavaScript API 顯示當日行程（藍色編號圖釘與路線）與推薦景點（橘色圖釘），可切換圖層並記住選擇。
- 地圖上方有地點搜尋框，搜尋到的地點可選擇加入哪一天、哪個時段與時間，並先預覽路線。
- 沒有座標的行程會自動用 Google Places 查座標並寫回；查不到的項目會列出名稱。
- 推薦景點池合併兩個來源：爬蟲產生的 `public/data/pois/{trip_id}.json`，以及 Google Sheet 的 `POI_Pool` 工作表（詳見 [docs/poi-pool.md](./docs/poi-pool.md)）。可依分類篩選並一鍵加入行程。

### 會話卡

- 依餐廳、交通、購物、住宿、緊急、其他分類的當地語言短句，附發音，可用瀏覽器語音朗讀並顯示朗讀進度。
- 住宿地址可開成全螢幕「給司機看」大字卡，並可直接開啟車用導航。

### 記帳與分帳

- 多幣別記帳，換算台幣總額與各類別佔比；類別預設有食、宿、行、門票、購物、其他，每趟旅程可自訂更多類別。
- 記錄付款方式（現金、信用卡、IC 卡、行動支付）、付款人與分攤對象，自動算出每人結餘與建議轉帳。

### 備忘錄

- **備忘錄**：圖文筆記與連結，可標記地點。
- **購物清單**：分必買與有看到再買，可貼伴手禮、零食、美妝、保養品、藥品、服飾、3C 等標籤，可拖曳排序，價格可在當地幣別與台幣之間切換。
- **打包清單**：每位旅伴各自勾選打包進度，全員打包完成的項目顯示綠色勾勾。

### 同步、離線與安全

- 資料快取在 `localStorage`，離線時的修改會進入待同步佇列，恢復連線後自動寫回 Google Sheets。
- 開啟 App、切回前台、按同步鍵或每 60 秒會自動同步；同時檢查 PWA 新版本並重新載入（`pwaUpdate.ts`）。
- 圖片會先在前端壓縮，再上傳到 Google Drive。
- 後端強制驗證 `APP_PASSCODE`，未解鎖的訪客只能進入示範資料模式。
- 可選用 LINE Messaging API 每天早上推播當日行程。

## 專案結構

```text
travel_tool/
├── .github/workflows/deploy.yml   # GitHub Actions 自動部署至 GitHub Pages
├── frontend/                      # Vite + React 19 (TypeScript) + Tailwind CSS 4 + vite-plugin-pwa
│   ├── public/data/pois/          # 各旅程的爬蟲景點池 {trip_id}.json
│   └── src/
│       ├── api/gasClient.ts       # 呼叫 GAS 與資料正規化
│       ├── hooks/                 # useTravelData（資料與同步）、useSpeech 等
│       ├── pages/                 # 行程、地圖、記帳、備忘錄、住宿
│       ├── components/            # 會話卡、司機大字卡、旅程管理、分享、導航連結等
│       └── utils/                 # 地圖連結、地點查詢、匯率、分帳、離線佇列等
├── scraper/                       # Firecrawl Local (v2) + Gemini + Nominatim 景點萃取管線
│   └── trips/{trip_id}.txt        # 各旅程要爬的文章清單
├── gas/Code.gs                    # Google Apps Script 後端（Sheets CRUD、Drive 圖片、LINE 推播）
├── docs/                          # 地圖與景點池說明
├── SPEC.md
├── WORKFLOW.md
└── ENV_GUIDE.md
```

## 快速啟動前端

```powershell
cd frontend
Copy-Item .env.example .env.local
# 填入 VITE_GAS_API_URL、VITE_GOOGLE_MAPS_API_KEY，選填 VITE_GOOGLE_MAPS_MAP_ID（不填也能以示範資料啟動）
npm install
npm run dev
```

| 變數 | 說明 |
| :--- | :--- |
| `VITE_GAS_API_URL` | GAS Web App 網址（以 `/exec` 結尾） |
| `VITE_GOOGLE_MAPS_API_KEY` | 需啟用 Maps JavaScript API 與 Places API (New) |
| `VITE_GOOGLE_MAPS_MAP_ID` | 選填，未填時使用 `DEMO_MAP_ID` |

型別檢查請用 `npx tsc -b`（`npm run build` 也會先執行它）。

## 本機執行爬蟲管線

爬蟲使用 Rust 版 **Firecrawl Local**（免 Docker、v2 API、免 API Key）與 **Gemini Structured Outputs**，座標由 Nominatim 取得。

1. 在 `scraper/` 由 `.env.example` 複製出 `.env`，填入 `GEMINI_API_KEY`（`FIRECRAWL_API_KEY=fc-local-dev` 維持預設即可）。
2. 在 `scraper/trips/{trip_id}.txt` 列出該旅程要爬的文章網址，例如 `trips/trip-kyoto-2026.txt`。
3. 開一個終端機啟動 Firecrawl Local（預設 Port `3002`）：

   ```powershell
   firecrawl-local serve
   ```

4. 另開一個終端機，用 `uv` 指定 `--trip` 執行。只會覆寫該旅程的 `pois/{trip_id}.json`；同一趟旅程要追加新文章時再加 `--merge`：

   ```powershell
   cd scraper
   uv run --with-requirements requirements.txt scraper_pipeline.py --trip trip-kyoto-2026
   ```

   沒有 `uv` 時可改用 `pip install -r requirements.txt` 再執行 `python scraper_pipeline.py --trip ...`。

5. 結果依景點、餐廳、飲料、購物、飯店、交通、其他分類，輸出到 `frontend/public/data/pois/{trip_id}.json`，commit 後部署即可。

## 建置與部署

推送到 `main` 時，GitHub Actions 會建置 `frontend` 並部署到 GitHub Pages（base path `/travel_tool/`）。請在 Repository **Settings → Secrets and variables → Actions** 設定：

- `VITE_GAS_API_URL`
- `VITE_GOOGLE_MAPS_API_KEY`

目前 workflow 沒有傳入 `VITE_GOOGLE_MAPS_MAP_ID`，正式站使用 `DEMO_MAP_ID`。

## GAS 後端設定

1. 將最新版 [gas/Code.gs](./gas/Code.gs) 貼入綁定試算表的 Apps Script 並存檔。
2. 在 **專案設定 → 指令碼屬性** 填入：

   | 屬性 | 用途 |
   | :--- | :--- |
   | `APP_PASSCODE` | 解鎖 App 的通行碼 |
   | `DRIVE_ROOT_FOLDER_ID` | 圖片上傳的 Google Drive 根資料夾 |
   | `LINE_CHANNEL_ACCESS_TOKEN` | 選填，LINE 推播用 |
   | `LINE_USER_ID` | 選填，LINE 推播對象 |

3. 試算表工作表：`Trips`、`Itinerary`、`Accommodations`、`Expenses`、`Checklist`、`Notes`、`POI_Pool`。`Notes` 缺少時會在第一次寫入時自動建立；`POI_Pool` 需自行新增（欄位見 [docs/poi-pool.md](./docs/poi-pool.md)）。
4. 可在 Apps Script 編輯器上方下拉選單手動執行的輔助函式：

   | 函式 | 用途 |
   | :--- | :--- |
   | `resetAndSeedMultiTripData` | 重建工作表並寫入「韓國釜山、日本京都」兩趟測試旅程 |
   | `authorizeDriveWritePermission` | 首次啟用圖片上傳時執行一次，完成 Drive 授權與資料夾驗證 |
   | `testLineBriefing` | 立即發送一則測試推播到 LINE |
   | `sendDailyMorningLineBriefing` | 設成每日時間觸發器，早上推播當日行程 |

5. 點 **部署 → 管理部署作業 → 建立新版本 → 部署** 讓修改生效。
