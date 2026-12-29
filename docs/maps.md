# Google Map 與 Naver Map 運用說明

本文件說明旅遊工具中地圖相關功能如何使用 Google Map 與 Naver Map，包含用到的 API、連結格式、導航切換邏輯與限制。

## 目錄

- [功能總覽](#功能總覽)
- [Google Maps JavaScript API](#google-maps-javascript-api)
- [Google Maps URLs](#google-maps-urls)
- [Naver Map URL Scheme](#naver-map-url-scheme)
- [先用 Google 查韓文地名](#先用-google-查韓文地名)
- [導航 App 切換](#導航-app-切換)
- [限制與注意事項](#限制與注意事項)
- [相關檔案](#相關檔案)

## 功能總覽

| 用途 | 使用的服務 | 需要 API key | 計費 |
| :--- | :--- | :---: | :---: |
| 地圖頁的互動地圖、圖釘、路線折線 | Google Maps JavaScript API | ✅ | ✅ |
| 地標資訊、地點連結（選 Google 時） | Google Maps URLs（Search） | ❌ | ❌ |
| 導航按鈕（選 Google 時） | Google Maps URLs（Directions） | ❌ | ❌ |
| 導航按鈕、地標資訊（選 Naver 時） | Naver Map URL Scheme `nmap://` 與網頁版搜尋 | ❌ | ❌ |
| 選 Naver 時把中文地名查成韓文名稱、地址與座標 | Google Places API (New) Text Search（JS 的 `Place.searchByText`） | ✅ | ✅ |
| 地圖頁自動幫沒有座標的行程查座標並寫回行程（住宿先用住宿清單的座標，沒有才用地址查，不用名稱查） | Google Places API (New) Text Search（`Place.searchByText`，只取 `location`） | ✅ | ✅ |
| 地圖頁的地點搜尋框 | Google Places API (New) Autocomplete（`AutocompleteSuggestion`，帶 session token）＋ `Place.fetchFields` | ✅ | ✅ |

沒有使用的服務：Geocoding、Directions、Distance Matrix 等 Web Service 都沒有呼叫。

- 兩點距離由前端 `calculateDistanceKm`（Haversine 公式）計算直線距離。
- 爬蟲取得座標用的是 Nominatim（OpenStreetMap），不是 Google Geocoding。

## Google Maps JavaScript API

只用在地圖頁 `frontend/src/pages/MapPoiPage.tsx`，透過套件 `@vis.gl/react-google-maps` 載入。

| 元件或類別 | 用途 |
| :--- | :--- |
| `APIProvider` | 帶入 API key 載入 Maps JavaScript API |
| `Map` | 互動地圖本體 |
| `AdvancedMarker` + `Pin` | 藍色編號圖釘（當日行程）、橘色圖釘（推薦景點） |
| `InfoWindow` | 點圖釘後的資訊視窗 |
| `Polyline` + `google.maps.SymbolPath` | 當日行程的路線與方向箭頭 |
| `google.maps.LatLngBounds` | 自動縮放到能看見所有點 |

### 環境變數

| 變數 | 說明 |
| :--- | :--- |
| `VITE_GOOGLE_MAPS_API_KEY` | API key，未設定時地圖頁會顯示設定提示 |
| `VITE_GOOGLE_MAPS_MAP_ID` | Map ID，`AdvancedMarker` 必須要有，未設定時用 `DEMO_MAP_ID` |

### Google Cloud 設定

1. 啟用 **Maps JavaScript API** 與 **Places API (New)**。
2. 在 Map Management 建立一個 Map ID（類型 JavaScript）。
3. API key 設定 HTTP referrer 限制為部署網域，並把 API 限制為只允許 Maps JavaScript API 與 Places API (New)。

沒有啟用 Places API (New) 時，地圖頁照常運作，但選 Naver 時會查不到韓文地名，只能用原本的地名搜尋。

## Google Maps URLs

不需要 API key，打開網址等於在 Google Maps 搜尋框輸入文字。產生網址的函式都在 `frontend/src/utils/geo.ts`。

### Search 地點資訊卡

```text
https://www.google.com/maps/search/?api=1&query=<地名或 lat,lng>
```

- 搜尋結果唯一時，直接打開地點資訊卡（照片、營業時間、評論）。
- 用座標搜尋只會插一根圖釘並顯示 Plus Code，所以程式優先用地名。
- 函式：`buildGoogleMapsSearchUrl`、`resolveFriendlyPlaceUrl`。

### Directions 路線與導航

```text
https://www.google.com/maps/dir/?api=1&origin=<起點>&destination=<終點>&travelmode=transit
```

| 參數 | 說明 |
| :--- | :--- |
| `origin` | 起點地名，省略時從目前位置出發 |
| `destination` | 終點地名，沒有地名時用 `lat,lng` |
| `travelmode` | `transit`、`walking`、`driving` |
| `dir_action=navigate` | 沒有起點時加上，手機會直接開始導航 |

函式：`buildGoogleMapsDirectionsUrl`。

### 地名整理規則

送出前由 `normalizePlaceQuery` 先整理地名：

1. 含「→」時只取最後一段，例如「返回西面取行李 → 金海國際機場」變成「金海國際機場」。
2. 含 `&` 或 `+` 類符號時只取第一個地標。
3. 括號與斜線換成空白。
4. 有 `regionHint`（例如「釜山」）且地名中沒有時，加在最前面，避免搜到其他國家的同名地點。

若行程已存了非座標的 Google Maps 連結，會優先沿用其中的 `query`（`extractPlaceQueryFromMapsUrl`）。

## Naver Map URL Scheme

Naver 官方提供的是 App 專用的 `nmap://` URL Scheme，所有網址都必須帶 `appname`，本專案帶入網站的 origin。產生網址的函式是 `frontend/src/utils/mapApp.ts` 的 `buildNaverMapLinks`。

| 情況 | App 網址 |
| :--- | :--- |
| 有目的地座標，大眾運輸 | `nmap://route/public?slat&slng&sname&dlat&dlng&dname&appname` |
| 有目的地座標，步行 | `nmap://route/walk?...` |
| 有目的地座標，開車且從目前位置出發 | `nmap://navigation?dlat&dlng&dname&appname`（直接進入車用導航） |
| 沒有目的地座標 | `nmap://search?query=<地名>&appname` |

地標資訊連結由 `buildNaverPlaceLinks` 產生：

| 情況 | App 網址 |
| :--- | :--- |
| 有座標 | `nmap://place?lat&lng&name&appname`（在該點插針，名稱當標籤） |
| 沒有座標 | `nmap://search?query=<韓文地址或地名>&appname` |

- 起點參數 `slat`、`slng`、`sname` 只有在起點有座標時才帶，省略時 Naver 從目前位置出發。
- 網頁版備援一律用搜尋頁 `https://map.naver.com/p/search/<地名>`。Naver 沒有公開網頁版路線網址的格式，所以不自行拼湊。

## 先用 Google 查韓文地名

Naver 用中文地名搜尋常常找不到地點，就算換成 Google 的韓文店名，也可能因為寫法不同而搜不到。所以選 Naver 時，點擊導航或地點連結後會先用 Google 查一次，再依情況決定怎麼帶去 Naver。程式在 `frontend/src/utils/placeLookup.ts` 的 `lookupKoreanPlace`。

1. 先用與 Google 連結相同的整理後地名（含 `regionHint`）當查詢字串。
2. 呼叫 `Place.searchByText`，`language` 設為 `ko`，只取第一筆的 `displayName`、`formattedAddress`、`location`、`internationalPhoneNumber` 與 `nationalPhoneNumber`。地址開頭的「대한민국」會去掉；電話拿掉國碼 `+82` 改成開頭 `0`，並去掉橫線與空白（例：`+82 51-123-4567` → `0511234567`）。
3. 結果存在 localStorage（key：`my_travel_pwa_place_ko_v3`），同一個地名只查一次，之後不再計費。舊版沒有電話的 `my_travel_pwa_place_ko_v1`、`my_travel_pwa_place_ko_v2` 會自動清掉。

查到之後，名稱、電話、地址、座標的用法：

| 情況 | 怎麼找到地點 | 顯示的名稱 |
| :--- | :--- | :--- |
| Naver App 導航路線 | 座標 | 韓文名稱 |
| Naver App 地標資訊（有座標） | 座標插針 | 韓文名稱 |
| Naver 網頁版、App 沒有座標 | 先用**電話**搜尋，沒有電話用**韓文地址**，都沒有才用韓文名稱 | 不適用 |

座標以行程原本存的為主，沒有座標時才用 Google 查到的。文字搜尋先用電話，是因為 Naver 用電話搜尋通常能直接找到那家店的店家頁。沒有電話時改用地址，Naver 搜地址幾乎一定找得到，代價是打開的是那個地址，不是 Naver 的店家頁，同一棟樓有多家店時要自己在地圖上點。

以下情況不查 Google，直接用原本的地名：

- 沒有設定 `VITE_GOOGLE_MAPS_API_KEY`（例如本機開發沒有 `.env`）。
- 查詢失敗、查不到，或超過 2.5 秒沒有回應。

Maps JavaScript API 由 `@googlemaps/js-api-loader` 載入，與地圖頁的 `@vis.gl/react-google-maps` 共用同一份，不會重複載入。

計費方面，Text Search 取 `displayName`、`formattedAddress` 與 `location` 屬於 Text Search Pro 等級（多取地址不會升級），每個不同的地名只在第一次點擊時計費一次。

## 導航 App 切換

只有國家設為韓國（`country_code` 為 `kr`）的旅程才會出現切換鈕。其他國家一律開 Google Maps，之前選過 Naver 也一樣，切回韓國旅程時會恢復原本的選擇。

韓國旅程可在畫面上切換導航要開 Google 或 Naver，選擇存在 localStorage（key：`my_travel_pwa_map_app_v1`），預設為 Google。切換鈕位置：

- 行程頁：上方「單日時間軸、每週總覽、住宿」那一排右側。
- 地圖頁：推薦景點池標題旁。

所有導航按鈕使用 `NavLink` 元件，所有地點連結使用 `PlaceLink` 元件，都依目前選擇產生網址。

導航按鈕：

| 按鈕 | 位置 | 模式 |
| :--- | :--- | :--- |
| 從上一站導航、從飯店出發 | 行程頁 | 大眾運輸，帶起點 |
| 目前位置導航 | 行程頁 | 大眾運輸，從目前位置 |
| 導航回飯店 | 住宿 | 大眾運輸，從目前位置 |
| 開啟車用導航 | 司機大字卡 | 開車，從目前位置 |
| 導航 | 地圖頁景點卡 | 大眾運輸，帶當日最後一站為起點 |

地點連結：

| 連結 | 位置 |
| :--- | :--- |
| 地標資訊 | 行程頁每張行程卡 |
| 外部連結圖示 | 地圖頁景點卡 |
| 地點標籤 | 備忘錄頁的筆記、購物清單的地點標題 |

選 Naver 時，地點連結有座標就直接在地圖上插針，沒有座標（例如備忘錄頁只填了地名）就用 Google 查到的電話搜尋，沒有電話用韓文地址。備忘錄頁沒有切換鈕，跟著行程頁或地圖頁的選擇走。

### 點擊導航按鈕的流程

```mermaid
%%{init: {
  'theme': 'base',
  'themeVariables': {
    'primaryColor': '#FFFFFF',
    'lineColor': '#64748B',
    'fontFamily': 'Inter, system-ui, sans-serif'
  }
}}%%
flowchart TD
    classDef startEnd fill:#0F172A,stroke:#0F172A,color:#FFFFFF,stroke-width:2px,rx:10px;
    classDef process fill:#F8FAFC,stroke:#CBD5E1,color:#1E293B,stroke-width:2px,rx:8px;
    classDef decision fill:#FEF3C7,stroke:#F59E0B,color:#78350F,stroke-width:2px;
    classDef success fill:#DCFCE7,stroke:#22C55E,color:#14532D,stroke-width:2px,rx:8px;

    Start(["點擊導航按鈕"]):::startEnd --> Korea{"是韓國旅程嗎?"}:::decision
    Korea -->|"否"| G
    Korea -->|"是"| App{"目前選擇的地圖 App?"}:::decision
    App -->|"Google"| G["開啟 Google Maps Directions 網址"]:::success
    App -->|"Naver"| Lookup["用 Google 查韓文名稱、電話、地址與座標<br/>已快取則略過"]:::process
    Lookup --> Device{"是手機嗎?"}:::decision
    Device -->|"否"| Web["新分頁開 Naver 網頁版<br/>用電話搜尋，沒電話用韓文地址"]:::success
    Device -->|"是"| Coord{"目的地有座標?"}:::decision
    Coord -->|"有"| Route["開 nmap://route 或 nmap://navigation"]:::process
    Coord -->|"沒有"| Search["開 nmap://search<br/>用電話搜尋，沒電話用韓文地址"]:::process
    Route --> Wait{"1.5 秒後畫面仍在前景?"}:::decision
    Search --> Wait
    Wait -->|"否，已切到 App"| Done(["Naver Map App 開啟"]):::success
    Wait -->|"是，沒裝 App"| Web
```

## 限制與注意事項

- **Naver 規劃路線一定要有座標。** 行程與 Google 都沒有座標的地點只能用文字搜尋，起點沒有座標時會改從目前位置出發。
- **中文地名在 Naver 搜不到，Google 的韓文店名也不一定搜得到。** 因此文字搜尋改用 Google 查到的電話，沒有電話用韓文地址。Google 也查不到時才用原本的地名，這時用韓文地名比較準確。
- **沒電話、用地址搜尋時看不到店家頁。** 打開的是地址位置，要看 Naver 的評論或營業時間，需要自己在地圖上點那家店。
- **第一次點擊某個地名會稍慢**，因為要等 Google 查詢（最多 2.5 秒），之後同一個地名走快取。
- **Naver 網頁版只做到搜尋地點**，不會直接畫出路線。
- **iOS 未安裝 Naver Map 時**，Safari 可能先跳出「無法開啟網頁」的提示，1.5 秒後才轉到網頁版。
- **Google Maps 在韓國** 只支援大眾運輸路線，步行與開車導航不完整，這是在韓國旅遊時建議切換到 Naver 的主要原因。

## 相關檔案

| 檔案 | 內容 |
| :--- | :--- |
| `frontend/src/utils/geo.ts` | 距離計算、地名整理、Google Maps URLs 產生 |
| `frontend/src/utils/mapApp.ts` | 導航 App 偏好、Naver 導航與地點連結產生、開啟 App 與備援 |
| `frontend/src/utils/placeLookup.ts` | 用 Google Places 查韓文地名與座標，含 localStorage 快取 |
| `frontend/src/utils/placeSearch.ts` | 地圖頁的自動定位與地點搜尋；查不到的地名記在 localStorage（`my_travel_pwa_geocode_miss_v1`）不重查 |
| `frontend/src/components/NavLink.tsx` | 依偏好開啟 Google 或 Naver 的導航按鈕 |
| `frontend/src/components/PlaceLink.tsx` | 依偏好開啟 Google 或 Naver 的地點資訊連結 |
| `frontend/src/components/MapAppToggle.tsx` | Google 與 Naver 切換鈕 |
| `frontend/src/pages/MapPoiPage.tsx` | Google Maps JavaScript API 互動地圖 |

參考資料：

- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)
- [NAVER Cloud Maps URL Scheme](https://guide.ncloud-docs.com/docs/en/maps-url-scheme)
