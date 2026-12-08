import type { ItineraryItem } from '../types/travel';

const byTime = (a: ItineraryItem, b: ItineraryItem) => a.time_slot.localeCompare(b.time_slot);

/**
 * 一天內行程的顯示順序。
 * 拖曳過的行程有 sort_order，照它排；新加入、還沒排過的行程（沒有 sort_order）
 * 依時間插到第一個比它晚的行程前面。
 */
export function sortDayItems(items: ItineraryItem[]): ItineraryItem[] {
  const hasOrder = (it: ItineraryItem) => it.sort_order !== null && it.sort_order !== undefined;
  const result = items
    .filter(hasOrder)
    .sort((a, b) => (a.sort_order as number) - (b.sort_order as number) || byTime(a, b));
  items
    .filter((it) => !hasOrder(it))
    .sort(byTime)
    .forEach((it) => {
      const idx = result.findIndex((r) => r.time_slot > it.time_slot);
      if (idx === -1) result.push(it);
      else result.splice(idx, 0, it);
    });
  return result;
}

/** 時間比上一站還早的行程：拖曳後順序和時間對不上，需要使用者改時間 */
export function findTimeConflicts(ordered: ItineraryItem[]): Set<string> {
  const ids = new Set<string>();
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].time_slot < ordered[i - 1].time_slot) ids.add(ordered[i].id);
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
