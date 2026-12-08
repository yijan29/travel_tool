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
}

export type ItineraryStatus = 'planned' | 'done' | 'skipped';

export type ItineraryCategory =
  | '景點'
  | '餐廳'
  | '飲料'
  | '購物'
  | '飯店'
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

export type ExpenseCategory = '食' | '宿' | '行' | '門票' | '購物' | '其他';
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
  category: ChecklistCategory;
  item_name: string;
  is_packed: boolean;
  note: string;
  /** 已經帶好這項的旅伴，逗號分隔；旅程有旅伴名單時以這欄為準 */
  packed_by?: string;
}

/** 手帳的四種內容 */
export type NoteType = 'phrase' | 'image' | 'link' | 'shopping';

export type PhraseCategory = '餐廳' | '交通' | '購物' | '住宿' | '緊急' | '其他';

/**
 * 手帳項目（試算表 Notes 表，四種內容共用欄位）
 * - phrase：title 中文、local_text 當地語言、pronunciation 讀音、category 分類
 * - image：image_url 圖片、title 說明
 * - link：url 網址、title 標題、note 自己的說明、image_url 封面（選填）
 * - shopping：title 品名、place 在哪買、price/currency 價格、image_url 圖片、is_done 已買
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
  image_url: string;
  note: string;
  place: string;
  price: number;
  currency: string;
  is_done: boolean;
  created_at: string;
  /** 誰的手帳；空字串＝大家共用 */
  owner: string;
}

export interface PoiItem {
  id: string;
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
export type TabKey = 'itinerary' | 'map' | 'stays' | 'budget' | 'notebook' | 'packing';
