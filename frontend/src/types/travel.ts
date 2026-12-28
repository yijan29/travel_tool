export type TripStatus = 'active' | 'archived';

export interface TripItem {
  id: string;
  name: string;
  destination: string;
  country_code: string; // ISO 2-letter lowercase, e.g. 'kr', 'jp', 'tw'
  timezone: string; // IANA timezone, e.g. 'Asia/Seoul', 'Asia/Tokyo'
  default_currency: string; // e.g. 'KRW', 'JPY', 'TWD'
  default_exchange_rate: number; // local -> TWD
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  status: TripStatus;
  /** 旅伴名單，逗號分隔（例：「小明,小華」），供記帳分帳使用 */
  members?: string;
  /** 分享連結金鑰；只有旅程主人拿得到，空字串代表未分享 */
  share_key?: string;
  /** 記帳自訂分類，逗號分隔（內建的食、宿、行…不用存） */
  expense_categories?: string;
  /** 分帳結算規則（一起結算的組、指定跟誰結算），JSON 字串；空字串＝全部自動 */
  settle_rules?: string;
}

export type ItineraryStatus = 'planned' | 'done' | 'skipped';

export type ItineraryCategory =
  | '景點'
  | '食物'
  | '飲料'
  | '購物'
  | '住宿'
  | '交通'
  | '其他';

export interface ItineraryItem {
  id: string;
  trip_id: string;
  day_num: number;
  date: string; // YYYY-MM-DD
  time_slot: string; // HH:mm
  duration_min: number;
  title: string;
  category: string;
  transit_note: string;
  note: string;
  lat: number | null;
  lng: number | null;
  maps_url: string;
  status: ItineraryStatus;
  /** 當天的手動排序（拖曳後寫入 1..n）；沒有值的行程依時間插入 */
  sort_order?: number | null;
  /** 從上一站移動到這裡要花的分鐘數，由使用者自填；沒填為 null */
  travel_min?: number | null;
  /** time_slot 用的時區（例如台灣出發的航班填 'Asia/Taipei'）；空白代表旅程目的地時區 */
  time_zone?: string;
  /** 行程參考圖（菜單、門票、航班截圖…）網址；和當天相簿分開，試算表裡以換行分隔存在 images 欄 */
  images?: string[];
  /** 相關連結（官網、訂位頁、攻略文章…），一行一個網址；試算表裡存在 links 欄 */
  links?: string;
  /** 地址：住宿行程用（標題固定寫「住宿」），卡片上顯示，導航和地標資訊也拿它來搜 */
  address?: string;
}

export interface AccommodationItem {
  id: string;
  trip_id: string;
  check_in_date: string;
  check_out_date: string;
  hotel_name: string;
  local_address: string;
  booking_ref: string;
  wifi_password: string;
  lat: number | null;
  lng: number | null;
  notes: string;
  /** 住宿圖片（訂房截圖、房間、大門照片…）的網址清單；試算表裡以換行分隔存在 images 欄 */
  images?: string[];
}

/** 內建的食、宿、行、門票、購物、其他，加上旅程自訂的分類 */
export type ExpenseCategory = string;
export type PaymentMethod = '現金' | '信用卡' | 'IC卡' | '行動支付';

export interface ExpenseItem {
  id: string;
  trip_id: string;
  date: string;
  day_num: number;
  item_name: string;
  category: ExpenseCategory;
  amount_local: number;
  currency: string;
  exchange_rate: number;
  payment_method: PaymentMethod;
  /** 付款人（誰先墊錢） */
  paid_by?: string;
  /** 平分這筆的人，逗號分隔 */
  split_with?: string;
}

export type ChecklistCategory = '證件金錢' | '電子3C' | '衣物日用' | '常備藥品' | '其他';

