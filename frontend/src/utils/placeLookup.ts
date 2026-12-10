import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

/**
 * 用 Google Places 把地名（常是中文）查成韓文名稱、韓文地址、電話與座標，
 * 讓 Naver Map 找得到。結果存在 localStorage，同一個地名只查一次。
 */

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
// v3 起多存電話；舊的快取沒有電話（v1 連地址都沒有），不再使用
const CACHE_KEY = 'my_travel_pwa_place_ko_v3';
const OLD_CACHE_KEYS = ['my_travel_pwa_place_ko_v1', 'my_travel_pwa_place_ko_v2'];
const LOOKUP_TIMEOUT_MS = 2500;

export interface ResolvedPlace {
  /** Google 回傳的韓文名稱 */
  name: string;
  /** Google 回傳的韓文地址（已去掉開頭的「대한민국」），沒有時為 null */
  address: string | null;
  /** 韓國國內撥號格式的電話（例：0511234567，不含國碼與橫線），沒有時為 null */
  phone: string | null;
  lat: number | null;
  lng: number | null;
}

type Cache = Record<string, ResolvedPlace>;

function dropOldCaches(): void {
  try {
    OLD_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}

function cleanAddress(address: string | null | undefined): string | null {
  const cleaned = (address ?? '').replace(/^대한민국\s*/, '').trim();
  return cleaned || null;
}

/**
 * 把 Google 的電話轉成 Naver 搜得到的格式：拿掉國碼 +82 改成開頭 0，並去掉橫線與空白。
 * 例：+82 51-123-4567 → 0511234567
 */
function cleanPhone(international: string | null | undefined, national: string | null | undefined): string | null {
  const intl = (international ?? '').replace(/\D/g, '');
  if (intl.startsWith('82') && intl.length > 2) return `0${intl.slice(2).replace(/^0/, '')}`;
  const nat = (national ?? '').replace(/\D/g, '');
  return nat || null;
}

function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Cache;
  } catch {
    return {};
  }
}

function writeCache(query: string, place: ResolvedPlace): void {
  try {
    const cache = readCache();
    cache[query] = place;
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

let optionsSet = false;

async function searchGoogle(query: string): Promise<ResolvedPlace | null> {
  if (!optionsSet) {
    // 若地圖頁已載入 Maps JavaScript API，這裡會直接沿用同一份
    setOptions({ key: GOOGLE_MAPS_API_KEY, v: 'weekly' });
    optionsSet = true;
  }
  const { Place } = await importLibrary('places');
  const { places } = await Place.searchByText({
    textQuery: query,
    fields: [
      'displayName',
      'formattedAddress',
      'location',
      'internationalPhoneNumber',
      'nationalPhoneNumber',
    ],
    language: 'ko',
    maxResultCount: 1,
  });
  const top = places[0];
  if (!top?.displayName) return null;
  return {
    name: top.displayName,
    address: cleanAddress(top.formattedAddress),
    phone: cleanPhone(top.internationalPhoneNumber, top.nationalPhoneNumber),
    lat: top.location?.lat() ?? null,
    lng: top.location?.lng() ?? null,
  };
}

/**
 * 查詢地名的韓文名稱、韓文地址、電話與座標。
 * 沒有 API key、查不到或逾時（2.5 秒）時回傳 null，呼叫端沿用原本的地名。
 */
export async function lookupKoreanPlace(query: string): Promise<ResolvedPlace | null> {
  const q = query.trim();
  if (!q || !GOOGLE_MAPS_API_KEY) return null;
  dropOldCaches();

  const cached = readCache()[q];
  if (cached) return cached;

  try {
    const result = await Promise.race([
      searchGoogle(q),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), LOOKUP_TIMEOUT_MS)),
    ]);
    if (result) writeCache(q, result);
    return result;
  } catch (err) {
    console.warn('Google 地點查詢失敗，改用原本的地名搜尋 Naver:', err);
    return null;
  }
}
