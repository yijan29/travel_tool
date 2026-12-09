import { useEffect, useState } from 'react';
import {
  buildGoogleMapsDirectionsUrl,
  normalizePlaceQuery,
  resolveFriendlyPlaceUrl,
  resolveReadablePlaceName,
  type DirectionsOptions,
} from './geo';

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

/** 讀取目前的導航 App 偏好；任何一處切換，所有畫面同步更新 */
export function useMapApp(): [MapApp, (app: MapApp) => void] {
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
  return [app, saveMapApp];
}

function hasCoord(lat?: number | null, lng?: number | null): lat is number {
  return lat !== null && lat !== undefined && lng !== null && lng !== undefined;
}

const NAVER_ROUTE_MODE = {
  transit: 'public',
  walking: 'walk',
  driving: 'car',
} as const;

export interface NaverLinks {
  /** nmap:// App 連結（手機上開 Naver Map App） */
  appUrl: string;
  /** 沒裝 App 或在電腦上時改開的網頁版 */
  webUrl: string;
}

/**
 * Naver Map 導航連結。
 * Naver 的路線一定要有目的地座標；沒有座標時改用地名搜尋。
 * 起點沒有座標時省略，Naver 會從目前位置出發。
 */
export function buildNaverMapLinks({
  destinationName,
  destinationLat,
  destinationLng,
  originName,
  originLat,
  originLng,
  regionHint,
  travelMode = 'transit',
  launchNavigation = false,
}: DirectionsOptions): NaverLinks {
  const appname = window.location.origin;
  const destName = normalizePlaceQuery(destinationName, regionHint) || destinationName;
  const webUrl = naverSearchWebUrl(destName);

  if (!hasCoord(destinationLat, destinationLng)) {
    const params = new URLSearchParams({ query: destName, appname });
    return { appUrl: `nmap://search?${params.toString()}`, webUrl };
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

  return { appUrl: `nmap://${action}?${params.toString()}`, webUrl };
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

/** Naver 地點資訊：有座標就在該點顯示地點，沒有座標用地名搜尋 */
export function buildNaverPlaceLinks({ name, lat, lng, mapsUrl, regionHint }: PlaceOptions): NaverLinks {
  const appname = window.location.origin;
  const query = resolveReadablePlaceName(name, mapsUrl, regionHint) || name;
  const webUrl = naverSearchWebUrl(query);
  if (hasCoord(lat, lng)) {
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      name: query,
      appname,
    });
    return { appUrl: `nmap://place?${params.toString()}`, webUrl };
  }
  const params = new URLSearchParams({ query, appname });
  return { appUrl: `nmap://search?${params.toString()}`, webUrl };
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

function isMobileDevice(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * 手機：先嘗試開 Naver Map App，1.5 秒後畫面還在（沒裝 App）就改開網頁版。
 * 電腦：直接開網頁版。
 */
export function openNaverMap(links: NaverLinks): void {
  if (!isMobileDevice()) {
    window.open(links.webUrl, '_blank', 'noopener,noreferrer');
    return;
  }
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
