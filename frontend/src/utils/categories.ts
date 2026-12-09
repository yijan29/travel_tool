/** 行程分類（新增／編輯表單的選項順序） */
export const ITINERARY_CATEGORIES = ['景點', '食物', '飲料', '購物', '住宿', '交通', '其他'];

/** 舊名稱 → 新名稱：「餐廳」改叫「食物」，「飯店」改叫「住宿」 */
const RENAMED: Record<string, string> = {
  餐廳: '食物',
  飯店: '住宿',
  '飲料/甜點': '飲料',
};

/** 試算表或本機快取裡的舊分類名稱，一律轉成現在的名稱 */
export function normalizeItineraryCategory(raw: unknown): string {
  const str = String(raw || '景點').trim() || '景點';
  return RENAMED[str] ?? str;
}
