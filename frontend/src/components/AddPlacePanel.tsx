import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, MapPin, X } from 'lucide-react';
import type { ItineraryItem, TripItem } from '../types/travel';
import { ITINERARY_CATEGORIES } from '../utils/categories';
import { calculateDistanceKm, formatDistance } from '../utils/geo';
import { planInsert } from '../utils/itineraryOrder';
import type { FoundPlace } from '../utils/placeSearch';

interface AddPlacePanelProps {
  place: FoundPlace;
  trip: TripItem;
  dayList: number[];
  dateByDay: Map<number, string>;
  /** 天數由地圖頁控制，換天時地圖跟著顯示那天的路線 */
  day: number;
  onDayChange: (day: number) => void;
  /** 當天行程（已排好順序） */
  ordered: ItineraryItem[];
  /** 插入位置由地圖頁控制，地圖才能預覽插進去後的路線 */
  position: number;
  onPositionChange: (position: number) => void;
  onSave: (item: Omit<ItineraryItem, 'id' | 'trip_id'>, changed: ItineraryItem[]) => Promise<void>;
  onClose: () => void;
}

function toMinutes(slot: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(slot);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function toSlot(minutes: number): string {
  const clamped = Math.min(23 * 60 + 45, Math.max(0, minutes));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

/** 預設時間：接在上一站結束後（取到 15 分）；放最前面就在下一站前一小時；當天沒行程就 10:00 */
function suggestTime(ordered: ItineraryItem[], position: number): string {
  const prev = ordered[position - 1];
  const next = ordered[position];
  const prevStart = prev ? toMinutes(prev.time_slot) : null;
  if (prev && prevStart !== null) {
    const end = prevStart + (prev.duration_min || 60);
    return toSlot(Math.ceil(end / 15) * 15);
  }
  const nextStart = next ? toMinutes(next.time_slot) : null;
  if (nextStart !== null) return toSlot(nextStart - 60);
  return '10:00';
}

function distanceBetween(
  a: { lat: number | null; lng: number | null } | undefined,
  b: { lat: number | null; lng: number | null }
): string | null {
  if (!a || a.lat === null || a.lng === null || b.lat === null || b.lng === null) return null;
  return formatDistance(calculateDistanceKm(a.lat, a.lng, b.lat, b.lng));
}

/**
 * 搜尋到的地點加入行程：放在地圖下方，選哪一天、插在哪兩個行程中間、幾點。
 * 每個位置標出和前後站的直線距離，地圖同時預覽插進去後的路線。
 */
export function AddPlacePanel({
  place,
  trip,
  dayList,
  dateByDay,
  day,
  onDayChange,
  ordered,
  position,
  onPositionChange,
  onSave,
  onClose,
}: AddPlacePanelProps) {
  const timeZone = trip.timezone || 'Asia/Seoul';
  const [title, setTitle] = useState(place.name);
  const [category, setCategory] = useState('景點');
  const [durationMin, setDurationMin] = useState('60');
  const [submitting, setSubmitting] = useState(false);
  const [timeSlot, setTimeSlot] = useState(() => suggestTime(ordered, position));
  // 使用者自己改過時間，換天數或位置時就不再自動帶
  const [timeTouched, setTimeTouched] = useState(false);

  // 換天數或位置時重新帶建議時間
  const suggested = useMemo(() => suggestTime(ordered, position), [ordered, position]);
  useEffect(() => {
    if (!timeTouched) setTimeSlot(suggested);
  }, [suggested, timeTouched]);

  const draft: Omit<ItineraryItem, 'id' | 'trip_id'> = {
    day_num: day,
    date: dateByDay.get(day) ?? '',
    time_slot: timeSlot || '10:00',
    duration_min: Number(durationMin) || 60,
    title: title.trim() || place.name,
    category,
    transit_note: '',
    note: '',
    lat: place.lat,
    lng: place.lng,
    maps_url: place.mapsUrl,
    status: 'planned',
    address: place.address,
  };
  const plan = planInsert(ordered, draft, position, timeZone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSave(plan.item, plan.changed);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const slotButton = (index: number) => {
    const active = index === position;
    const fromPrev = distanceBetween(ordered[index - 1], place);
    const toNext = distanceBetween(ordered[index], place);
    return (
      <button
        key={`slot-${index}`}
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => onPositionChange(index)}
        className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
          active
            ? 'border-green-600 bg-green-50 font-bold text-green-800'
            : 'border-dashed border-ink-300 text-ink-400 hover:border-green-500 hover:text-green-700'
        }`}
      >
        <MapPin className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {active ? `${timeSlot} ${draft.title}` : '放這裡'}
        </span>
        {(fromPrev || toNext) && (
          <span className={`shrink-0 text-[11px] font-normal ${active ? 'text-green-700' : 'text-ink-400'}`}>
            {fromPrev && `↑ ${fromPrev}`}
            {fromPrev && toNext && ' · '}
            {toNext && `↓ ${toNext}`}
          </span>
        )}
      </button>
    );
  };

  return (
    <section className="rounded-2xl border-2 border-green-600/40 bg-white p-4 shadow-xs">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink-900">加入行程</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-600"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block font-medium text-ink-700">名稱</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
            />
            {place.address && <p className="mt-1 text-[11px] text-ink-500">{place.address}</p>}
          </div>

          <div>
            <span className="mb-1 block font-medium text-ink-700">哪一天</span>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {dayList.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDayChange(d)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    d === day ? 'bg-brand-700 text-white' : 'border border-ink-200 bg-white text-ink-600'
                  }`}
                >
                  Day {d}
                  {dateByDay.get(d) ? (
                    <span className="ml-1 font-normal opacity-80">{dateByDay.get(d)?.slice(5)}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1 block font-medium text-ink-700">
              放在哪裡
              <span className="ml-1.5 text-[11px] font-normal text-ink-500">
                ↑ 離上一站 · ↓ 離下一站（直線距離），地圖上綠色是新地點
              </span>
            </span>
            <div role="radiogroup" aria-label="插入位置" className="space-y-1">
              {slotButton(0)}
              {ordered.map((it, i) => (
                <div key={it.id} className="space-y-1">
                  <div className="flex items-center gap-2 px-2.5 text-xs text-ink-600">
                    <span className="w-10 shrink-0 font-mono text-ink-500">{it.time_slot}</span>
                    <span className="truncate">{it.title}</span>
                  </div>
                  {slotButton(i + 1)}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-ink-700">時間</label>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => {
                  setTimeSlot(e.target.value);
                  setTimeTouched(true);
                }}
                required
                className="w-full rounded-xl border border-ink-200 px-2.5 py-2 focus:border-brand-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-ink-700">停留（分）</label>
              <input
                type="number"
                min={0}
                step={15}
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className="w-full rounded-xl border border-ink-200 px-2.5 py-2 focus:border-brand-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-ink-700">類別</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-ink-200 px-2.5 py-2 focus:border-brand-600 focus:outline-none"
              >
                {ITINERARY_CATEGORIES.filter((c) => c !== '住宿').map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {plan.timeConflict && (
            <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              這個時間和前後行程的先後對不上，加入後會照你選的位置排，行程頁會標示時間衝突。
            </p>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-ink-200 py-2.5 font-semibold text-ink-600 hover:bg-ink-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-brand-700 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
            >
              {submitting ? '加入中...' : `加入 Day ${day}`}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
