import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  Polyline,
  useApiIsLoaded,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Flame,
  MapPin,
  Navigation,
  PlusCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { AddPlacePanel } from '../components/AddPlacePanel';
import { CollapsibleFab } from '../components/CollapsibleFab';
import { MapAppToggle } from '../components/MapAppToggle';
import { useNaverAvailable } from '../utils/mapApp';
import { NavLink } from '../components/NavLink';
import type { AccommodationItem, ItineraryItem, PoiItem, TripItem } from '../types/travel';
import {
  calculateDistanceKm,
  formatDistance,
} from '../utils/geo';
import { buildDateByDay, buildDayList } from '../utils/tripDays';
import { sortDayItems } from '../utils/itineraryOrder';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { StickyDayBar } from '../components/StickyDayBar';
import {
  centerOf,
  fetchPredictionPlace,
  fetchSuggestions,
  geocodeQuery,
  itineraryQuery,
  type FoundPlace,
} from '../utils/placeSearch';

interface MapPoiPageProps {
  activeTrip: TripItem;
  itinerary: ItineraryItem[];
  /** 住宿清單：住宿行程沒有座標時，從這裡拿當晚飯店的座標或地址 */
  accommodations: AccommodationItem[];
  pois: PoiItem[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onAddPoiToDay: (item: Omit<ItineraryItem, 'id' | 'trip_id'>) => Promise<void>;
  /** 自動定位後把查到的座標寫回行程 */
  onUpdateItineraryBatch: (items: ItineraryItem[]) => Promise<void>;
  /** 搜尋到的地點插到指定位置：新增一筆並一起更新要重排的行程 */
  onInsertItinerary: (
    item: Omit<ItineraryItem, 'id' | 'trip_id'>,
    changed: ItineraryItem[]
  ) => Promise<void>;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const GOOGLE_MAPS_MAP_ID =
  (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';
const HAS_MAPS_KEY = Boolean(
  GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.includes('YOUR_GOOGLE_MAPS_API_KEY')
);

const DEFAULT_CENTER = { lat: 35.1587, lng: 129.1604 };

const ROUTE_COLOR = '#2563eb';

/** 加入行程預覽時，新地點在路線裡的暫時 id */
const PREVIEW_ID = '__preview__';

type LatLng = { lat: number; lng: number };

type Located = { id: string; lat: number; lng: number };

/** 自動定位的做法：直接用住宿清單的座標，或拿文字去 Google 查 */
type LocateTarget = { id: string; point: LatLng } | { id: string; query: string };

/** 這天住的飯店：入住日 ≤ 日期 < 退房日；找不到再看退房日剛好是這天的 */
function findStay(item: ItineraryItem, stays: AccommodationItem[]): AccommodationItem | undefined {
  if (!item.date) return undefined;
  return (
    stays.find(
      (a) => a.check_in_date && a.check_in_date <= item.date && (!a.check_out_date || item.date < a.check_out_date)
    ) ?? stays.find((a) => a.check_out_date === item.date)
  );
}

/**
 * 沒有座標的行程要怎麼定位，不用定位或沒辦法定位時回傳 null。
 * 住宿的名稱常查不到，一律用地址（行程填的地址，沒有就用當晚住宿的地址），不拿名稱查。
 * 純交通（標題沒寫「→ 目的地」）查了也不準，略過。
 */
function locateTarget(
  item: ItineraryItem,
  stays: AccommodationItem[],
  destination: string
): LocateTarget | null {
  const ownAddress = item.address?.trim() ?? '';
  const hasPoint = item.lat !== null && item.lng !== null;

  if (item.category === '住宿') {
    const stay = findStay(item, stays);
    const stayAddress = stay?.local_address.trim() ?? '';
    // 住宿清單填了座標就以它為準；之前用地址查到的位置也換成它
    if (stay && stay.lat !== null && stay.lng !== null && (!ownAddress || ownAddress === stayAddress)) {
      if (item.lat === stay.lat && item.lng === stay.lng) return null;
      return { id: item.id, point: { lat: stay.lat, lng: stay.lng } };
    }
    if (hasPoint) return null;
    const address = ownAddress || stayAddress;
    return address ? { id: item.id, query: address } : null;
  }

  if (hasPoint) return null;
  if (!item.title.trim() && !ownAddress) return null;
  if (item.category === '交通' && !item.title.includes('→') && !ownAddress) return null;
  const query = itineraryQuery(item, destination);
  return query ? { id: item.id, query } : null;
}

/**
 * 沒有座標的行程用 Google Places 查座標，查到就寫回行程（之後就不用再查）。
 * 同一筆行程、同一個名稱在這次開啟期間只查一次。
 */
function AutoLocate({
  targets,
  trip,
  center,
  onLocated,
  onPendingChange,
}: {
  targets: LocateTarget[];
  trip: TripItem;
  center: LatLng | null;
  onLocated: (located: Located[]) => void;
  onPendingChange: (delta: number) => void;
}) {
  const places = useMapsLibrary('places');
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    if (!places) return;
    const keyOf = (t: LocateTarget) =>
      'point' in t ? `${t.id}|${t.point.lat},${t.point.lng}` : `${t.id}|${t.query}`;
    const todo = targets.filter((t) => !attempted.current.has(keyOf(t)));
    if (todo.length === 0) return;
    todo.forEach((t) => attempted.current.add(keyOf(t)));

    // 住宿清單已有座標的直接用，不必查 Google
    const direct: Located[] = todo.flatMap((t) => ('point' in t ? [{ id: t.id, ...t.point }] : []));
    const queries = todo.flatMap((t) => ('query' in t ? [t] : []));
    if (queries.length === 0) {
      onLocated(direct);
      return;
    }

    onPendingChange(queries.length);
    void (async () => {
      const located: Located[] = [...direct];
      for (const { id, query } of queries) {
        const point = await geocodeQuery(places, query, {
          region: trip.country_code,
          center,
          missKey: `${trip.id}|${query}`,
        });
        if (point) located.push({ id, ...point });
      }
      if (located.length > 0) onLocated(located);
      onPendingChange(-queries.length);
    })();
    // center 只當偏好位置，變動時不必重查
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, targets, trip.id]);

  return null;
}

/** 浮在地圖上方的地點搜尋框：邊打字邊列出 Google 建議，選了就移過去並插針 */
function PlaceSearchBox({
  region,
  center,
  onPick,
}: {
  region: string;
  center: LatLng | null;
  onPick: (place: FoundPlace) => void;
}) {
  const places = useMapsLibrary('places');
  const map = useMap();
  const [input, setInput] = useState('');
  const [predictions, setPredictions] = useState<google.maps.places.PlacePrediction[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 一次搜尋（打字到選定）共用一個 session token，Google 只算一次費用
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    const q = input.trim();
    if (!places || q.length < 2) {
      setPredictions([]);
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      tokenRef.current ??= new places.AutocompleteSessionToken();
      fetchSuggestions(places, q, { region, center, sessionToken: tokenRef.current })
        .then((found) => {
          if (stale) return;
          setPredictions(found.slice(0, 5));
          setError(found.length === 0 ? '找不到符合的地點' : '');
        })
        .catch((err: unknown) => {
          console.warn('Google 地點搜尋失敗:', err);
          if (!stale) setError('搜尋失敗，請確認 API key 已啟用 Places API (New)');
        });
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [input, places, region, center]);

  const clear = () => {
    setInput('');
    setPredictions([]);
    setError('');
  };

  const pick = async (prediction: google.maps.places.PlacePrediction) => {
    setBusy(true);
    try {
      const found = await fetchPredictionPlace(prediction);
      tokenRef.current = null;
      if (!found) {
        setError('這個地點沒有座標');
        return;
      }
      map?.panTo({ lat: found.lat, lng: found.lng });
      map?.setZoom(16);
      onPick(found);
      clear();
    } catch (err) {
      console.warn('Google 地點資料取得失敗:', err);
      setError('取得地點資料失敗');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-2.5 py-2 shadow-xs focus-within:border-brand-600">
        <Search className="h-4 w-4 shrink-0 text-ink-400" />
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && predictions[0]) {
              e.preventDefault();
              void pick(predictions[0]);
            } else if (e.key === 'Escape') {
              clear();
            }
          }}
          placeholder="搜尋地點"
          aria-label="搜尋地點"
          disabled={!places || busy}
          className="min-w-0 flex-1 bg-transparent text-xs text-ink-800 outline-none placeholder:text-ink-400 [&::-webkit-search-cancel-button]:hidden"
        />
        {input && (
          <button type="button" onClick={clear} aria-label="清除搜尋" className="text-ink-400">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {(predictions.length > 0 || error) && input.trim().length >= 2 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-md">
          {predictions.map((p) => (
            <li key={p.placeId}>
              <button
                type="button"
                onClick={() => void pick(p)}
                disabled={busy}
                className="block w-full px-3 py-2 text-left hover:bg-ink-50"
              >
                <span className="block truncate text-xs font-semibold text-ink-800">
                  {p.mainText?.text ?? p.text.text}
                </span>
                {p.secondaryText?.text && (
                  <span className="block truncate text-[11px] text-ink-500">
                    {p.secondaryText.text}
                  </span>
                )}
              </button>
            </li>
          ))}
          {predictions.length === 0 && error && (
            <li className="px-3 py-2 text-[11px] text-ink-500">{error}</li>
          )}
        </ul>
      )}
    </div>
  );
}

/** 切換旅程／天數／顯示模式時，把鏡頭移到要看的點；只有一個點就置中，多個點就全部框進畫面 */
function MapAutoFit({ points, triggerKey }: { points: LatLng[]; triggerKey: string }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    if (points.length === 0) {
      map.panTo(DEFAULT_CENTER);
    } else if (points.length === 1) {
      map.panTo(points[0]);
    } else {
      const bounds = new google.maps.LatLngBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, 48);
    }
    // 只在切換時自動移動，之後使用者可以自由拖曳縮放
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, triggerKey]);
  return null;
}

