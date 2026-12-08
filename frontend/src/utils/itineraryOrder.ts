import type { ItineraryItem } from '../types/travel';
import { getItemTimeZone, slotToUtcMs } from './timezone';

/**
 * 行程實際發生的時刻（UTC 毫秒），用來比先後。
 * 每站可能用不同時區（例如台灣出發的航班），所以不能直接比 time_slot 字串。
 * 沒有日期的舊資料用同一個假日期，至少同時區的時間還能正確比較。
 */
function instantOf(item: ItineraryItem, destTimeZone: string): number {
  const ms = slotToUtcMs(
    item.date || '2000-01-01',
    item.time_slot,
    getItemTimeZone(item, destTimeZone)
  );
  return ms ?? Number.MAX_SAFE_INTEGER;
}

/**
 * 一天內行程的顯示順序。
 * 拖曳過的行程有 sort_order，照它排；新加入、還沒排過的行程（沒有 sort_order）
 * 依實際時刻插到第一個比它晚的行程前面。
 */
export function sortDayItems(items: ItineraryItem[], destTimeZone: string): ItineraryItem[] {
  const at = (it: ItineraryItem) => instantOf(it, destTimeZone);
  const hasOrder = (it: ItineraryItem) => it.sort_order !== null && it.sort_order !== undefined;
  const result = items
    .filter(hasOrder)
    .sort((a, b) => (a.sort_order as number) - (b.sort_order as number) || at(a) - at(b));
  items
    .filter((it) => !hasOrder(it))
    .sort((a, b) => at(a) - at(b))
    .forEach((it) => {
      const idx = result.findIndex((r) => at(r) > at(it));
      if (idx === -1) result.push(it);
      else result.splice(idx, 0, it);
    });
  return result;
}

/** 實際時刻比上一站還早的行程：拖曳後順序和時間對不上，需要使用者改時間 */
export function findTimeConflicts(ordered: ItineraryItem[], destTimeZone: string): Set<string> {
  const ids = new Set<string>();
  for (let i = 1; i < ordered.length; i++) {
    if (instantOf(ordered[i], destTimeZone) < instantOf(ordered[i - 1], destTimeZone)) {
      ids.add(ordered[i].id);
    }
  }
  return ids;
}

/**
 * 拖曳後要存的變更：每站寫入新的 sort_order（1..n）；
 * 上一站換人的行程，原本填的移動時間已經不是同一段路，清空。
 */
export function buildReorderChanges(
  before: ItineraryItem[],
  after: ItineraryItem[]
): ItineraryItem[] {
  const prevIdBefore = new Map<string, string | null>();
  before.forEach((it, i) => prevIdBefore.set(it.id, i > 0 ? before[i - 1].id : null));

  const changed: ItineraryItem[] = [];
  after.forEach((it, i) => {
    const sortOrder = i + 1;
    const prevId = i > 0 ? after[i - 1].id : null;
    const legChanged = prevIdBefore.get(it.id) !== prevId;
    const travelMin = legChanged ? null : (it.travel_min ?? null);
    if (it.sort_order !== sortOrder || (it.travel_min ?? null) !== travelMin) {
      changed.push({ ...it, sort_order: sortOrder, travel_min: travelMin });
    }
  });
  return changed;
}
