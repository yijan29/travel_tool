import { createContext, useContext, useEffect, useState } from 'react';
import {
  buildGoogleMapsDirectionsUrl,
  normalizePlaceQuery,
  resolveFriendlyPlaceUrl,
  resolveReadablePlaceName,
  type DirectionsOptions,
} from './geo';
import { lookupKoreanPlace, type ResolvedPlace } from './placeLookup';

/** 使用者選擇用哪個地圖 App 導航 */
export type MapApp = 'google' | 'naver';

const MAP_APP_STORAGE_KEY = 'my_travel_pwa_map_app_v1';
const MAP_APP_EVENT = 'map-app-change';

export const MAP_APP_LABELS: Record<MapApp, string> = {
  google: 'Google',
  naver: 'Naver',
};

export function loadMapApp(): MapApp {
  try {
    return localStorage.getItem(MAP_APP_STORAGE_KEY) === 'naver' ? 'naver' : 'google';
  } catch {
    return 'google';
  }
}

export function saveMapApp(app: MapApp): void {
  try {
    localStorage.setItem(MAP_APP_STORAGE_KEY, app);
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(MAP_APP_EVENT));
}

/** Naver Map 只有韓國的地圖資料，其他國家的旅程一律用 Google */
export function isNaverCountry(countryCode: string): boolean {
  return countryCode.trim().toLowerCase() === 'kr';
}

/** 目前的旅程能不能用 Naver Map（由 App 依旅程國家提供） */
export const NaverAvailableContext = createContext(false);

export function useNaverAvailable(): boolean {
  return useContext(NaverAvailableContext);
}

/**
 * 讀取目前的導航 App；任何一處切換，所有畫面同步更新。
 * 不在韓國的旅程固定回傳 Google，但不改掉存好的選擇，切回韓國旅程時照舊。
 */
