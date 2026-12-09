import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  Polyline,
  useApiIsLoaded,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Flame,
  MapPin,
  Navigation,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { MapAppToggle } from '../components/MapAppToggle';
import { NavLink } from '../components/NavLink';
import type { ItineraryItem, PoiItem, TripItem } from '../types/travel';
import {
  calculateDistanceKm,
  formatDistance,
  resolveFriendlyPlaceUrl,
} from '../utils/geo';
import { buildDateByDay, buildDayList } from '../utils/tripDays';
import { sortDayItems } from '../utils/itineraryOrder';

interface MapPoiPageProps {
  activeTrip: TripItem;
  itinerary: ItineraryItem[];
  pois: PoiItem[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onAddPoiToDay: (item: Omit<ItineraryItem, 'id' | 'trip_id'>) => Promise<void>;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const GOOGLE_MAPS_MAP_ID =
  (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';
const HAS_MAPS_KEY = Boolean(
  GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.includes('YOUR_GOOGLE_MAPS_API_KEY')
);

const DEFAULT_CENTER = { lat: 35.1587, lng: 129.1604 };

const ROUTE_COLOR = '#2563eb';

type LatLng = { lat: number; lng: number };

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

const MAP_LAYERS: { id: MapLayer; label: string }[] = [
  { id: 'day', label: '當天行程' },
  { id: 'pois', label: '景點池' },
  { id: 'all', label: '全部' },
];

type SelectedPin =
  | { type: 'itinerary'; item: ItineraryItem }
  | { type: 'poi'; item: PoiItem };

export function MapPoiPage({
  activeTrip,
  itinerary,
  pois,
  selectedDay,
  onSelectDay,
  onAddPoiToDay,
}: MapPoiPageProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('全部');
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  const [mapLayer, setMapLayer] = useState<MapLayer>('day');
  const showDay = mapLayer !== 'pois';
  const showPois = mapLayer !== 'day';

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

  const dayPath = useMemo<LatLng[]>(
    () => mappedDayItems.map((it) => ({ lat: it.lat as number, lng: it.lng as number })),
    [mappedDayItems]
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

  const handleChangeLayer = (layer: MapLayer) => {
    setMapLayer(layer);
    setSelectedPin(null);
  };

  const handleQuickAdd = async (poi: PoiItem) => {
    const lastSlot = dayItinerary[dayItinerary.length - 1]?.time_slot ?? '14:00';
    const [hStr, mStr] = lastSlot.split(':');
    const nextHour = Math.min(22, (Number(hStr) || 14) + 1);
    const nextSlot = `${String(nextHour).padStart(2, '0')}:${mStr || '00'}`;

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
    <div className="space-y-4">
      {/* Day switcher */}
      <div className="flex items-center justify-between gap-2">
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
      <div className="flex items-center justify-between gap-2">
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

      {showDay && dayItinerary.length > 0 && mappedDayItems.length < dayItinerary.length && (
        <p className="text-[11px] text-ink-500">
          Day {selectedDay} 有 {dayItinerary.length - mappedDayItems.length} 個行程沒有座標，沒畫在地圖上。
        </p>
      )}

      {/* Google Maps Container */}
      <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs">
        {HAS_MAPS_KEY ? (
          <div className="h-72 w-full sm:h-80">
            <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
              <GoogleMap
                defaultCenter={focusPoints[0] ?? DEFAULT_CENTER}
                defaultZoom={12}
                mapId={GOOGLE_MAPS_MAP_ID}
                gestureHandling="greedy"
                disableDefaultUI={false}
              >
                <MapAutoFit
                  points={focusPoints}
                  triggerKey={`${activeTrip.id}-${selectedDay}-${mapLayer}`}
                />

                {showDay && <DayRoute path={dayPath} />}

                {showDay && mappedDayItems.map((item, idx) => (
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
                ))}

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
                        {selectedPin.type === 'itinerary' ? (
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
            </APIProvider>
          </div>
        ) : (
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
        )}
      </div>

      {/* POI Explorer List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink-900">
            <Sparkles className="h-4 w-4 text-amber-500" />
            {activeTrip.destination || activeTrip.name} 推薦景點池（{filteredPois.length}）
          </h2>
          <MapAppToggle className="shrink-0" />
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
                  <a
                    href={resolveFriendlyPlaceUrl(
                      poi.google_maps_url,
                      poi.name,
                      poi.lat,
                      poi.lng,
                      poi.city_or_area
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-ink-200 p-2 text-ink-500 hover:bg-ink-50"
                    aria-label="在 Google Maps 查看"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