/** 依時間順序把當天行程點連起來，線上帶方向箭頭 */
function DayRoute({ path }: { path: LatLng[] }) {
  const apiLoaded = useApiIsLoaded();
  if (!apiLoaded || path.length < 2) return null;
  return (
    <Polyline
      path={path}
      strokeColor={ROUTE_COLOR}
      strokeOpacity={0.85}
      strokeWeight={4}
      geodesic
      icons={[
        {
          icon: {
            path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 3,
            strokeColor: ROUTE_COLOR,
            fillColor: ROUTE_COLOR,
            fillOpacity: 1,
          },
          offset: '40px',
          repeat: '90px',
        },
      ]}
    />
  );
}

type MapLayer = 'day' | 'pois' | 'all';

const MAP_LAYER_IDS: readonly MapLayer[] = ['day', 'pois', 'all'];

const MAP_LAYERS: { id: MapLayer; label: string }[] = [
  { id: 'day', label: '當天行程' },
  { id: 'pois', label: '景點池' },
  { id: 'all', label: '全部' },
];

type SelectedPin =
  | { type: 'itinerary'; item: ItineraryItem }
  | { type: 'poi'; item: PoiItem }
  | { type: 'search'; item: FoundPlace };

export function MapPoiPage({
  activeTrip,
  itinerary,
  accommodations,
  pois,
  selectedDay,
  onSelectDay,
  onAddPoiToDay,
  onUpdateItineraryBatch,
  onInsertItinerary,
}: MapPoiPageProps) {
  const naverAvailable = useNaverAvailable();
  const [categoryFilter, setCategoryFilter] = useState<string>('全部');
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  // 換到別的分頁再回來，停在上次選的圖層
  const [mapLayer, setMapLayer] = useRememberedTab<MapLayer>('map_layer', MAP_LAYER_IDS, 'day');
  const [searchResult, setSearchResult] = useState<FoundPlace | null>(null);
  const [addingPlace, setAddingPlace] = useState<FoundPlace | null>(null);
  // 加入行程時新地點要插在當天第幾個（0 = 最前面）
  const [insertPosition, setInsertPosition] = useState(0);
  const mapBlockRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  // Day 列與圖層列：往下捲時決定何時顯示固定的 Day 列、換天後捲回哪裡
  const dayPillsRef = useRef<HTMLDivElement>(null);
  const layerRowRef = useRef<HTMLDivElement>(null);
  const [locatingCount, setLocatingCount] = useState(0);
  // 加入行程時只看當天路線，景點池先收起來
  const previewing = addingPlace !== null;
  const showDay = mapLayer !== 'pois' || previewing;
  const showPois = mapLayer !== 'day' && !previewing;

  const dayList = useMemo(
    () => buildDayList(activeTrip, itinerary, selectedDay),
    [activeTrip, itinerary, selectedDay]
  );
  const dateByDay = useMemo(
    () => buildDateByDay(activeTrip, itinerary, dayList),
    [activeTrip, itinerary, dayList]
  );

  // 和行程頁同一個順序（含拖曳後的順序），地圖連線才會一致
  const dayItinerary = useMemo(
    () =>
      sortDayItems(
        itinerary.filter((it) => it.day_num === selectedDay),
        activeTrip.timezone || 'Asia/Seoul'
      ),
    [itinerary, selectedDay, activeTrip.timezone]
  );

  const dayDate = dateByDay.get(selectedDay) ?? '';

  const mappedDayItems = useMemo(
    () => dayItinerary.filter((it) => it.lat !== null && it.lng !== null),
    [dayItinerary]
  );

  const locateTargets = useMemo(
    () =>
      dayItinerary.flatMap((it) => {
        const target = locateTarget(it, accommodations, activeTrip.destination);
        return target ? [target] : [];
      }),
    [dayItinerary, accommodations, activeTrip.destination]
  );

  const unmappedDayItems = useMemo(
    () => dayItinerary.filter((it) => it.lat === null || it.lng === null),
    [dayItinerary]
  );

  // 加入行程時：地圖畫出新地點插進去後的路線
  const routeItems = useMemo(() => {
    if (!addingPlace) return mappedDayItems;
    const preview = {
      id: PREVIEW_ID,
      title: addingPlace.name,
      time_slot: '',
      lat: addingPlace.lat,
      lng: addingPlace.lng,
    } as ItineraryItem;
    return [
      ...dayItinerary.slice(0, insertPosition),
      preview,
      ...dayItinerary.slice(insertPosition),
    ].filter((it) => it.lat !== null && it.lng !== null);
  }, [addingPlace, insertPosition, dayItinerary, mappedDayItems]);

  const dayPath = useMemo<LatLng[]>(
    () => routeItems.map((it) => ({ lat: it.lat as number, lng: it.lng as number })),
    [routeItems]
  );

  const filteredPois = useMemo(() => {
    const base =
      categoryFilter === '全部'
        ? pois
        : pois.filter((p) => p.category === categoryFilter);

    return base.map((poi) => {
      let nearestKm: number | null = null;
      if (poi.lat !== null && poi.lng !== null && mappedDayItems.length > 0) {
        nearestKm = Math.min(
          ...mappedDayItems.map((it) =>
            calculateDistanceKm(
              it.lat as number,
              it.lng as number,
              poi.lat as number,
              poi.lng as number
            )
          )
        );
      }
      return { poi, nearestKm };
    });
  }, [pois, categoryFilter, mappedDayItems]);

  const poiPoints = useMemo<LatLng[]>(
    () =>
      filteredPois
        .filter(({ poi }) => poi.lat !== null && poi.lng !== null)
        .map(({ poi }) => ({ lat: poi.lat as number, lng: poi.lng as number })),
    [filteredPois]
  );

  // 鏡頭要框住的點：看當天行程就框當天；當天沒有座標或只看景點池就框景點池
  const focusPoints = useMemo<LatLng[]>(() => {
    if (showDay && dayPath.length > 0) return dayPath;
    return showPois ? poiPoints : [];
  }, [showDay, showPois, dayPath, poiPoints]);

  // 旅程已知座標的中心，搜尋與自動定位都偏好這附近的結果
  const tripCenter = useMemo(
    () =>
      centerOf(
        [...itinerary, ...pois]
          .filter((p) => p.lat !== null && p.lng !== null)
          .map((p) => ({ lat: p.lat as number, lng: p.lng as number }))
      ),
    [itinerary, pois]
  );

  // 自動定位是非同步的，寫回時要用最新的行程與更新函式
  const latestRef = useRef({ itinerary, onUpdateItineraryBatch });
  useEffect(() => {
    latestRef.current = { itinerary, onUpdateItineraryBatch };
  }, [itinerary, onUpdateItineraryBatch]);

  const handleLocated = useCallback((located: Located[]) => {
    const { itinerary: latest, onUpdateItineraryBatch: update } = latestRef.current;
    const changed = located.flatMap(({ id, lat, lng }) => {
      const item = latest.find((it) => it.id === id);
      // 查的期間使用者自己填了座標就不蓋掉
      if (!item || (item.lat === lat && item.lng === lng)) return [];
      // 已經有座標的只有住宿會再定位（換成住宿清單填的座標）
      if (item.lat !== null && item.lng !== null && item.category !== '住宿') return [];
      return [{ ...item, lat, lng }];
    });
    if (changed.length > 0) void update(changed);
  }, []);

  const handlePendingChange = useCallback((delta: number) => {
    setLocatingCount((n) => Math.max(0, n + delta));
  }, []);

  const handlePickSearch = useCallback((place: FoundPlace) => {
    setSearchResult(place);
    setSelectedPin({ type: 'search', item: place });
  }, []);

  /** 接在當天最後一個行程的下一個小時 */
  const nextTimeSlot = () => {
    const lastSlot = dayItinerary[dayItinerary.length - 1]?.time_slot ?? '14:00';
    const [hStr, mStr] = lastSlot.split(':');
    const nextHour = Math.min(22, (Number(hStr) || 14) + 1);
    return `${String(nextHour).padStart(2, '0')}:${mStr || '00'}`;
  };

  const handleSaveSearchResult = async (
    item: Omit<ItineraryItem, 'id' | 'trip_id'>,
    changed: ItineraryItem[]
  ) => {
    await onInsertItinerary(item, changed);
    setSearchResult(null);
    setSelectedPin(null);
  };

  const openAddPanel = (place: FoundPlace) => {
    setAddingPlace(place);
    setInsertPosition(dayItinerary.length);
    setSelectedPin(null);
  };

  const closeAddPanel = () => setAddingPlace(null);

  // 加入面板開著時換天（面板或頁面上方的 Day 按鈕都算），預設放到那天最後
  const dayCountRef = useRef(dayItinerary.length);
  dayCountRef.current = dayItinerary.length;
  useEffect(() => {
    setInsertPosition(dayCountRef.current);
  }, [selectedDay]);

  // 打開加入面板：地圖固定在頁首下方，捲到讓地圖在上、面板在下
  useEffect(() => {
    if (!addingPlace) return;
    setHeaderHeight(document.querySelector('header')?.getBoundingClientRect().height ?? 0);
    window.requestAnimationFrame(() =>
      mapBlockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    );
  }, [addingPlace]);

  const handleChangeLayer = (layer: MapLayer) => {
    setMapLayer(layer);
    setSelectedPin(null);
  };

  const handleQuickAdd = async (poi: PoiItem) => {
    const nextSlot = nextTimeSlot();

    const recommendedNote =
      poi.recommended_items.length > 0
        ? `必試：${poi.recommended_items.join('、')}。${poi.summary}`
        : poi.summary;

    await onAddPoiToDay({
      day_num: selectedDay,
      date: dayDate,
      time_slot: nextSlot,
      duration_min: poi.estimated_stay_minutes || 60,
      title: poi.name,
      category: poi.category || '景點',
      transit_note: `${poi.city_or_area}（從推薦景點池加入）`,
      note: recommendedNote,
      lat: poi.lat,
      lng: poi.lng,
      maps_url: poi.google_maps_url,
      status: 'planned',
    });
  };

  const categories = ['全部', '景點', '食物', '飲料', '購物', '住宿'];

  return (
    // 底部留白，最後一張卡片的按鈕才不會被浮動的地圖切換蓋住
    <div className="space-y-4 pb-12">
      {/* 地圖切換浮在右下角，捲到哪都切得到；只有韓國旅程需要 Naver，其他國家不顯示 */}
      {naverAvailable && (
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-20 mx-auto flex max-w-xl justify-end px-4 safe-bottom">
        {/* 和行程頁 ＋ 下方的切換對齊；可以往下收起（和行程、記帳頁一起） */}
        <CollapsibleFab>
          <MapAppToggle floating className="pointer-events-auto" />
        </CollapsibleFab>
      </div>
      )}

      {/* Day switcher（往下捲時換成固定在頂端的精簡 Day 列） */}
      <StickyDayBar
        options={dayList.map((day) => ({ value: day, label: `Day ${day}` }))}
        selected={selectedDay}
        onSelect={(day) => {
          onSelectDay(day);
          setSelectedPin(null);
        }}
        enabled={!previewing}
        anchorRef={dayPillsRef}
        scrollTargetRef={layerRowRef}
      />
      <div ref={dayPillsRef} className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {dayList.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => {
                onSelectDay(day);
                setSelectedPin(null);
              }}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                day === selectedDay
                  ? 'bg-brand-700 text-white'
                  : 'bg-white text-ink-600 border border-ink-200'
              }`}
            >
              Day {day}
            </button>
          ))}
        </div>
      </div>

      {/* 地圖顯示圖層：當天行程／景點池／全部 */}
      <div ref={layerRowRef} className="flex items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="地圖顯示內容"
          className="inline-flex rounded-xl border border-ink-200 bg-white p-0.5"
        >
          {MAP_LAYERS.map((layer) => (
            <button
              key={layer.id}
              type="button"
              role="radio"
              aria-checked={mapLayer === layer.id}
              onClick={() => handleChangeLayer(layer.id)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                mapLayer === layer.id ? 'bg-brand-700 text-white' : 'text-ink-600'
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[11px] text-ink-500">
          {showDay && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
              Day {selectedDay}
            </span>
          )}
          {showPois && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
              推薦
            </span>
          )}
        </div>
      </div>

      {showDay && locatingCount > 0 && (
        <p className="text-[11px] text-ink-500">正在用 Google 查行程的位置…</p>
      )}
      {showDay &&
        locatingCount === 0 &&
        unmappedDayItems.length > 0 && (
          <p className="text-[11px] leading-relaxed text-ink-500">
            Day {selectedDay} 有 {unmappedDayItems.length} 個行程查不到位置，沒畫在地圖上：
            <span className="font-semibold text-ink-700">
              {unmappedDayItems.map((it) => it.title || it.address || '（未命名）').join('、')}
            </span>
            。可以在行程裡填地址或座標。
          </p>
        )}

      {/* Google Maps Container：搜尋框在地圖正上方，不擋地圖 */}
      {HAS_MAPS_KEY ? (
        <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
          <AutoLocate
            targets={locateTargets}
            trip={activeTrip}
            center={tripCenter}
            onLocated={handleLocated}
            onPendingChange={handlePendingChange}
          />
          {/* 加入行程時地圖固定在頁首下方，捲動面板時還看得到路線 */}
          <div
            ref={mapBlockRef}
            className={previewing ? 'sticky z-10 bg-ink-50 py-2' : 'space-y-2'}
            style={previewing ? { top: headerHeight, scrollMarginTop: headerHeight } : undefined}
          >
            {!previewing && (
              <PlaceSearchBox
                region={activeTrip.country_code}
                center={tripCenter}
                onPick={handlePickSearch}
              />
            )}
            <div
              className={`w-full overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs ${
                previewing ? 'h-56 sm:h-72' : 'h-72 sm:h-80'
              }`}
            >
              <GoogleMap
                defaultCenter={focusPoints[0] ?? DEFAULT_CENTER}
                defaultZoom={12}
                mapId={GOOGLE_MAPS_MAP_ID}
                gestureHandling="greedy"
                disableDefaultUI={false}
              >
                <MapAutoFit
                  points={focusPoints}
                  triggerKey={`${activeTrip.id}-${selectedDay}-${mapLayer}-${addingPlace?.name ?? ''}`}
                />

                {showDay && <DayRoute path={dayPath} />}

                {showDay && routeItems.map((item, idx) =>
                  item.id === PREVIEW_ID ? (
                    <AdvancedMarker
                      key={item.id}
                      position={{ lat: item.lat as number, lng: item.lng as number }}
                      title={item.title}
                      zIndex={1000}
                    >
                      <Pin
                        background="#16a34a"
                        borderColor="#15803d"
                        glyphColor="#ffffff"
                        glyph={String(idx + 1)}
                        scale={1.2}
                      />
                    </AdvancedMarker>
                  ) : (
                    <AdvancedMarker
                      key={item.id}
                      position={{ lat: item.lat as number, lng: item.lng as number }}
                      title={`${item.time_slot} ${item.title}`}
                      onClick={() => setSelectedPin({ type: 'itinerary', item })}
                    >
                      <Pin
                        background="#2563eb"
                        borderColor="#1d4ed8"
                        glyphColor="#ffffff"
                        glyph={String(idx + 1)}
                      />
                    </AdvancedMarker>
                  )
                )}

                {showPois && filteredPois
                  .filter(({ poi }) => poi.lat !== null && poi.lng !== null)
                  .map(({ poi }) => (
                    <AdvancedMarker
                      key={poi.id}
                      position={{ lat: poi.lat as number, lng: poi.lng as number }}
                      title={poi.name}
                      onClick={() => setSelectedPin({ type: 'poi', item: poi })}
                    >
                      <Pin
                        background="#f97316"
                        borderColor="#c2410c"
                        glyphColor="#ffffff"
                      />
                    </AdvancedMarker>
                  ))}

                {searchResult && !previewing && (
                  <AdvancedMarker
                    position={{ lat: searchResult.lat, lng: searchResult.lng }}
                    title={searchResult.name}
                    onClick={() => setSelectedPin({ type: 'search', item: searchResult })}
                  >
                    <Pin background="#16a34a" borderColor="#15803d" glyphColor="#ffffff" />
                  </AdvancedMarker>
                )}

                {selectedPin &&
                  selectedPin.item.lat !== null &&
                  selectedPin.item.lng !== null && (
                    <InfoWindow
                      position={{
                        lat: selectedPin.item.lat,
                        lng: selectedPin.item.lng,
                      }}
                      onCloseClick={() => setSelectedPin(null)}
                    >
                      <div className="max-w-[210px] space-y-1.5 p-0.5 text-xs text-ink-800">
                        {selectedPin.type === 'search' ? (
                          <>
                            <p className="font-bold text-green-700">{selectedPin.item.name}</p>
                            {selectedPin.item.address && (
                              <p className="text-[11px] text-ink-600">{selectedPin.item.address}</p>
                            )}
                            <div className="mt-1 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openAddPanel(selectedPin.item)}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                <PlusCircle className="h-3.5 w-3.5" />
                                加入行程
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchResult(null);
                                  setSelectedPin(null);
                                }}
                                className="rounded-lg border border-ink-200 px-2.5 py-1 text-[11px] font-semibold text-ink-600"
                              >
                                移除
                              </button>
                            </div>
                          </>
                        ) : selectedPin.type === 'itinerary' ? (
                          <>
                            <p className="font-bold text-blue-700">
                              {selectedPin.item.time_slot} · {selectedPin.item.title}
                            </p>
                            {selectedPin.item.transit_note && (
                              <p className="text-[11px] text-ink-600">
                                🚃 {selectedPin.item.transit_note}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <p className="font-bold text-orange-700">
                              {selectedPin.item.name}
                            </p>
                            <p className="text-[11px] text-ink-600">
                              {selectedPin.item.summary}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleQuickAdd(selectedPin.item)}
                              className="mt-1 inline-flex items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              <PlusCircle className="h-3.5 w-3.5" />
                              加入 Day {selectedDay}
                            </button>
                          </>
                        )}
                      </div>
                    </InfoWindow>
                  )}
              </GoogleMap>
            </div>
          </div>
        </APIProvider>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs">
          <div className="flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-ink-100 to-brand-50/70 px-5 py-7 text-center">
            <Compass className="h-9 w-9 text-brand-700" />
            <h3 className="text-sm font-bold text-ink-800">
              Google Maps 互動地圖待啟用
            </h3>
            <p className="max-w-sm text-xs leading-relaxed text-ink-600">
              請在 <code className="rounded bg-white px-1.5 py-0.5">frontend/.env.local</code> 填入{' '}
              <code className="rounded bg-white px-1.5 py-0.5">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
              即可顯示藍／橘雙色圖釘地圖。目前仍可透過下方清單計算距離並一鍵開啟手機原生導航！
            </p>
          </div>
        </div>
      )}

      {addingPlace && (
        <AddPlacePanel
          key={`${addingPlace.lat},${addingPlace.lng}`}
          place={addingPlace}
          trip={activeTrip}
          dayList={dayList}
          dateByDay={dateByDay}
          day={selectedDay}
          onDayChange={onSelectDay}
          ordered={dayItinerary}
          position={insertPosition}
          onPositionChange={setInsertPosition}
          onSave={handleSaveSearchResult}
          onClose={closeAddPanel}
        />
      )}

      {/* POI Explorer List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink-900">
            <Sparkles className="h-4 w-4 text-amber-500" />
            {activeTrip.destination || activeTrip.name} 推薦景點池（{filteredPois.length}）
          </h2>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                categoryFilter === cat
                  ? 'bg-amber-500 text-white'
                  : 'border border-ink-200 bg-white text-ink-600'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {filteredPois.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center text-xs leading-relaxed text-ink-500">
            此旅程尚未建立專屬景點池（或此分類無符合項目）。
            <br />
            請建立 <code className="rounded bg-ink-100 px-1 py-0.5 font-mono text-[11px]">scraper/trips/{activeTrip.id}.txt</code> 後執行{' '}
            <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] text-ink-700">
              scraper_pipeline.py --trip {activeTrip.id}
            </code>{' '}
            產生專屬景點資料。
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredPois.map(({ poi, nearestKm }) => (
              <article
                key={poi.id}
                className="rounded-2xl border border-ink-200 bg-white p-4 shadow-xs"
              >
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  <div>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">
                        {poi.category}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-ink-500">
                        <MapPin className="h-3 w-3" />
                        {poi.city_or_area}
                      </span>
                      {nearestKm !== null && (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                          距 Day {selectedDay} 最近 {formatDistance(nearestKm)}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-ink-900">{poi.name}</h3>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                    <Flame className="h-3 w-3" />
                    {poi.mention_count} 篇推薦
                  </span>
                </div>

                <p className="mb-2 text-xs leading-relaxed text-ink-600">
                  {poi.summary}
                </p>

                {poi.recommended_items.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {poi.recommended_items.map((item) => (
                      <span
                        key={item}
                        className="rounded-lg bg-ink-100 px-2 py-0.5 text-[11px] font-medium text-ink-700"
                      >
                        ★ {item}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleQuickAdd(poi)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 py-2 text-xs font-semibold text-white hover:bg-brand-800"
                  >
                    <PlusCircle className="h-4 w-4" />
                    一鍵加入 Day {selectedDay}
                  </button>
                  <NavLink
                    options={{
                      originName: dayItinerary[dayItinerary.length - 1]?.title,
                      originLat: dayItinerary[dayItinerary.length - 1]?.lat,
                      originLng: dayItinerary[dayItinerary.length - 1]?.lng,
                      destinationName: poi.name,
                      destinationLat: poi.lat,
                      destinationLng: poi.lng,
                      regionHint: poi.city_or_area,
                      travelMode: 'transit',
                      launchNavigation: dayItinerary.length === 0,
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-ink-200 px-3 py-2 text-xs font-semibold text-ink-700 hover:bg-ink-50"
                  >
                    <Navigation className="h-3.5 w-3.5 text-brand-700" />
                    導航
                  </NavLink>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
