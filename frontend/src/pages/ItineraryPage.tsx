import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Globe2,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Navigation,
  Plus,
  Route,
  SkipForward,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { ItineraryModal } from '../components/ItineraryModal';
import { PhotoLightboxModal } from '../components/PhotoLightboxModal';
import type {
  AccommodationItem,
  DrivePhoto,
  ItineraryItem,
  ItineraryStatus,
  TripItem,
} from '../types/travel';
import { getPhotoDisplayUrl } from '../utils/photoUrl';
import {
  buildGoogleMapsDirectionsUrl,
  resolveFriendlyPlaceUrl,
  resolveReadablePlaceName,
} from '../utils/geo';
import {
  buildReorderChanges,
  findTimeConflicts,
  sortDayItems,
} from '../utils/itineraryOrder';
import {
  convertLocalSlotToTaiwan,
  DESTINATION_TIMEZONES,
  formatLiveDualClock,
  getOffsetSummary,
  getTimeZoneOption,
} from '../utils/timezone';
import { buildDateByDay, buildDayList } from '../utils/tripDays';

interface ItineraryPageProps {
  activeTrip: TripItem;
  items: ItineraryItem[];
  accommodations: AccommodationItem[];
  dayPhotos: DrivePhoto[];
  loadingPhotos: boolean;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onChangeTripTimeZone: (tzId: string) => void;
  onOpenPhotoUpload: (itineraryId?: string) => void;
  onDeletePhoto: (photo: DrivePhoto) => Promise<void>;
  onCreate: (item: Omit<ItineraryItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdate: (item: ItineraryItem) => Promise<void>;
  onReorder: (changed: ItineraryItem[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

type DragHandleProps = Pick<
  ReturnType<typeof useSortable>,
  'attributes' | 'listeners' | 'setActivatorNodeRef'
>;

/** 可拖曳的一列；只有把手（handle）能拖，卡片其他地方照常捲動與點擊 */
function SortableRow({
  id,
  children,
}: {
  id: string;
  children: (handle: DragHandleProps) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: 'relative',
        zIndex: isDragging ? 20 : undefined,
        opacity: isDragging ? 0.85 : undefined,
      }}
    >
      {children({ attributes, listeners, setActivatorNodeRef })}
    </div>
  );
}

/** 兩站之間的移動時間：使用者自己填，點一下就能改，清空代表未填 */
function TravelTimeLeg({
  minutes,
  onSave,
}: {
  minutes: number | null;
  onSave: (value: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    const parsed = trimmed === '' ? null : Math.round(Number(trimmed));
    const next = parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    if (trimmed !== '' && next === null) return; // 打錯字就當沒改
    if (next !== minutes) onSave(next);
  };

  return (
    <div className="flex items-center gap-2 pl-5 text-[11px] font-medium text-ink-500">
      <span className="h-5 w-0.5 bg-ink-200" />
      {editing ? (
        <span className="inline-flex items-center gap-1">
          移動
          <input
            type="number"
            inputMode="numeric"
            min={0}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') setEditing(false);
            }}
            aria-label="移動時間（分鐘）"
            className="w-16 rounded-md border border-ink-300 bg-white px-1.5 py-0.5 text-[16px] sm:text-xs"
          />
          分
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(minutes === null ? '' : String(minutes));
            setEditing(true);
          }}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-ink-100 hover:text-ink-800"
        >
          <TrainFront className="h-3.5 w-3.5" />
          {minutes === null ? '＋ 填移動時間' : `移動 ${minutes} 分`}
          {minutes !== null && <Edit3 className="h-3 w-3 text-ink-400" />}
        </button>
      )}
    </div>
  );
}

// 郵戳標籤的墨水色（復古配色，只用文字色，框線跟著文字色）
const CATEGORY_COLORS: Record<string, string> = {
  景點: 'text-brand-700',
  餐廳: 'text-retro-red',
  飲料: 'text-retro-tomato',
  購物: 'text-amber-700',
  交通: 'text-brand-500',
  飯店: 'text-ink-700',
  其他: 'text-ink-500',
};

