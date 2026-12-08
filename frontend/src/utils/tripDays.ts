import type { ItineraryItem, TripItem } from '../types/travel';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' → UTC 午夜的毫秒數；格式不對回傳 null */
function parseIsoDateUtc(value: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** 某個日期是旅程的第幾天（出發日 = Day 1）；日期或出發日無效、或早於出發日時回傳 null */
export function getDayNumForDate(startDate: string, date: string): number | null {
  const start = parseIsoDateUtc(startDate);
  const target = parseIsoDateUtc(date);
  if (start === null || target === null || target < start) return null;
  return Math.round((target - start) / DAY_MS) + 1;
}

/** 旅程總天數（含首尾）；起訖日缺漏或顛倒時回傳 0 */
export function getTripDayCount(trip: TripItem): number {
  const start = parseIsoDateUtc(trip.start_date);
  const end = parseIsoDateUtc(trip.end_date);
  if (start === null || end === null || end < start) return 0;
  return Math.round((end - start) / DAY_MS) + 1;
}

/** 要顯示的 Day 清單：涵蓋整趟旅程、目前選的天、以及已排行程用到的天 */
export function buildDayList(
  trip: TripItem,
  items: ItineraryItem[],
  selectedDay: number
): number[] {
  const maxDay = Math.max(
    getTripDayCount(trip) || 3,
    selectedDay,
    ...items.map((it) => it.day_num || 1)
  );
  return Array.from({ length: maxDay }, (_, i) => i + 1);
}

/**
 * 每個 Day 的日期（YYYY-MM-DD）。一律由出發日推算 Day N = 出發日 + (N-1)；
 * 旅程沒有出發日時，退回用行程本身記錄的日期。
 */
export function buildDateByDay(
  trip: TripItem,
  items: ItineraryItem[],
  dayList: number[]
): Map<number, string> {
  const map = new Map<number, string>();
  const start = parseIsoDateUtc(trip.start_date);
  if (start !== null) {
    dayList.forEach((day) => {
      map.set(day, new Date(start + (day - 1) * DAY_MS).toISOString().slice(0, 10));
    });
  }
  items.forEach((it) => {
    if (it.date && !map.has(it.day_num)) {
      map.set(it.day_num, it.date);
    }
  });
  return map;
}
