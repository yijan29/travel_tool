import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

/**
 * 用 Google Places 把地名（常是中文）查成韓文正式名稱與座標，
 * 讓 Naver Map 搜得到。結果存在 localStorage，同一個地名只查一次。
 */

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const CACHE_KEY = 'my_travel_pwa_place_ko_v1';
const LOOKUP_TIMEOUT_MS = 2500;
const HANGUL = /[가-힣]/;

export interface ResolvedPlace {
  /** Google 回傳的韓文名稱 */
  name: string;
  lat: number | null;
  lng: number | null;
}

type Cache = Record<string, ResolvedPlace>;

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
    fields: ['displayName', 'location'],
    language: 'ko',
    maxResultCount: 1,
  });
  const top = places[0];
  if (!top?.displayName) return null;
  return {
    name: top.displayName,
    lat: top.location?.lat() ?? null,
    lng: top.location?.lng() ?? null,
  };
}

/**
 * 查詢地名的韓文名稱與座標。
 * 已經是韓文、沒有 API key、查不到或逾時（2.5 秒）時回傳 null，呼叫端沿用原本的地名。
 */
export async function lookupKoreanPlace(query: string): Promise<ResolvedPlace | null> {
  const q = query.trim();
  if (!q || HANGUL.test(q) || !GOOGLE_MAPS_API_KEY) return null;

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
