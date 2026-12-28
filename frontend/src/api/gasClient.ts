import type {
  AccommodationItem,
  ChecklistItem,
  CrudAction,
  DrivePhoto,
  ExpenseItem,
  ItineraryItem,
  NoteItem,
  PoiItem,
  SheetName,
  TravelBootstrapData,
  TripItem,
} from '../types/travel';
import { normalizeItineraryCategory } from '../utils/categories';

const GAS_API_URL = (import.meta.env.VITE_GAS_API_URL ?? '').trim();

export class GasAuthError extends Error {
  code: string;

  constructor(message: string, code = 'UNAUTHORIZED') {
    super(message);
    this.name = 'GasAuthError';
    this.code = code;
  }
}

/** 分享連結使用者做了不允許的操作；這筆異動應該捨棄，不要留在離線佇列重試 */
export class GasForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GasForbiddenError';
  }
}

export function isGasConfigured(): boolean {
  return Boolean(GAS_API_URL && !GAS_API_URL.includes('YOUR_GAS_DEPLOYMENT_ID'));
}

function toNumberOrNull(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return Boolean(value);
}


const FALLBACK_TRIP_ID = 'trip-busan-2026';

function normalizeTrips(raw: Record<string, unknown>[]): TripItem[] {
  return raw.map((item, idx) => ({
    id: String(item.id || `trip-${idx}`),
    name: String(item.name || '我的自助旅行'),
    destination: String(item.destination || ''),
    country_code: String(item.country_code || 'kr').toLowerCase(),
    timezone: String(item.timezone || 'Asia/Seoul'),
    default_currency: String(item.default_currency || 'KRW').toUpperCase(),
    default_exchange_rate: Number(item.default_exchange_rate) || 1,
    start_date: String(item.start_date || ''),
    end_date: String(item.end_date || ''),
    status: item.status === 'archived' ? 'archived' : 'active',
    members: String(item.members || ''),
    share_key: String(item.share_key || ''),
    expense_categories: String(item.expense_categories || ''),
    settle_rules: String(item.settle_rules || ''),
  }));
}

function normalizeItinerary(
  raw: Record<string, unknown>[],
  defaultTripId: string
): ItineraryItem[] {
  return raw.map((item, idx) => ({
    id: String(item.id || `it-${idx}`),
    trip_id: String(item.trip_id || defaultTripId),
    day_num: Number(item.day_num) || 1,
    date: String(item.date || ''),
    time_slot: String(item.time_slot || '09:00'),
    duration_min: Number(item.duration_min) || 60,
    title: String(item.title || '未命名行程'),
    category: normalizeItineraryCategory(item.category),
    transit_note: String(item.transit_note || ''),
    note: String(item.note || ''),
    lat: toNumberOrNull(item.lat),
    lng: toNumberOrNull(item.lng),
    maps_url: String(item.maps_url || ''),
    status:
      item.status === 'done' || item.status === 'skipped' ? item.status : 'planned',
    sort_order: toNumberOrNull(item.sort_order),
    travel_min: toNumberOrNull(item.travel_min),
    time_zone: String(item.time_zone || ''),
    images: splitImageUrls(item.images),
    links: String(item.links || ''),
    address: String(item.address || ''),
  }));
}

function normalizeAccommodations(
  raw: Record<string, unknown>[],
  defaultTripId: string
): AccommodationItem[] {
  return raw.map((item, idx) => ({
    id: String(item.id || `acc-${idx}`),
    trip_id: String(item.trip_id || defaultTripId),
    check_in_date: String(item.check_in_date || ''),
    check_out_date: String(item.check_out_date || ''),
    hotel_name: String(item.hotel_name || ''),
    local_address: String(item.local_address || ''),
    booking_ref: String(item.booking_ref || ''),
    wifi_password: String(item.wifi_password || ''),
    lat: toNumberOrNull(item.lat),
    lng: toNumberOrNull(item.lng),
    notes: String(item.notes || ''),
    images: splitImageUrls(item.images),
  }));
}

/** 試算表一格裡用換行分隔的多個圖片網址 → 陣列 */
function splitImageUrls(value: unknown): string[] {
  return String(value || '')
    .split('\n')
    .map((url) => url.trim())
    .filter(Boolean);
}

function normalizeExpenses(
  raw: Record<string, unknown>[],
  defaultTripId: string
): ExpenseItem[] {
  return raw.map((item, idx) => ({
    id: String(item.id || `exp-${idx}`),
    trip_id: String(item.trip_id || defaultTripId),
    date: String(item.date || ''),
    day_num: Number(item.day_num) || 1,
    item_name: String(item.item_name || ''),
    category: String(item.category || '') || '其他',
    amount_local: Number(item.amount_local) || 0,
    currency: String(item.currency || 'KRW'),
    exchange_rate: Number(item.exchange_rate) || 1,
    payment_method: (item.payment_method as ExpenseItem['payment_method']) || '現金',
    paid_by: String(item.paid_by || ''),
    split_with: String(item.split_with || ''),
  }));
}

