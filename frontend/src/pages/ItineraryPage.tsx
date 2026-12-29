import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
  ArrowUp,
  BedDouble,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Globe2,
  GripVertical,
  Link2,
  MapPin,
  Navigation,
  Plus,
  Route,
  SkipForward,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { PlaceLink } from '../components/PlaceLink';
import { CollapsibleFab } from '../components/CollapsibleFab';
import { MapAppToggle } from '../components/MapAppToggle';
import { useNaverAvailable } from '../utils/mapApp';
import { NavLink } from '../components/NavLink';
import { ImageThumbStrip } from '../components/ImageAttachments';
import { isStayItem, ItineraryModal } from '../components/ItineraryModal';
import type {
  AccommodationItem,
  ItineraryItem,
  ItineraryStatus,
  TripItem,
} from '../types/travel';
import { AccommodationsPage } from './AccommodationsPage';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { formatDuration } from '../utils/duration';
import { StickyDayBar } from '../components/StickyDayBar';
import {
  type DirectionsOptions,
  resolveReadablePlaceName,
} from '../utils/geo';
import { hostOf, splitLinks } from '../utils/links';
import {
  buildReorderChanges,
  findTimeConflicts,
  sortDayItems,
} from '../utils/itineraryOrder';
import {
  DESTINATION_TIMEZONES,
  formatLiveDualClock,
  getOffsetSummary,
  getItemTimeZone,
  getTimeZoneOption,
  getZoneShortName,
} from '../utils/timezone';
import { buildDateByDay, buildDayList } from '../utils/tripDays';

