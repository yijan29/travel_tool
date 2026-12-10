import type { ItineraryItem } from '../types/travel';
import { calculateDistanceKm, normalizePlaceQuery } from './geo';

/**
 * 地圖頁用的 Google Places 查詢：
 * - 沒有座標的行程自動用名稱查座標（住宿由地圖頁改用地址或住宿清單的座標）
 * - 搜尋框的自動完成與選定地點
 * Places library 由地圖頁的 APIProvider 載入（useMapsLibrary('places')），這裡只接收它。
 */

type PlacesLib = google.maps.PlacesLibrary;
export type LatLng = { lat: number; lng: number };

export interface FoundPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUrl: string;
}

/** 偏好結果的範圍（公尺）；Autocomplete 的上限是 50 公里 */
const BIAS_RADIUS_M = 50_000;
/** 自動定位的結果離旅程其他地點超過這個距離就當作查錯，不採用 */
const MAX_DISTANCE_KM = 300;

/** 查不到的地名記下來，下次打開地圖頁不再重查（換了名稱就會重查） */
const MISS_KEY = 'my_travel_pwa_geocode_miss_v1';

function readMisses(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(MISS_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function addMiss(key: string): void {
  try {
    const misses = readMisses();
    misses.add(key);
    localStorage.setItem(MISS_KEY, JSON.stringify([...misses].slice(-500)));
  } catch {
    // ignore
  }
}

/** 旅程已知座標的中心點，當作搜尋偏好的位置；沒有任何座標時回傳 null */
export function centerOf(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), {
    lat: 0,
    lng: 0,
  });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

function biasCircle(center: LatLng | null): google.maps.CircleLiteral | undefined {
  return center ? { center, radius: BIAS_RADIUS_M } : undefined;
}

/** 行程拿來查座標的文字：有地址用地址，否則用標題（去掉「→」前段等裝飾），前面加上旅程目的地 */
export function itineraryQuery(item: ItineraryItem, destination: string): string {
  const base = item.address?.trim() || item.title;
  return normalizePlaceQuery(base, destination.trim() || undefined);
}

/** 自動定位：每個地名只查一次，查不到的記在 localStorage */
export async function geocodeQuery(
  places: PlacesLib,
  query: string,
  options: { region: string; center: LatLng | null; missKey: string }
): Promise<LatLng | null> {
  if (!query || readMisses().has(options.missKey)) return null;
  try {
    const { places: found } = await places.Place.searchByText({
      textQuery: query,
      fields: ['location'],
      language: 'zh-TW',
      region: options.region || undefined,
      locationBias: biasCircle(options.center),
      maxResultCount: 1,
    });
    const loc = found[0]?.location;
    if (!loc) {
      addMiss(options.missKey);
      return null;
    }
    const point = { lat: loc.lat(), lng: loc.lng() };
    if (
      options.center &&
      calculateDistanceKm(options.center.lat, options.center.lng, point.lat, point.lng) >
        MAX_DISTANCE_KM
    ) {
      addMiss(options.missKey);
      return null;
    }
    return point;
  } catch (err) {
    // 網路或 API 錯誤不記成查不到，下次再試
    console.warn('Google 地點自動定位失敗:', query, err);
    return null;
  }
}

export async function fetchSuggestions(
  places: PlacesLib,
  input: string,
  options: {
    region: string;
    center: LatLng | null;
    sessionToken: google.maps.places.AutocompleteSessionToken;
  }
): Promise<google.maps.places.PlacePrediction[]> {
  const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input,
    sessionToken: options.sessionToken,
    language: 'zh-TW',
    region: options.region || undefined,
    locationBias: biasCircle(options.center),
  });
  return suggestions
    .map((s) => s.placePrediction)
    .filter((p): p is google.maps.places.PlacePrediction => Boolean(p));
}

/** 選定建議後取地點資料；這次 fetchFields 會結束 Autocomplete 的計費 session */
export async function fetchPredictionPlace(
  prediction: google.maps.places.PlacePrediction
): Promise<FoundPlace | null> {
  const place = prediction.toPlace();
  await place.fetchFields({
    fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
  });
  if (!place.location) return null;
  return {
    name: place.displayName || prediction.mainText?.text || prediction.text.text,
    address: place.formattedAddress ?? '',
    lat: place.location.lat(),
    lng: place.location.lng(),
    mapsUrl: place.googleMapsURI ?? '',
  };
}