function normalizeChecklist(
  raw: Record<string, unknown>[],
  defaultTripId: string
): ChecklistItem[] {
  return raw.map((item, idx) => ({
    id: String(item.id || `chk-${idx}`),
    trip_id: String(item.trip_id || defaultTripId),
    category: (item.category as ChecklistItem['category']) || '其他',
    item_name: String(item.item_name || ''),
    is_packed: toBoolean(item.is_packed),
    note: String(item.note || ''),
    packed_by: String(item.packed_by || ''),
    owner: String(item.owner || ''),
    sort_order: toNumberOrNull(item.sort_order),
  }));
}

const NOTE_TYPES: NoteItem['type'][] = ['phrase', 'entry', 'shopping', 'image', 'link'];

function normalizeNotes(raw: Record<string, unknown>[], defaultTripId: string): NoteItem[] {
  return raw
    .map((item, idx) => ({
      id: String(item.id || `note-${idx}`),
      trip_id: String(item.trip_id || defaultTripId),
      type: String(item.type || '') as NoteItem['type'],
      title: String(item.title || ''),
      local_text: String(item.local_text || ''),
      pronunciation: String(item.pronunciation || ''),
      category: String(item.category || ''),
      url: String(item.url || ''),
      image_url: String(item.image_url || ''),
      images: splitImageUrls(item.images),
      note: String(item.note || ''),
      place: String(item.place || ''),
      price: Number(item.price) || 0,
      currency: String(item.currency || ''),
      is_done: toBoolean(item.is_done),
      created_at: String(item.created_at || ''),
      owner: String(item.owner || ''),
      tag: String(item.tag || ''),
      sort_order:
        item.sort_order === '' || item.sort_order == null || Number.isNaN(Number(item.sort_order))
          ? null
          : Number(item.sort_order),
    }))
    .filter((n) => NOTE_TYPES.includes(n.type));
}