interface ItineraryPageProps {
  activeTrip: TripItem;
  items: ItineraryItem[];
  accommodations: AccommodationItem[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onChangeTripTimeZone: (tzId: string) => void;
  onCreate: (item: Omit<ItineraryItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdate: (item: ItineraryItem) => Promise<void>;
  onReorder: (changed: ItineraryItem[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** 行程參考圖：壓縮並上傳一張，回傳網址 */
  onUploadImage: (file: File) => Promise<string>;
  onCreateStay: (item: Omit<AccommodationItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdateStay: (item: AccommodationItem) => Promise<void>;
  onDeleteStay: (id: string) => Promise<void>;
  onUploadStayImage: (file: File) => Promise<string>;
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

/** 兩站之間的移動時間：使用者自己填（小時＋分鐘），點一下就能改，清空代表未填 */
function TravelTimeLeg({
  minutes,
  onSave,
}: {
  minutes: number | null;
  onSave: (value: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [hoursDraft, setHoursDraft] = useState('');
  const [minutesDraft, setMinutesDraft] = useState('');

  const parsePart = (text: string): number | null | undefined => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : undefined; // undefined = 打錯字
  };

  const commit = () => {
    setEditing(false);
    const h = parsePart(hoursDraft);
    const m = parsePart(minutesDraft);
    if (h === undefined || m === undefined) return; // 打錯字就當沒改
    // 兩格都空白＝清掉；分鐘超過 60 也照算（例如填 0 小時 90 分）
    const next = h === null && m === null ? null : Math.round((h ?? 0) * 60 + (m ?? 0));
    if (next !== minutes) onSave(next);
  };

  const inputClass =
    'w-12 rounded-md border border-ink-300 bg-white px-1.5 py-0.5 text-[16px] sm:text-xs';
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') setEditing(false);
  };

  return (
    <div className="flex items-center gap-2 pl-5 text-[11px] font-medium text-ink-500">
      <span className="h-5 w-0.5 bg-ink-200" />
      {editing ? (
        <span
          className="inline-flex items-center gap-1"
          // 在小時、分鐘兩格之間切換不算離開；點到外面才儲存
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit();
          }}
        >
          移動
          <input
            type="number"
            inputMode="numeric"
            min={0}
            autoFocus
            value={hoursDraft}
            onChange={(e) => setHoursDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="移動時間（小時）"
            className={inputClass}
          />
          小時
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={minutesDraft}
            onChange={(e) => setMinutesDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="移動時間（分鐘）"
            className={inputClass}
          />
          分
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (minutes === null) {
              setHoursDraft('');
              setMinutesDraft('');
            } else {
              const h = Math.floor(minutes / 60);
              setHoursDraft(h > 0 ? String(h) : '');
              setMinutesDraft(String(minutes % 60));
            }
            setEditing(true);
          }}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-ink-100 hover:text-ink-800"
        >
          <TrainFront className="h-3.5 w-3.5" />
          {minutes === null ? '＋ 填移動時間' : `移動 ${formatDuration(minutes)}`}
          {minutes !== null && <Edit3 className="h-3 w-3 text-ink-400" />}
        </button>
      )}
    </div>
  );
}

// 郵戳標籤的墨水色（復古配色，只用文字色，框線跟著文字色）
const CATEGORY_COLORS: Record<string, string> = {
  景點: 'text-brand-700',
  食物: 'text-retro-red',
  飲料: 'text-retro-tomato',
  購物: 'text-yellow-600',
  交通: 'text-brand-500',
  住宿: 'text-ink-700',
  其他: 'text-ink-500',
};

const NEXT_STATUS: Record<ItineraryStatus, ItineraryStatus> = {
  planned: 'done',
  done: 'skipped',
  skipped: 'planned',
};

const VIEW_MODES: { key: 'day' | 'week' | 'stays'; label: string }[] = [
  { key: 'day', label: '單日時間軸' },
  { key: 'week', label: '每週總覽' },
  { key: 'stays', label: '住宿' },
];

export function ItineraryPage({
  activeTrip,
  items,
  accommodations,
  selectedDay,
  onSelectDay,
  onChangeTripTimeZone,
  onCreate,
  onUpdate,
  onReorder,
  onDelete,
  onUploadImage,
  onCreateStay,
  onUpdateStay,
  onDeleteStay,
  onUploadStayImage,
}: ItineraryPageProps) {
  const naverAvailable = useNaverAvailable();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItineraryItem | null>(null);
  // 浮動 ＋ 先跳出選單：新增行程或新增住宿
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [stayMode, setStayMode] = useState(false);
  const openCreate = (asStay: boolean) => {
    setAddMenuOpen(false);
    setEditingItem(null);
    setStayMode(asStay);
    setModalOpen(true);
  };
  // 單日時間軸的 Day 票根列與摘要列：往下捲時用來決定何時顯示固定的 Day 列、換天後捲回哪裡
  const dayPillsRef = useRef<HTMLDivElement>(null);
  const daySummaryRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useRememberedTab<'day' | 'week' | 'stays'>(
    'itinerary_view',
    ['day', 'week', 'stays'],
    'day'
  );

  const destTimeZone = activeTrip.timezone || 'Asia/Seoul';
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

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
    () => sortDayItems(items.filter((it) => it.day_num === selectedDay), destTimeZone),
    [items, selectedDay, destTimeZone]
  );

  const timeConflicts = useMemo(
    () => findTimeConflicts(dayItems, destTimeZone),
    [dayItems, destTimeZone]
  );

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

  const selectedDayDate = dateByDay.get(selectedDay) ?? '';

  /** 住宿行程沒寫備註時，用住宿清單的飯店名稱（先比地址，再看日期） */
  const stayHotelName = (item: ItineraryItem): string => {
    if (!isStayItem(item)) return '';
    const address = item.address?.trim();
    const byAddress = address
      ? accommodations.find((a) => a.local_address.trim() === address)
      : undefined;
    const byDate = item.date
      ? accommodations.find(
          (a) => a.check_in_date && a.check_in_date <= item.date && (!a.check_out_date || item.date < a.check_out_date)
        )
      : undefined;
    return (byAddress ?? (address ? undefined : byDate))?.hotel_name ?? '';
  };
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
    // 底部留白，最後一張卡片的按鈕才不會被浮動的 ＋ 蓋住
    <div className={`space-y-4 ${viewMode !== 'stays' ? 'pb-16' : 'pb-12'}`}>
      {/* Top mode switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-ink-200/70 p-1 text-xs font-semibold">
          {VIEW_MODES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setViewMode(key)}
              aria-pressed={viewMode === key}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                viewMode === key
                  ? 'bg-white text-brand-800 shadow-xs'
                  : 'text-ink-600 hover:text-ink-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 浮動新增鈕：固定在畫面右下，捲到哪都按得到 */}
      {viewMode !== 'stays' && addMenuOpen && (
        // 點選單以外的地方就收起來
        <div className="fixed inset-0 z-20" aria-hidden onClick={() => setAddMenuOpen(false)} />
      )}
      {/* 右下角浮動區：地圖切換＋新增鈕，捲到哪都按得到 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-20 mx-auto flex max-w-xl flex-col items-end gap-2 px-4 safe-bottom">
          {viewMode !== 'stays' && addMenuOpen && (
            <div
              role="menu"
              aria-label="新增"
              className="pointer-events-auto overflow-hidden rounded-2xl border border-ink-200 bg-white text-sm font-bold text-ink-800 shadow-lg shadow-ink-950/20"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => openCreate(false)}
                className="flex w-full items-center gap-2.5 px-4 py-3 hover:bg-ink-50"
              >
                <CalendarPlus className="h-4 w-4 text-brand-700" />
                新增行程
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => openCreate(true)}
                className="flex w-full items-center gap-2.5 border-t border-ink-100 px-4 py-3 hover:bg-ink-50"
              >
                <BedDouble className="h-4 w-4 text-amber-700" />
                新增住宿
              </button>
            </div>
          )}
          {/* ＋ 在上、地圖切換（只有韓國旅程）在正下方；可以往下收起（和地圖、記帳頁一起） */}
          {(viewMode !== 'stays' || naverAvailable) && (
          <CollapsibleFab onCollapse={() => setAddMenuOpen(false)}>
          {viewMode !== 'stays' && (
          <button
            type="button"
            aria-label="新增"
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            title="新增行程或住宿"
            onClick={() => setAddMenuOpen((open) => !open)}
            className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg shadow-ink-950/25 transition hover:bg-brand-800 active:scale-95"
          >
            <Plus className={`h-7 w-7 transition-transform ${addMenuOpen ? 'rotate-45' : ''}`} />
          </button>
          )}
          {naverAvailable && <MapAppToggle floating className="pointer-events-auto" />}
          </CollapsibleFab>
          )}
      </div>

      {/* Dual Timezone Bar */}
      {viewMode !== 'stays' && (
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
      )}

      {viewMode === 'stays' ? (
        <AccommodationsPage
          accommodations={accommodations}
          onCreate={onCreateStay}
          onUpdate={onUpdateStay}
          onDelete={onDeleteStay}
          onUploadImage={onUploadStayImage}
          countryCode={activeTrip.country_code}
        />
      ) : viewMode === 'week' ? (
        <div className="space-y-3">
          {dayList.map((day) => {
            const list = sortDayItems(
              items.filter((it) => it.day_num === day),
              destTimeZone
            );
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
                      return (
                        <li
                          key={it.id}
                          className="flex items-center gap-2 text-xs text-ink-700"
                        >
                          <span className="shrink-0 font-mono font-bold text-brand-700">
                            {it.time_slot}
                          </span>
                          {getItemTimeZone(it, destTimeZone) !== destTimeZone && (
                            <span className="shrink-0 rounded bg-sky-50 px-1 text-[10px] font-bold text-sky-700">
                              {getZoneShortName(getItemTimeZone(it, destTimeZone))}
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
          {/* Day selector pills（往下捲時換成固定在頂端的精簡 Day 列） */}
          <StickyDayBar
            options={dayList.map((day) => ({ value: day, label: `Day ${day}` }))}
            selected={selectedDay}
            onSelect={onSelectDay}
            anchorRef={dayPillsRef}
            scrollTargetRef={daySummaryRef}
          />
          <div ref={dayPillsRef} className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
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
          </div>

          {/* Day summary bar */}
          <div ref={daySummaryRef} className="flex items-center justify-between rounded-2xl border border-ink-900 bg-brand-900 px-4 py-3 text-white shadow-sm">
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


          {/* Timeline list */}
          {dayItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-8 text-center">
              <p className="mb-1 text-sm font-semibold text-ink-700">
                Day {selectedDay} 還沒有排定行程
              </p>
              <p className="mb-4 text-xs text-ink-500">
                點擊右下角的 ＋，或到「地圖」分頁從推薦景點池一鍵加入。
              </p>
              <button
                type="button"
                onClick={() => openCreate(false)}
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
                const itemTz = getItemTimeZone(item, destTimeZone);

                const catClass =
                  CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS['其他'];

                // 住宿行程的標題只是「住宿」，有地址就用地址找地點
                const currentPlaceName = item.address
                  ? item.address
                  : resolveReadablePlaceName(item.title, item.maps_url);

                // 若有上一站（或當日飯店），自動帶入起點讓 Google Maps 直接畫出完整路線
                const autoOriginName = prev
                  ? prev.address || resolveReadablePlaceName(prev.title, prev.maps_url)
                  : dayHotel
                    ? dayHotel.local_address || dayHotel.hotel_name
                    : undefined;
                const autoOriginLabel = prev ? '從上一站導航' : '從飯店出發';

                const autoOrigin = prev ?? dayHotel;
                // 起點和這一站是同一個地方（例如住宿行程本身就是當晚飯店）就不顯示路線
                const routeFromPrev: DirectionsOptions | null =
                  autoOriginName && autoOriginName !== currentPlaceName
                  ? {
                      originName: autoOriginName,
                      originLat: autoOrigin?.lat,
                      originLng: autoOrigin?.lng,
                      destinationName: currentPlaceName,
                      destinationLat: item.lat,
                      destinationLng: item.lng,
                      travelMode: 'transit',
                    }
                  : null;

                const currentLocationNav: DirectionsOptions = {
                  destinationName: currentPlaceName,
                  destinationLat: item.lat,
                  destinationLng: item.lng,
                  travelMode: 'transit',
                  launchNavigation: true,
                };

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
                      className={`relative rounded-2xl border p-4 shadow-xs transition ${
                        item.status === 'done'
                          ? 'bg-ink-100'
                          : item.status === 'skipped'
                            ? 'bg-white opacity-65'
                            : 'bg-white'
                      }`}
                    >
                      {/* 分類郵戳固定在卡片右上角 */}
                      <span
                        className={`retro-stamp absolute right-3 top-3 text-[11px] ${catClass}`}
                      >
                        {item.category}
                      </span>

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
                          <div className="flex flex-wrap items-center gap-1.5 pr-14">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-black tracking-wider text-white ${
                                needsTimeFix
                                  ? 'bg-retro-red'
                                  : itemTz !== destTimeZone
                                    ? 'bg-sky-700'
                                    : 'bg-brand-700'
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {getZoneShortName(itemTz)} {item.time_slot}
                            </span>
                            {needsTimeFix && (
                              <span
                                title={`這站排在 ${prev?.time_slot ?? ''} 之後，時間卻比較早`}
                                className="inline-flex items-center gap-0.5 text-[11px] font-bold text-retro-red"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                時間需調整
                              </span>
                            )}
                            <span className="text-[11px] text-ink-500">
                              停留 {formatDuration(item.duration_min)}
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

                          {item.address && (
                            <p className="flex items-start gap-1.5 text-xs font-semibold text-ink-700">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                              <span className="leading-relaxed">{item.address}</span>
                            </p>
                          )}

                          {item.transit_note && (
                            <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                              <TrainFront className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                              <span className="leading-relaxed">
                                <strong className="font-semibold">交通：</strong>
                                {item.transit_note}
                              </span>
                            </div>
                          )}

                          {(item.note || stayHotelName(item)) && (
                            <p className="text-xs leading-relaxed text-ink-600">
                              📝 {item.note || stayHotelName(item)}
                            </p>
                          )}

                          {splitLinks(item.links).length > 0 && (
                            <ul className="flex flex-wrap gap-1.5">
                              {splitLinks(item.links).map((url) => (
                                <li key={url} className="min-w-0 max-w-full">
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={url}
                                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                                  >
                                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{hostOf(url)}</span>
                                  </a>
                                </li>
                              ))}
                            </ul>
                          )}

                          <ImageThumbStrip
                            images={item.images ?? []}
                            label={`「${item.title}」`}
                          />


                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {routeFromPrev && (
                              <NavLink
                                options={routeFromPrev}
                                className="inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"
                              >
                                <Route className="h-3.5 w-3.5" />
                                {autoOriginLabel}
                              </NavLink>
                            )}
                            <NavLink
                              options={currentLocationNav}
                              title="使用手機目前 GPS 位置直接開始導航"
                              className="inline-flex items-center gap-1 rounded-xl bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              目前位置導航
                            </NavLink>
                            <PlaceLink
                              place={{
                                name: item.address || item.title,
                                lat: item.lat,
                                lng: item.lng,
                                mapsUrl: item.maps_url,
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:bg-ink-50"
                            >
                              <Compass className="h-3.5 w-3.5 text-ink-400" />
                              地標資訊
                              <ExternalLink className="h-3 w-3 text-ink-400" />
                            </PlaceLink>
                            <div className="ml-auto flex items-center gap-1">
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

      {/* 滑到最底下時，一鍵回到最上面（天數、檢視切換都在上面） */}
      <div className="flex justify-center pt-2">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white/70 px-4 py-2 text-xs font-bold text-ink-600 shadow-xs hover:bg-white hover:text-ink-900"
        >
          <ArrowUp className="h-3.5 w-3.5" />
          拉到最上面
        </button>
      </div>

      {modalOpen && (
        <ItineraryModal
          initialItem={editingItem}
          stayMode={stayMode}
          defaultDay={selectedDay}
          defaultDate={dateByDay.get(selectedDay) ?? ''}
          tripStartDate={activeTrip.start_date}
          accommodations={accommodations}
          onUploadImage={onUploadImage}
          destTimeZone={destTimeZone}
          onClose={() => setModalOpen(false)}
          onSave={handleSave}
        />
      )}

    </div>
  );
}