const NEXT_STATUS: Record<ItineraryStatus, ItineraryStatus> = {
  planned: 'done',
  done: 'skipped',
  skipped: 'planned',
};

const MAX_STRIP_PHOTOS = 6;
const MAX_CARD_PHOTOS = 3;

export function ItineraryPage({
  activeTrip,
  items,
  accommodations,
  dayPhotos,
  loadingPhotos,
  selectedDay,
  onSelectDay,
  onChangeTripTimeZone,
  onOpenPhotoUpload,
  onDeletePhoto,
  onCreate,
  onUpdate,
  onReorder,
  onDelete,
}: ItineraryPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItineraryItem | null>(null);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [lightboxState, setLightboxState] = useState<{
    photos: DrivePhoto[];
    index: number;
  } | null>(null);
  const [stripCollapsed, setStripCollapsed] = useState(false);
  const [stripExpandedAll, setStripExpandedAll] = useState(false);

  const destTimeZone = activeTrip.timezone || 'Asia/Seoul';
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    setStripExpandedAll(false);
  }, [activeTrip.id, selectedDay]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const destTzOption = getTimeZoneOption(destTimeZone);
  const offsetSummary = useMemo(
    () => getOffsetSummary(destTimeZone, nowTick),
    [destTimeZone, nowTick]
  );
  const liveClock = useMemo(
    () => formatLiveDualClock(destTimeZone, nowTick),
    [destTimeZone, nowTick]
  );

  const handleTimeZoneChange = (tzId: string) => {
    onChangeTripTimeZone(tzId);
  };

  const dayList = useMemo(
    () => buildDayList(activeTrip, items, selectedDay),
    [activeTrip, items, selectedDay]
  );

  const dateByDay = useMemo(
    () => buildDateByDay(activeTrip, items, dayList),
    [activeTrip, items, dayList]
  );

  const dayItems = useMemo(
    () => sortDayItems(items.filter((it) => it.day_num === selectedDay)),
    [items, selectedDay]
  );

  const timeConflicts = useMemo(() => findTimeConflicts(dayItems), [dayItems]);

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = dayItems.findIndex((it) => it.id === active.id);
    const to = dayItems.findIndex((it) => it.id === over.id);
    if (from === -1 || to === -1) return;
    const reordered = arrayMove(dayItems, from, to);
    void onReorder(buildReorderChanges(dayItems, reordered));
  };

  const completedCount = dayItems.filter((it) => it.status === 'done').length;

  const titleByItineraryId = useMemo(() => {
    const map = new Map<string, string>();
    dayItems.forEach((it) => map.set(it.id, it.title));
    return map;
  }, [dayItems]);

  const selectedDayDate = dateByDay.get(selectedDay) ?? '';
  const dayHotel = useMemo(() => {
    if (!selectedDayDate) return accommodations[0] ?? null;
    return (
      accommodations.find(
        (acc) =>
          selectedDayDate >= acc.check_in_date &&
          selectedDayDate <= acc.check_out_date
      ) ??
      accommodations[0] ??
      null
    );
  }, [accommodations, selectedDayDate]);

  const handleSave = async (
    payload: Omit<ItineraryItem, 'id' | 'trip_id'> | ItineraryItem
  ) => {
    if ('id' in payload) {
      await onUpdate(payload);
    } else {
      await onCreate(payload);
    }
    // 選了別天的日期，存好就直接跳到那一天
    if (payload.day_num !== selectedDay) {
      onSelectDay(payload.day_num);
    }
  };

  const handleCycleStatus = async (item: ItineraryItem) => {
    await onUpdate({ ...item, status: NEXT_STATUS[item.status] });
  };

  return (
    <div className="space-y-4">
      {/* Top mode switcher & Add button */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-ink-200/70 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('day')}
            className={`rounded-lg px-3 py-1.5 transition ${
              viewMode === 'day'
                ? 'bg-white text-brand-800 shadow-xs'
                : 'text-ink-600 hover:text-ink-900'
            }`}
          >
            單日時間軸
          </button>
          <button
            type="button"
            onClick={() => setViewMode('week')}
            className={`rounded-lg px-3 py-1.5 transition ${
              viewMode === 'week'
                ? 'bg-white text-brand-800 shadow-xs'
                : 'text-ink-600 hover:text-ink-900'
            }`}
          >
            每週總覽
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" />
          新增行程
        </button>
      </div>

      {/* Dual Timezone Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-200 bg-white px-3.5 py-2.5 text-xs shadow-xs">
        <div className="flex items-center gap-1.5">
          <Globe2 className="h-4 w-4 shrink-0 text-brand-700" />
          <select
            aria-label="選擇目的地時區"
            value={destTimeZone}
            onChange={(e) => handleTimeZoneChange(e.target.value)}
            className="rounded-lg bg-ink-100 px-2 py-1 text-xs font-bold text-ink-800 focus:outline-none"
          >
            {DESTINATION_TIMEZONES.map((tz) => (
              <option key={tz.id} value={tz.id}>
                {tz.label}
              </option>
            ))}
          </select>
          <span className="hidden text-[11px] text-ink-500 sm:inline">
            （{offsetSummary}）
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-800">
            {destTzOption.shortName} {liveClock.localNow}
          </span>
          <span className="rounded-md bg-sky-50 px-2 py-0.5 font-bold text-sky-800">
            台灣 {liveClock.taiwanNow}
          </span>
        </div>
      </div>

      {/* Week overview mode */}
      {viewMode === 'week' ? (
        <div className="space-y-3">
          {dayList.map((day) => {
            const list = sortDayItems(items.filter((it) => it.day_num === day));
            const dateStr = dateByDay.get(day);
            return (
              <div
                key={day}
                onClick={() => {
                  onSelectDay(day);
                  setViewMode('day');
                }}
                className="cursor-pointer rounded-2xl border border-ink-200 bg-white p-4 shadow-xs transition hover:border-brand-300"
              >
                <div className="mb-2">
                  <h3 className="text-base font-bold text-ink-900">
                    Day {day}
                    {dateStr && (
                      <span className="ml-2 text-xs font-medium text-ink-500">
                        {dateStr}
                      </span>
                    )}
                  </h3>
                </div>
                {list.length === 0 ? (
                  <p className="text-xs text-ink-400">尚未安排行程，點擊進入規劃</p>
                ) : (
                  <ul className="space-y-1.5">
                    {list.map((it) => {
                      const dual = convertLocalSlotToTaiwan(
                        it.date || dateStr || '',
                        it.time_slot,
                        destTimeZone
                      );
                      return (
                        <li
                          key={it.id}
                          className="flex items-center gap-2 text-xs text-ink-700"
                        >
                          <span className="shrink-0 font-mono font-bold text-brand-700">
                            {it.time_slot}
                          </span>
                          {dual && (
                            <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
                              台 {dual.taiwanDisplay}
                            </span>
                          )}
                          <span
                            className={`truncate ${
                              it.status === 'done'
                                ? 'text-ink-400 line-through'
                                : it.status === 'skipped'
                                  ? 'text-ink-400 italic'
                                  : 'font-medium'
                            }`}
                          >
                            {it.title}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {/* Day selector pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {dayList.map((day) => {
              const isSelected = day === selectedDay;
              const dateLabel = dateByDay.get(day)?.slice(5);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onSelectDay(day)}
                  className={`shrink-0 rounded-md border-2 border-ink-900 px-3 py-1.5 text-center transition ${
                    isSelected
                      ? 'bg-retro-latte text-ink-950 shadow-sm'
                      : 'bg-white text-ink-800 hover:bg-ink-100'
                  }`}
                >
                  <div className="text-[10px] font-semibold tracking-[0.2em]">DAY</div>
                  <div className="text-lg font-black leading-none">
                    {String(day).padStart(2, '0')}
                  </div>
                  <div
                    className={`mt-1 border-t-2 border-dashed pt-0.5 text-[10px] ${
                      isSelected ? 'border-ink-950/50 text-ink-950' : 'border-ink-300 text-ink-500'
                    }`}
                  >
                    {dateLabel || '未定日期'}
                  </div>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onSelectDay(dayList.length + 1)}
              className="shrink-0 self-stretch rounded-md border-2 border-dashed border-ink-400 px-3 text-xs font-semibold text-ink-600 hover:border-brand-600 hover:text-brand-700"
            >
              ＋ Day {dayList.length + 1}
            </button>
          </div>

          {/* Day summary bar */}
          <div className="flex items-center justify-between rounded-2xl border border-ink-900 bg-brand-900 px-4 py-3 text-white shadow-sm">
            <div>
              <p className="text-xs text-brand-200">
                Day {selectedDay} · {dateByDay.get(selectedDay) || '待排定日期'}
              </p>
              <p className="text-sm font-bold">
                共 {dayItems.length} 個行程，已完成 {completedCount} 個
              </p>
            </div>
            <div className="text-right text-xs text-brand-100">
              點擊圓圈切換狀態
            </div>
          </div>

          {/* Embedded Day Photos Strip (collapsible, max 6 mini thumbs by default, zero skeleton flash) */}
          <section className="rounded-2xl border border-ink-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStripCollapsed((prev) => !prev)}
                className="flex items-center gap-1.5 text-xs font-bold text-ink-800 hover:text-brand-700"
              >
                <ImageIcon className="h-4 w-4 text-brand-700" />
                <span>Day {selectedDay} 精選照片（{dayPhotos.length}）</span>
                {loadingPhotos && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
                )}
                {stripCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-ink-400" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenPhotoUpload()}
                className="inline-flex items-center gap-1 rounded-xl bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-800 hover:bg-brand-100"
              >
                <Camera className="h-3.5 w-3.5" />
                上傳照片
              </button>
            </div>

            {!stripCollapsed && (
              <div className="mt-2.5">
                {dayPhotos.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onOpenPhotoUpload()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-300 bg-ink-50 py-3 text-xs font-medium text-ink-500 hover:border-brand-400 hover:text-brand-700"
                  >
                    <Camera className="h-4 w-4" />
                    {loadingPhotos
                      ? `正在同步 Day ${selectedDay} 相簿...`
                      : `尚無 Day ${selectedDay} 照片，點此直接拍照或選圖上傳`}
                  </button>
                ) : (
                  <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                    {(stripExpandedAll
                      ? dayPhotos
                      : dayPhotos.slice(0, MAX_STRIP_PHOTOS)
                    ).map((photo, photoIdx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() =>
                          setLightboxState({ photos: dayPhotos, index: photoIdx })
                        }
                        className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-ink-200 bg-ink-100"
                      >
                        <img
                          src={getPhotoDisplayUrl(photo, 'mini')}
                          alt={photo.caption || photo.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        {(photo.caption || photo.itineraryId) && (
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1">
                            <p className="truncate text-[10px] font-medium text-white">
                              {photo.caption ||
                                titleByItineraryId.get(photo.itineraryId || '') ||
                                photo.name}
                            </p>
                          </div>
                        )}
                      </button>
                    ))}

                    {!stripExpandedAll && dayPhotos.length > MAX_STRIP_PHOTOS && (
                      <button
                        type="button"
                        onClick={() => setStripExpandedAll(true)}
                        className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-brand-300 bg-brand-50/70 text-brand-800 hover:bg-brand-100"
                      >
                        <span className="text-sm font-black">
                          +{dayPhotos.length - MAX_STRIP_PHOTOS}
                        </span>
                        <span className="text-[10px] font-semibold">展開全部</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Timeline list */}
          {dayItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-8 text-center">
              <p className="mb-1 text-sm font-semibold text-ink-700">
                Day {selectedDay} 還沒有排定行程
              </p>
              <p className="mb-4 text-xs text-ink-500">
                點擊右上角「新增行程」，或到「地圖」分頁從推薦景點池一鍵加入。
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                排入第一個行程
              </button>
            </div>
          ) : (
            <DndContext
              sensors={dragSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
            <SortableContext
              items={dayItems.map((it) => it.id)}
              strategy={verticalListSortingStrategy}
            >
            <div className="space-y-3">
              {dayItems.map((item, idx) => {
                const prev = idx > 0 ? dayItems[idx - 1] : null;
                const needsTimeFix = timeConflicts.has(item.id);

                const catClass =
                  CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS['其他'];

                const currentPlaceName = resolveReadablePlaceName(
                  item.title,
                  item.maps_url
                );

                // 若有上一站（或當日飯店），自動帶入起點讓 Google Maps 直接畫出完整路線
                const autoOriginName = prev
                  ? resolveReadablePlaceName(prev.title, prev.maps_url)
                  : dayHotel
                    ? dayHotel.local_address || dayHotel.hotel_name
                    : undefined;
                const autoOriginLabel = prev ? '從上一站導航' : '從飯店出發';

                const routeFromPrevUrl = autoOriginName
                  ? buildGoogleMapsDirectionsUrl({
                      originName: autoOriginName,
                      destinationName: currentPlaceName,
                      destinationLat: item.lat,
                      destinationLng: item.lng,
                      travelMode: 'transit',
                    })
                  : null;

                const currentLocationNavUrl = buildGoogleMapsDirectionsUrl({
                  destinationName: currentPlaceName,
                  destinationLat: item.lat,
                  destinationLng: item.lng,
                  travelMode: 'transit',
                  launchNavigation: true,
                });

                const placeInfoUrl = resolveFriendlyPlaceUrl(
                  item.maps_url,
                  item.title,
                  item.lat,
                  item.lng
                );

                const dualTime = convertLocalSlotToTaiwan(
                  item.date || selectedDayDate,
                  item.time_slot,
                  destTimeZone
                );

                const linkedPhotos = dayPhotos.filter(
                  (p) => p.itineraryId && p.itineraryId === item.id
                );

                return (
                  <SortableRow key={item.id} id={item.id}>
                  {(handle) => (
                  <div className="space-y-2">
                    {prev && (
                      <TravelTimeLeg
                        minutes={item.travel_min ?? null}
                        onSave={(value) => void onUpdate({ ...item, travel_min: value })}
                      />
                    )}

                    <article
                      className={`rounded-2xl border p-4 shadow-xs transition ${
                        item.status === 'done'
                          ? 'bg-ink-100'
                          : item.status === 'skipped'
                            ? 'bg-white opacity-65'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex shrink-0 flex-col items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCycleStatus(item)}
                            title="切換狀態（待前往 → 已完成 → 已略過）"
                            className="mt-0.5 text-ink-400 hover:text-brand-700"
                          >
                            {item.status === 'done' ? (
                              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                            ) : item.status === 'skipped' ? (
                              <SkipForward className="h-6 w-6 text-ink-400" />
                            ) : (
                              <Circle className="h-6 w-6 text-brand-600" />
                            )}
                          </button>
                          {dayItems.length > 1 && (
                            <button
                              type="button"
                              ref={handle.setActivatorNodeRef}
                              {...handle.attributes}
                              {...handle.listeners}
                              title="按住拖曳調整順序"
                              aria-label={`拖曳調整「${item.title}」的順序`}
                              className="cursor-grab touch-none rounded-md p-0.5 text-ink-300 hover:bg-ink-100 hover:text-ink-600 active:cursor-grabbing"
                            >
                              <GripVertical className="h-5 w-5" />
                            </button>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded bg-brand-700 px-2 py-0.5 font-mono text-xs font-black tracking-wider text-white">
                              <Clock className="h-3 w-3" />
                              {destTzOption.shortName} {item.time_slot}
                            </span>
                            {needsTimeFix && (
                              <span
                                title={`這站排在 ${prev?.time_slot ?? ''} 之後，時間卻比較早`}
                                className="inline-flex items-center gap-0.5 rounded-md border border-retro-red/40 bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-retro-red"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                時間需調整
                              </span>
                            )}
                            {dualTime && (
                              <span className="inline-flex items-center rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-800">
                                台灣 {dualTime.taiwanDisplay}
                              </span>
                            )}
                            <span
                              className={`retro-stamp text-[11px] ${catClass}`}
                            >
                              {item.category}
                            </span>
                            <span className="text-[11px] text-ink-500">
                              停留 {item.duration_min} 分
                            </span>
                          </div>

                          <h3
                            className={`text-base font-bold leading-snug ${
                              item.status === 'done'
                                ? 'text-ink-500 line-through decoration-retro-red decoration-2'
                                : 'text-ink-900'
                            }`}
                          >
                            {item.title}
                          </h3>

                          {item.transit_note && (
                            <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                              <TrainFront className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                              <span className="leading-relaxed">
                                <strong className="font-semibold">交通：</strong>
                                {item.transit_note}
                              </span>
                            </div>
                          )}

                          {item.note && (
                            <p className="text-xs leading-relaxed text-ink-600">
                              📝 {item.note}
                            </p>
                          )}

                          {linkedPhotos.length > 0 && (
                            <div className="flex items-center gap-1.5 pt-0.5">
                              {linkedPhotos
                                .slice(0, MAX_CARD_PHOTOS)
                                .map((photo, pIdx) => (
                                  <button
                                    key={photo.id}
                                    type="button"
                                    onClick={() =>
                                      setLightboxState({
                                        photos: linkedPhotos,
                                        index: pIdx,
                                      })
                                    }
                                    className="relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-ink-200 bg-ink-100"
                                  >
                                    <img
                                      src={getPhotoDisplayUrl(photo, 'mini')}
                                      alt={photo.caption || photo.name}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                ))}
                              {linkedPhotos.length > MAX_CARD_PHOTOS && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxState({
                                      photos: linkedPhotos,
                                      index: MAX_CARD_PHOTOS,
                                    })
                                  }
                                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-xs font-black text-brand-800 hover:bg-brand-100"
                                >
                                  +{linkedPhotos.length - MAX_CARD_PHOTOS}
                                </button>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {routeFromPrevUrl && (
                              <a
                                href={routeFromPrevUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"
                              >
                                <Route className="h-3.5 w-3.5" />
                                {autoOriginLabel}
                              </a>
                            )}
                            <a
                              href={currentLocationNavUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="使用手機目前 GPS 位置直接開始導航"
                              className="inline-flex items-center gap-1 rounded-xl bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              目前位置導航
                            </a>
                            <a
                              href={placeInfoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-xl border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:bg-ink-50"
                            >
                              <Compass className="h-3.5 w-3.5 text-ink-400" />
                              地標資訊
                              <ExternalLink className="h-3 w-3 text-ink-400" />
                            </a>
                            <div className="ml-auto flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenPhotoUpload(item.id)}
                                title="為這個行程上傳照片"
                                className="rounded-lg p-1.5 text-ink-400 hover:bg-brand-50 hover:text-brand-700"
                                aria-label="為此行程上傳照片"
                              >
                                <Camera className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setModalOpen(true);
                                }}
                                className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                                aria-label="編輯行程"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`確定刪除「${item.title}」？`)) {
                                    void onDelete(item.id);
                                  }
                                }}
                                className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                                aria-label="刪除行程"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  </div>
                  )}
                  </SortableRow>
                );
              })}
            </div>
            </SortableContext>
            </DndContext>
          )}
        </>
      )}

      {modalOpen && (
        <ItineraryModal
          initialItem={editingItem}
          defaultDay={selectedDay}
          defaultDate={dateByDay.get(selectedDay) ?? ''}
          tripStartDate={activeTrip.start_date}
          destTimeZone={destTimeZone}
          onClose={() => setModalOpen(false)}
          onSave={handleSave}
        />
      )}

      {lightboxState && (
        <PhotoLightboxModal
          photos={lightboxState.photos}
          initialIndex={lightboxState.index}
          getLinkedTitle={(id) => (id ? titleByItineraryId.get(id) : undefined)}
          onClose={() => setLightboxState(null)}
          onDelete={async (photo) => {
            await onDeletePhoto(photo);
            setLightboxState((prev) => {
              if (!prev) return null;
              const nextPhotos = prev.photos.filter((p) => p.id !== photo.id);
              if (nextPhotos.length === 0) return null;
              return {
                photos: nextPhotos,
                index: Math.min(prev.index, nextPhotos.length - 1),
              };
            });
          }}
        />
      )}
    </div>
  );
}
