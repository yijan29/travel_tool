export const HOME_TIMEZONE = 'Asia/Taipei';
const DEST_TZ_STORAGE_KEY = 'my_travel_pwa_dest_tz_v1';

export interface TimeZoneOption {
  id: string;
  label: string;
  shortName: string;
}

export const DESTINATION_TIMEZONES: TimeZoneOption[] = [
  { id: 'Asia/Seoul', label: '韓國（釜山／首爾）', shortName: '韓國' },
  { id: 'Asia/Tokyo', label: '日本（東京／大阪／京都）', shortName: '日本' },
  { id: 'Asia/Bangkok', label: '泰國／越南（曼谷／胡志明）', shortName: '泰越' },
  { id: 'Asia/Singapore', label: '星馬／香港（同台灣）', shortName: '當地' },
  { id: 'Europe/London', label: '英國（倫敦）', shortName: '英國' },
  { id: 'Europe/Paris', label: '歐洲（巴黎／羅馬／柏林）', shortName: '歐洲' },
  { id: 'Australia/Sydney', label: '澳洲（雪梨／墨爾本）', shortName: '雪梨' },
  { id: 'America/Los_Angeles', label: '美西（洛杉磯／舊金山）', shortName: '美西' },
  { id: 'America/New_York', label: '美東（紐約）', shortName: '美東' },
];

export function loadDestinationTimeZone(): string {
  try {
    const saved = localStorage.getItem(DEST_TZ_STORAGE_KEY);
    if (saved && DESTINATION_TIMEZONES.some((tz) => tz.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'Asia/Seoul';
}

export function saveDestinationTimeZone(tzId: string): void {
  try {
    localStorage.setItem(DEST_TZ_STORAGE_KEY, tzId);
  } catch {
    // ignore
  }
}

export function getTimeZoneOption(tzId: string): TimeZoneOption {
  return (
    DESTINATION_TIMEZONES.find((tz) => tz.id === tzId) ?? DESTINATION_TIMEZONES[0]
  );
}

/** 時區的簡稱：台灣時間叫「台灣」，其他用目的地簡稱（韓國、日本…） */
export function getZoneShortName(tzId: string): string {
  return tzId === HOME_TIMEZONE ? '台灣' : getTimeZoneOption(tzId).shortName;
}

/** 行程項目用的時區：有指定（例如台灣出發的航班）就用它，否則用旅程目的地時區 */
export function getItemTimeZone(
  item: { time_zone?: string | null },
  destTimeZone: string
): string {
  return item.time_zone || destTimeZone;
}

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function getWallPartsInTimeZone(date: Date, timeZone: string): WallParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour') % 24,
    minute: pick('minute'),
  };
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const wall = getWallPartsInTimeZone(new Date(utcMs), timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  return asUtc - utcMs;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export interface DualTimeResult {
  localTime: string;
  taiwanTime: string;
  taiwanDisplay: string;
  dayOffset: number;
  isSameTimeZone: boolean;
}

interface ParsedSlot {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function parseSlot(dateStr: string, timeSlot: string): ParsedSlot | null {
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(timeSlot.trim());
  if (!timeMatch) return null;

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const dateMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(dateStr.trim());
  const now = new Date();
  return {
    year: dateMatch ? Number(dateMatch[1]) : now.getUTCFullYear(),
    month: dateMatch ? Number(dateMatch[2]) : now.getUTCMonth() + 1,
    day: dateMatch ? Number(dateMatch[3]) : now.getUTCDate(),
    hour,
    minute,
  };
}

function wallToUtcMs(slot: ParsedSlot, timeZone: string): number {
  const utcGuess = Date.UTC(slot.year, slot.month - 1, slot.day, slot.hour, slot.minute);
  const offset1 = getTimeZoneOffsetMs(utcGuess, timeZone);
  // Second pass refines exact DST transition boundaries
  const offset2 = getTimeZoneOffsetMs(utcGuess - offset1, timeZone);
  return utcGuess - offset2;
}

/** 某時區的「日期 + 時間」實際是哪個瞬間（UTC 毫秒）；時間格式不對回傳 null */
export function slotToUtcMs(dateStr: string, timeSlot: string, timeZone: string): number | null {
  const slot = parseSlot(dateStr, timeSlot);
  return slot ? wallToUtcMs(slot, timeZone) : null;
}

/**
 * Convert a trip item's local date + time_slot (in destTimeZone) into Taiwan time (Asia/Taipei).
 * Automatically handles Daylight Saving Time and midnight day rollovers.
 */
export function convertLocalSlotToTaiwan(
  dateStr: string,
  timeSlot: string,
  destTimeZone: string
): DualTimeResult | null {
  return convertSlotBetweenZones(dateStr, timeSlot, destTimeZone, HOME_TIMEZONE);
}

/**
 * 把 fromZone 的「日期 + 時間」換成 toZone 的時間（跨日時加上 ±N日）。
 * 回傳欄位沿用 DualTimeResult：taiwanTime / taiwanDisplay 指的是 toZone 的時間。
 */
export function convertSlotBetweenZones(
  dateStr: string,
  timeSlot: string,
  fromZone: string,
  toZone: string
): DualTimeResult | null {
  const slot = parseSlot(dateStr, timeSlot);
  if (!slot) return null;
  const { year, month, day, hour, minute } = slot;

  const localTime = `${pad2(hour)}:${pad2(minute)}`;
  const exactUtc = wallToUtcMs(slot, fromZone);

  const twParts = getWallPartsInTimeZone(new Date(exactUtc), toZone);
  const taiwanTime = `${pad2(twParts.hour)}:${pad2(twParts.minute)}`;

  const localDayUtc = Date.UTC(year, month - 1, day);
  const twDayUtc = Date.UTC(twParts.year, twParts.month - 1, twParts.day);
  const dayOffset = Math.round((twDayUtc - localDayUtc) / 86_400_000);

  const isSameTimeZone = dayOffset === 0 && taiwanTime === localTime;

  let taiwanDisplay = taiwanTime;
  if (dayOffset === -1) taiwanDisplay = `-1日 ${taiwanTime}`;
  else if (dayOffset === 1) taiwanDisplay = `+1日 ${taiwanTime}`;
  else if (dayOffset < -1) taiwanDisplay = `${dayOffset}日 ${taiwanTime}`;
  else if (dayOffset > 1) taiwanDisplay = `+${dayOffset}日 ${taiwanTime}`;

  return {
    localTime,
    taiwanTime,
    taiwanDisplay,
    dayOffset,
    isSameTimeZone,
  };
}

export function getOffsetSummary(destTimeZone: string, referenceDate = new Date()): string {
  const utcMs = referenceDate.getTime();
  const destOffsetH = getTimeZoneOffsetMs(utcMs, destTimeZone) / 3_600_000;
  const twOffsetH = getTimeZoneOffsetMs(utcMs, HOME_TIMEZONE) / 3_600_000;
  const diff = Math.round((destOffsetH - twOffsetH) * 10) / 10;

  if (diff === 0) return '與台灣無時差';
  if (diff > 0) return `比台灣快 ${diff} 小時`;
  return `比台灣慢 ${Math.abs(diff)} 小時`;
}

export function formatLiveDualClock(destTimeZone: string, now = new Date()): {
  localNow: string;
  taiwanNow: string;
} {
  const local = getWallPartsInTimeZone(now, destTimeZone);
  const tw = getWallPartsInTimeZone(now, HOME_TIMEZONE);
  return {
    localNow: `${pad2(local.hour)}:${pad2(local.minute)}`,
    taiwanNow: `${pad2(tw.hour)}:${pad2(tw.minute)}`,
  };
}