export function useMapApp(): [MapApp, (app: MapApp) => void] {
  const naverAvailable = useNaverAvailable();
  const [app, setApp] = useState<MapApp>(loadMapApp);
  useEffect(() => {
    const sync = () => setApp(loadMapApp());
    window.addEventListener(MAP_APP_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(MAP_APP_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return [naverAvailable ? app : 'google', saveMapApp];
}

function hasCoord(lat?: number | null, lng?: number | null): lat is number {
  return lat !== null && lat !== undefined && lng !== null && lng !== undefined;
}

const NAVER_ROUTE_MODE = {
  transit: 'public',
  walking: 'walk',
  driving: 'car',
} as const;

/**
 * Naver App 連結的參數字串：空格用 %20，不用 URLSearchParams 預設的 +
 * （Naver 文件沒說 App 會把 + 當空格）。值裡真正的 + 已被編成 %2B，不受影響。
 */
function toNaverQuery(params: URLSearchParams): string {
  return params.toString().replace(/\+/g, '%20');
}

export interface NaverLinks {
  /** nmap:// App 連結（手機上開 Naver Map App） */
  appUrl: string;
  /** 沒裝 App 或在電腦上時改開的網頁版 */
  webUrl: string;
}

/**
 * Naver Map 導航連結。
 * Naver 的路線一定要有目的地座標，名稱只當路線上的標籤；沒有座標時改用文字搜尋。
 * 起點沒有座標時省略，Naver 會從目前位置出發。
 * searchText：需要文字搜尋時用的字（電話，沒電話用韓文地址），沒給就用目的地名稱。
 */
export function buildNaverMapLinks(
  {
  destinationName,
  destinationLat,
  destinationLng,
  originName,
  originLat,
  originLng,
  regionHint,
  travelMode = 'transit',
  launchNavigation = false,
  }: DirectionsOptions,
  searchText?: string
): NaverLinks {
  const appname = window.location.origin;
  const destName = normalizePlaceQuery(destinationName, regionHint) || destinationName;
  const query = searchText || destName;
  const webUrl = naverSearchWebUrl(query);

  if (!hasCoord(destinationLat, destinationLng)) {
    const params = new URLSearchParams({ query, appname });
    return { appUrl: `nmap://search?${toNaverQuery(params)}`, webUrl };
  }

  const params = new URLSearchParams();
  const hasOrigin = Boolean(originName) && hasCoord(originLat, originLng);
  if (hasOrigin) {
    params.set('slat', String(originLat));
    params.set('slng', String(originLng));
    params.set('sname', normalizePlaceQuery(originName ?? '', regionHint) || (originName ?? ''));
  }
  params.set('dlat', String(destinationLat));
  params.set('dlng', String(destinationLng));
  params.set('dname', destName);
  params.set('appname', appname);

  // 開車且從目前位置出發 → 直接進入 Naver 車用導航
  const action =
    travelMode === 'driving' && launchNavigation && !hasOrigin
      ? 'navigation'
      : `route/${NAVER_ROUTE_MODE[travelMode]}`;

  return { appUrl: `nmap://${action}?${toNaverQuery(params)}`, webUrl };
}

export interface PlaceOptions {
  name: string;
  lat?: number | null;
  lng?: number | null;
  /** 已存的 Google Maps 連結（若有，Google 直接沿用；Naver 從中取地名） */
  mapsUrl?: string;
  regionHint?: string;
}

function naverSearchWebUrl(query: string): string {
  return query
    ? `https://map.naver.com/p/search/${encodeURIComponent(query)}`
    : 'https://map.naver.com/';
}

/**
 * Naver 地點資訊：有座標就在該點插針（名稱當標籤），沒有座標用文字搜尋。
 * searchText：需要文字搜尋時用的字（電話，沒電話用韓文地址），沒給就用地名。
 */
export function buildNaverPlaceLinks(
  { name, lat, lng, mapsUrl, regionHint }: PlaceOptions,
  searchText?: string
): NaverLinks {
  const appname = window.location.origin;
  const label = resolveReadablePlaceName(name, mapsUrl, regionHint) || name;
  const query = searchText || label;
  const webUrl = naverSearchWebUrl(query);
  if (hasCoord(lat, lng)) {
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      name: label,
      appname,
    });
    return { appUrl: `nmap://place?${toNaverQuery(params)}`, webUrl };
  }
  const params = new URLSearchParams({ query, appname });
  return { appUrl: `nmap://search?${toNaverQuery(params)}`, webUrl };
}

/** 給 <a href> 用的地點資訊網址 */
export function buildPlaceHref(app: MapApp, options: PlaceOptions): string {
  return app === 'naver'
    ? buildNaverPlaceLinks(options).webUrl
    : resolveFriendlyPlaceUrl(
        options.mapsUrl,
        options.name,
        options.lat,
        options.lng,
        options.regionHint
      );
}

/** Naver 文字搜尋用的字：電話最準，沒電話用韓文地址，都沒有回傳 undefined（改用地名） */
function naverSearchText(place: ResolvedPlace | null): string | undefined {
  return place?.phone || place?.address || undefined;
}

function isMobileDevice(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * 先用 Google 把目的地（和起點）查成韓文名稱、地址與座標，再組 Naver 導航連結。
 * 路線靠座標（原本就有的座標優先），韓文名稱當標籤；要文字搜尋時先用電話，沒電話用韓文地址。
 * 查不到時沿用原本的地名。
 */
export async function resolveNaverMapLinks(options: DirectionsOptions): Promise<NaverLinks> {
  const destQuery = normalizePlaceQuery(options.destinationName, options.regionHint);
  const originQuery = options.originName
    ? normalizePlaceQuery(options.originName, options.regionHint)
    : '';
  const [dest, origin] = await Promise.all([
    lookupKoreanPlace(destQuery),
    originQuery ? lookupKoreanPlace(originQuery) : Promise.resolve(null),
  ]);
  return buildNaverMapLinks({
    ...options,
    // 地名已整理過，不再加中文地區前綴
    regionHint: undefined,
    destinationName: dest?.name ?? (destQuery || options.destinationName),
    destinationLat: options.destinationLat ?? dest?.lat,
    destinationLng: options.destinationLng ?? dest?.lng,
    originName: origin?.name ?? (originQuery || options.originName),
    originLat: options.originLat ?? origin?.lat,
    originLng: options.originLng ?? origin?.lng,
  }, naverSearchText(dest));
}

/** 先用 Google 查出韓文名稱、電話、地址與座標，再組 Naver 地點連結（文字搜尋時先用電話，沒電話用地址） */
export async function resolveNaverPlaceLinks(place: PlaceOptions): Promise<NaverLinks> {
  const query = resolveReadablePlaceName(place.name, place.mapsUrl, place.regionHint);
  const found = await lookupKoreanPlace(query);
  return buildNaverPlaceLinks(
    {
      name: found?.name ?? (query || place.name),
      lat: place.lat ?? found?.lat,
      lng: place.lng ?? found?.lng,
    },
    naverSearchText(found)
  );
}

/**
 * 點擊後開 Naver Map（getLinks 會先用 Google 查韓文地名，需要一點時間）。
 * 手機：先嘗試開 Naver Map App，1.5 秒後畫面還在（沒裝 App）就改開網頁版。
 * 電腦：先同步開一個空白分頁（避免被擋彈出視窗），查完再導到網頁版。
 */
export async function openNaverMap(getLinks: () => Promise<NaverLinks>): Promise<void> {
  if (!isMobileDevice()) {
    const win = window.open('', '_blank');
    const links = await getLinks();
    if (win) {
      win.opener = null;
      win.location.href = links.webUrl;
    } else {
      window.open(links.webUrl, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  const links = await getLinks();
  const fallback = window.setTimeout(() => {
    if (!document.hidden) window.location.href = links.webUrl;
  }, 1500);
  const cancel = () => {
    if (document.hidden) window.clearTimeout(fallback);
  };
  document.addEventListener('visibilitychange', cancel, { once: true });
  window.location.href = links.appUrl;
}

/** 給 <a href> 用的網址：Google 直接是路線網址；Naver 是網頁版（點擊時另外處理開 App） */
export function buildNavHref(app: MapApp, options: DirectionsOptions): string {
  return app === 'naver'
    ? buildNaverMapLinks(options).webUrl
    : buildGoogleMapsDirectionsUrl(options);
}