/** 試算表的「推薦品項」是一格文字，可用換行、頓號或逗號分隔 */
function splitRecommendedItems(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return String(value ?? '')
    .split(/[\n、,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizePois(raw: Record<string, unknown>[]): PoiItem[] {
  return raw
    .map((item, idx) => ({
      id: String(item.id || `poi-sheet-${idx}`),
      trip_id: String(item.trip_id || ''),
      source: 'sheet' as const,
      name: String(item.name || '').trim(),
      local_name: String(item.local_name || ''),
      english_name: String(item.english_name || ''),
      category: normalizeItineraryCategory(String(item.category || '')),
      city_or_area: String(item.city_or_area || ''),
      country_code: String(item.country_code || '').trim().toLowerCase(),
      summary: String(item.summary || ''),
      recommended_items: splitRecommendedItems(item.recommended_items),
      estimated_stay_minutes: Number(item.estimated_stay_minutes) || 60,
      lat: toNumberOrNull(item.lat),
      lng: toNumberOrNull(item.lng),
      mention_count: Number(item.mention_count) || 0,
      google_maps_url: String(item.google_maps_url || ''),
    }))
    .filter((p) => p.name);
}

/**
 * 景點屬於哪趟旅程：有填 trip_id 就照 trip_id；
 * 沒填（或舊版 POI_Pool 沒有 trip_id 欄）時，用 country_code 對旅程的國家。
 */
export function poiBelongsToTrip(poi: PoiItem, trip: TripItem): boolean {
  if (poi.trip_id) return poi.trip_id === trip.id;
  return Boolean(poi.country_code) && poi.country_code === trip.country_code.toLowerCase();
}

/** 試算表景點優先：同 id 或同名稱的 JSON 景點會被試算表那筆取代 */
export function mergePois(sheetPois: PoiItem[], jsonPois: PoiItem[]): PoiItem[] {
  const ids = new Set(sheetPois.map((p) => p.id));
  const names = new Set(sheetPois.map((p) => p.name.trim().toLowerCase()));
  const rest = jsonPois.filter(
    (p) => !ids.has(p.id) && !names.has(p.name.trim().toLowerCase())
  );
  return [...sheetPois, ...rest];
}

async function postToGas<
  TResponse extends { status: string; code?: string; message?: string },
>(payload: Record<string, unknown>): Promise<TResponse> {
  if (!isGasConfigured()) {
    throw new Error('GAS_NOT_CONFIGURED');
  }

  const response = await fetch(GAS_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`GAS API 請求失敗 (HTTP ${response.status})`);
  }

  const json = (await response.json()) as TResponse;

  if (json.status === 'unauthorized') {
    throw new GasAuthError(json.message || '通行碼錯誤或未授權存取', json.code);
  }

  if (json.status === 'forbidden') {
    throw new GasForbiddenError(json.message || '沒有權限進行這個操作');
  }

  if (json.status !== 'success') {
    throw new Error(json.message || 'GAS 回傳錯誤狀態');
  }

  return json;
}

export async function fetchBootstrapFromGas(token: string): Promise<TravelBootstrapData> {
  const json = await postToGas<{
    status: string;
    code?: string;
    message?: string;
    timestamp?: string;
    trips?: Record<string, unknown>[];
    itinerary?: Record<string, unknown>[];
    accommodations?: Record<string, unknown>[];
    expenses?: Record<string, unknown>[];
    checklist?: Record<string, unknown>[];
    notes?: Record<string, unknown>[];
    pois?: Record<string, unknown>[];
  }>({
    action: 'getBootstrap',
    token,
  });

  let trips = normalizeTrips(json.trips ?? []);
  if (trips.length === 0) {
    // 向下相容尚未重建 Trips 表頭的舊版試算表
    trips = [
      {
        id: FALLBACK_TRIP_ID,
        name: '2026 韓國釜山 5 天自由行',
        destination: '釜山',
        country_code: 'kr',
        timezone: 'Asia/Seoul',
        default_currency: 'KRW',
        default_exchange_rate: 0.024,
        start_date: '2026-05-15',
        end_date: '2026-05-19',
        status: 'active',
      },
    ];
  }

  const defaultTripId = trips[0].id;

  return {
    trips,
    itinerary: normalizeItinerary(json.itinerary ?? [], defaultTripId),
    accommodations: normalizeAccommodations(json.accommodations ?? [], defaultTripId),
    expenses: normalizeExpenses(json.expenses ?? [], defaultTripId),
    checklist: normalizeChecklist(json.checklist ?? [], defaultTripId),
    notes: normalizeNotes(json.notes ?? [], defaultTripId),
    pois: normalizePois(json.pois ?? []),
    lastSyncedAt: json.timestamp || new Date().toISOString(),
  };
}

export async function mutateGasSheet<T extends Record<string, unknown>>(
  sheet: SheetName,
  action: CrudAction,
  data: T,
  token: string
): Promise<{ status: string; result?: unknown; message?: string }> {
  if (!isGasConfigured() || !token) {
    return { status: 'local_only', result: data };
  }

  return postToGas<{
    status: string;
    code?: string;
    result?: unknown;
    message?: string;
  }>({
    action,
    sheet,
    data,
    token,
  });
}

export async function fetchDrivePhotosFromGas(
  tripId: string,
  dayFolder: string,
  token: string
): Promise<DrivePhoto[]> {
  const json = await postToGas<{
    status: string;
    code?: string;
    message?: string;
    photos?: DrivePhoto[];
  }>({
    action: 'getPhotos',
    tripId,
    dayFolder,
    token,
  });

  return json.photos ?? [];
}

export interface UploadPhotoPayload {
  tripId: string;
  dayFolder: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  itineraryId?: string;
  caption?: string;
}

export async function uploadDrivePhotoToGas(
  payload: UploadPhotoPayload,
  token: string
): Promise<DrivePhoto> {
  const json = await postToGas<{
    status: string;
    code?: string;
    message?: string;
    photo?: DrivePhoto;
  }>({
    action: 'uploadPhoto',
    ...payload,
    token,
  });

  if (!json.photo) {
    throw new Error('GAS 未回傳上傳後的照片資訊');
  }
  return json.photo;
}

export async function deleteDrivePhotoFromGas(
  fileId: string,
  token: string
): Promise<void> {
  await postToGas<{
    status: string;
    code?: string;
    message?: string;
  }>({
    action: 'deletePhoto',
    fileId,
    token,
  });
}

export async function fetchLocalPois(tripId: string): Promise<PoiItem[]> {
  if (!tripId) return [];
  const baseUrl = import.meta.env.BASE_URL || '/';
  const safeId = encodeURIComponent(tripId);
  const response = await fetch(`${baseUrl}data/pois/${safeId}.json`);
  if (!response.ok) {
    return [];
  }
  const data = (await response.json()) as PoiItem[];
  if (!Array.isArray(data)) return [];
  return data.map((p) => ({
    ...p,
    source: 'json' as const,
    category: normalizeItineraryCategory(p.category),
  }));
}
