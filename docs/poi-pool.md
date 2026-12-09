# 景點池資料來源

地圖頁的「推薦景點池」由兩個來源合併而成：爬蟲產生的 JSON 檔，以及 Google Sheet 裡的 `POI_Pool` 工作表。

## 目錄

- [兩個來源](#兩個來源)
- [試算表欄位](#試算表欄位)
- [景點歸屬哪趟旅程](#景點歸屬哪趟旅程)
- [合併規則](#合併規則)
- [啟用步驟](#啟用步驟)
- [相關檔案](#相關檔案)

## 兩個來源

| 來源 | 位置 | 怎麼更新 | 適合 |
| :--- | :--- | :--- | :--- |
| JSON 檔 | `frontend/public/data/pois/{trip_id}.json` | 本機執行爬蟲 `scraper/scraper_pipeline.py`，再 commit 部署 | 從部落格文章大量萃取景點 |
| 試算表 | Google Sheet 的 `POI_Pool` 工作表 | 直接在試算表新增或修改，App 下次同步就會看到 | 手動補充、修正，有試算表編輯權限的人都能維護 |

試算表的景點隨行程資料一起同步（開啟 App、切回前台、按同步鍵、每 60 秒），不需要重新部署網站。

## 試算表欄位

第一列是表頭，欄位順序不限，App 依表頭名稱讀取。只有 `name` 是必填。

| 欄位 | 說明 | 範例 |
| :--- | :--- | :--- |
| `id` | 唯一代號，與 JSON 景點同 id 時會取代它 | `poi-busan-01` |
| `trip_id` | 屬於哪趟旅程，對應 `Trips` 工作表的 `id` | `trip-busan-2026` |
| `name` | 顯示名稱（必填） | 海雲台藍線公園 天空膠囊列車 |
| `local_name` | 當地語言名稱 | 해운대 블루라인파크 |
| `english_name` | 英文名稱 | Haeundae Blueline Park |
| `category` | `景點`、`餐廳`、`飲料`、`購物`、`飯店`、`交通`、`其他` | 景點 |
| `city_or_area` | 城市或區域，也會加在導航與搜尋的地名前面 | 釜山海雲台 |
| `country_code` | 國家代碼（小寫兩碼） | `kr` |
| `summary` | 一句話介紹 | 沿海高架飽覽無敵海景 |
| `recommended_items` | 推薦品項，可用換行、頓號或逗號分隔多項 | 尾浦到青沙浦單程票、海景咖啡 |
| `estimated_stay_minutes` | 建議停留分鐘數，一鍵加入行程時使用，預設 60 | 60 |
| `lat` | 緯度 | 35.1597 |
| `lng` | 經度 | 129.1726 |
| `mention_count` | 被提及次數，數字越大越熱門 | 2 |
| `google_maps_url` | Google Maps 連結，可留空 | `https://www.google.com/maps/search/?api=1&query=...` |

`lat`、`lng` 留空時，景點仍會出現在清單中，但不會出現在地圖上，也無法計算距離。

## 景點歸屬哪趟旅程

1. 有填 `trip_id`：只出現在該旅程。
2. `trip_id` 留空（或舊版試算表沒有這一欄）：出現在 `country_code` 與旅程國家相同的所有旅程。

分享連結的旅伴只會收到那趟旅程的景點，其他旅程的資料不會送到他們的手機。

## 合併規則

- 試算表的景點排在前面。
- 試算表與 JSON 有**相同 `id`** 或**相同名稱**（不分大小寫）的景點時，只保留試算表那筆。要修正爬蟲抓錯的資料，在試算表新增一筆同名景點即可。
- 其餘 JSON 景點照常顯示。

## 啟用步驟

1. 把最新的 [gas/Code.gs](../gas/Code.gs) 貼到 Apps Script 並存檔，再點 **部署 → 管理部署作業 → 建立新版本 → 部署**。
2. 試算表若還沒有 `POI_Pool` 工作表，自行新增一張，第一列填入上面的表頭。
3. 已有 `POI_Pool` 但沒有 `trip_id` 欄的舊試算表，可以在表頭加上 `trip_id`，不加的話會依 `country_code` 分配。

## 相關檔案

| 檔案 | 內容 |
| :--- | :--- |
| `gas/Code.gs` | `buildBootstrapPayload_` 回傳 `pois`，`poiBelongsToTrip_` 篩選分享連結的景點 |
| `frontend/src/api/gasClient.ts` | `normalizePois` 整理試算表資料，`poiBelongsToTrip`、`mergePois` 篩選與合併 |
| `frontend/src/hooks/useTravelData.ts` | 依目前旅程合併試算表與 JSON 景點 |
| `scraper/scraper_pipeline.py` | 產生 JSON 景點池的爬蟲 |