export interface ChecklistItem {
  id: string;
  trip_id: string;
  /** 內建分類（ChecklistCategory）或旅伴自己新增的分類（只出現在他自己的清單） */
  category: ChecklistCategory | string;
  item_name: string;
  is_packed: boolean;
  note: string;
  /** 已經帶好這項的旅伴，逗號分隔；旅程有旅伴名單時以這欄為準 */
  packed_by?: string;
  /** 這項是誰的清單；空字串＝大家都要帶（用 packed_by 記每個人帶了沒） */
  owner?: string;
  /** 分類裡手動拖曳的順序；沒排過的是 null，照原本的順序排在後面 */
  sort_order?: number | null;
}

/**
 * 備忘錄的內容種類
 * - phrase：會話卡（放在「會話卡」分頁）
 * - entry：備忘錄一則（多張圖片＋連結＋備註＋地點）
 * - shopping：購物清單
 * - image / link：舊版的圖片、文章，畫面上一律當成 entry 顯示，編輯存檔後轉成 entry
 */
export type NoteType = 'phrase' | 'entry' | 'shopping' | 'image' | 'link';

export type PhraseCategory = '餐廳' | '交通' | '購物' | '住宿' | '緊急' | '其他';

/** 購物清單的優先度，存在 category 欄 */
export type ShoppingPriority = '必買' | '有看到再買';

/**
 * 備忘錄項目（試算表 Notes 表，各種內容共用欄位）
 * - phrase：title 中文、local_text 當地語言、pronunciation 讀音、category 分類
 * - entry：title 標題、images 圖片（最多五張）、url 連結（換行分隔可放多個）、note 備註、place 地點
 * - shopping：title 品名、place 在哪買（分組用）、category 必買／有看到再買、images 圖片、price/currency 價格、is_done 已買
 */
export interface NoteItem {
  id: string;
  trip_id: string;
  type: NoteType;
  title: string;
  local_text: string;
  pronunciation: string;
  category: string;
  url: string;
  /** 舊版單張圖片；新資料改用 images */
  image_url: string;
  /** 多張圖片網址；試算表裡以換行分隔存在 images 欄 */
  images?: string[];
  note: string;
  place: string;
  price: number;
  currency: string;
  is_done: boolean;
  created_at: string;
  /** 誰的備忘錄；空字串＝大家共用 */
  owner: string;
  /** 購物清單手動排的順序；沒排過的是 null，排在最後 */
  sort_order?: number | null;
  /** 購物清單的標籤（伴手禮、零食、美妝…）；空字串＝沒貼 */
  tag?: string;
}

export interface PoiItem {
  id: string;
  /** 試算表 POI_Pool 的景點才有；JSON 景點池本身就分旅程存檔 */
  trip_id?: string;
  /** 景點來源：試算表（POI_Pool）或爬蟲產生的 JSON */
  source?: 'sheet' | 'json';
  name: string;
  local_name?: string;
  english_name?: string;
  category: string;
  city_or_area: string;
  city_english?: string;
  country_code?: string;
  summary: string;
  recommended_items: string[];
  estimated_stay_minutes: number;
  lat: number | null;
  lng: number | null;
  mention_count: number;
  google_maps_url: string;
  sources?: string[];
}

export interface DrivePhoto {
  id: string;
  name: string;
  thumbnailUrl: string;
  fullUrl: string;
  createdAt: string;
  itineraryId?: string;
  caption?: string;
}

export interface TravelBootstrapData {
  trips: TripItem[];
  itinerary: ItineraryItem[];
  accommodations: AccommodationItem[];
  expenses: ExpenseItem[];
  checklist: ChecklistItem[];
  notes: NoteItem[];
  /** 試算表 POI_Pool 的景點（所有看得到的旅程），顯示時再依旅程篩選並和 JSON 合併 */
  pois?: PoiItem[];
  lastSyncedAt?: string;
}

export type SheetName =
  | 'Trips'
  | 'Itinerary'
  | 'Accommodations'
  | 'Expenses'
  | 'Checklist'
  | 'Notes';
export type CrudAction = 'create' | 'update' | 'delete';
export type TabKey = 'itinerary' | 'map' | 'phrases' | 'budget' | 'notebook';
