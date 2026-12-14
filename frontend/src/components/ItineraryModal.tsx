import { useEffect, useState } from 'react';
import { DurationInput } from './DurationInput';
import { BedDouble, X } from 'lucide-react';
import type { AccommodationItem, ItineraryItem, ItineraryStatus } from '../types/travel';
import { ITINERARY_CATEGORIES, normalizeItineraryCategory } from '../utils/categories';
import { buildGoogleMapsSearchUrl } from '../utils/geo';
import { normalizeUrl, splitLinks } from '../utils/links';
import { ImagePickerField } from './ImageAttachments';
import {
  convertSlotBetweenZones,
  getZoneShortName,
  HOME_TIMEZONE,
} from '../utils/timezone';
import { getDayNumForDate } from '../utils/tripDays';

/** 住宿行程的標題固定是這兩個字，飯店名稱寫在備註、地址另外一欄 */
export const STAY_TITLE = '住宿';

/** 用「新增住宿」建的行程：分類是住宿、標題就是「住宿」 */
export function isStayItem(item: Pick<ItineraryItem, 'category' | 'title'>): boolean {
  return item.category === '住宿' && item.title === STAY_TITLE;
}

interface ItineraryModalProps {
  initialItem?: ItineraryItem | null;
  /** 新增時用住宿表單（按 ＋ 選「新增住宿」）；編輯時看項目本身是不是住宿行程 */
  stayMode?: boolean;
  defaultDay: number;
  defaultDate: string;
  /** 旅程出發日；有的話「第幾天」由日期自動算出，不用另外填 */
  tripStartDate: string;
  /** 分類選「住宿」時，可以直接從住宿清單帶入 */
  accommodations: AccommodationItem[];
  /** 參考圖：壓縮並上傳一張，回傳網址 */
  onUploadImage: (file: File) => Promise<string>;
  destTimeZone: string;
  onClose: () => void;
  onSave: (
    item: Omit<ItineraryItem, 'id' | 'trip_id'> | ItineraryItem
  ) => Promise<void>;
}


export function ItineraryModal({
  initialItem,
  stayMode = false,
  defaultDay,
  defaultDate,
  tripStartDate,
  accommodations,
  onUploadImage,
  destTimeZone,
  onClose,
  onSave,
}: ItineraryModalProps) {
  const isStay = initialItem ? isStayItem(initialItem) : stayMode;
  const [address, setAddress] = useState(initialItem?.address ?? '');
  const [manualDayNum, setManualDayNum] = useState(initialItem?.day_num ?? defaultDay);
  const [date, setDate] = useState(initialItem?.date || defaultDate);
  // 旅程有出發日 → 第幾天跟著日期走；沒有出發日才讓使用者自己填
  const dateDrivesDay = Boolean(getDayNumForDate(tripStartDate, tripStartDate));
  const derivedDayNum = getDayNumForDate(tripStartDate, date);
  const dayNum = dateDrivesDay ? derivedDayNum : manualDayNum;
  const dateInvalid = dateDrivesDay && derivedDayNum === null;
  const [timeSlot, setTimeSlot] = useState(initialItem?.time_slot ?? '10:00');
  // 這個時間是哪個時區：目的地（預設）或台灣（例如從台灣機場出發的航班）
  const [timeZone, setTimeZone] = useState(initialItem?.time_zone || destTimeZone);
  const canPickZone = destTimeZone !== HOME_TIMEZONE;
  const otherZone = timeZone === HOME_TIMEZONE ? destTimeZone : HOME_TIMEZONE;
  const [durationMin, setDurationMin] = useState(initialItem?.duration_min ?? 60);
  const [title, setTitle] = useState(initialItem?.title ?? (isStay ? STAY_TITLE : ''));
  const [category, setCategory] = useState(
    normalizeItineraryCategory(initialItem?.category ?? (isStay ? '住宿' : '景點'))
  );
  const [linkedStayId, setLinkedStayId] = useState('');
  const [transitNote, setTransitNote] = useState(initialItem?.transit_note ?? '');
  const [note, setNote] = useState(initialItem?.note ?? '');
  const [images, setImages] = useState<string[]>(initialItem?.images ?? []);
  const [linksText, setLinksText] = useState(initialItem?.links ?? '');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [latStr, setLatStr] = useState(
    initialItem?.lat !== null && initialItem?.lat !== undefined
      ? String(initialItem.lat)
      : ''
  );
  const [lngStr, setLngStr] = useState(
    initialItem?.lng !== null && initialItem?.lng !== undefined
      ? String(initialItem.lng)
      : ''
  );
  const [status, setStatus] = useState<ItineraryStatus>(
    initialItem?.status ?? 'planned'
  );
  const [submitting, setSubmitting] = useState(false);

  /** 從住宿清單帶入地址和座標；日期維持在點進來的那一天 */
  const applyStay = (stayId: string) => {
    setLinkedStayId(stayId);
    const stay = accommodations.find((a) => a.id === stayId);
    if (!stay) return;
    setAddress(stay.local_address);
    setNote(stay.hotel_name);
    setLatStr(stay.lat !== null ? String(stay.lat) : '');
    setLngStr(stay.lng !== null ? String(stay.lng) : '');
  };

  // 只有一間住宿：新增住宿時直接帶入，不用再選
  const singleStay = accommodations.length === 1 ? accommodations[0] : null;
  useEffect(() => {
    if (isStay && !initialItem && singleStay) applyStay(singleStay.id);
    // 只在打開表單時帶一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || dateInvalid || uploadingImages) return;

    setSubmitting(true);
    const lat = latStr.trim() ? Number(latStr) : null;
    const lng = lngStr.trim() ? Number(lngStr) : null;
    const safeLat = lat !== null && Number.isFinite(lat) ? lat : null;
    const safeLng = lng !== null && Number.isFinite(lng) ? lng : null;

    const finalDayNum = Number(dayNum) || 1;
    const movedToOtherDay = initialItem ? initialItem.day_num !== finalDayNum : false;

    const payload: Omit<ItineraryItem, 'id' | 'trip_id'> = {
      day_num: finalDayNum,
      date: date.trim(),
      time_slot: timeSlot || '09:00',
      duration_min: Number(durationMin) || 60,
      title: title.trim(),
      category,
      transit_note: transitNote.trim(),
      note: note.trim(),
      lat: safeLat,
      lng: safeLng,
      // 住宿行程的標題只是「住宿」，拿地址去搜才找得到地點
      maps_url: isStay
        ? buildGoogleMapsSearchUrl(address.trim() || title.trim(), safeLat, safeLng)
        : initialItem?.maps_url || buildGoogleMapsSearchUrl(title.trim(), safeLat, safeLng),
      status,
      // 換到別天就不沿用舊那天的排序與移動時間，讓它依時間插入新的那天
      sort_order: movedToOtherDay ? null : (initialItem?.sort_order ?? null),
      travel_min: movedToOtherDay ? null : (initialItem?.travel_min ?? null),
      // 目的地時區存空白（跟著旅程時區走），只有選台灣時才記下來
      time_zone: timeZone === destTimeZone ? '' : timeZone,
      images,
      links: splitLinks(linksText).map(normalizeUrl).join('\n'),
      address: address.trim(),
    };

    try {
      if (initialItem) {
        await onSave({
          ...payload,
          id: initialItem.id,
          trip_id: initialItem.trip_id,
        });
      } else {
        await onSave(payload);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink-900">
            {isStay
              ? initialItem
                ? '編輯住宿'
                : '新增住宿'
              : initialItem
                ? '編輯行程項目'
                : '新增行程項目'}
          </h2>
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
          {/* 住宿表單才有；只有一間住宿時已經自動帶入，不用選 */}
          {isStay && accommodations.length > 1 && (
            <label className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2">
              <BedDouble className="h-4 w-4 shrink-0 text-amber-700" />
              <span className="shrink-0 text-xs font-bold text-amber-800">加入住宿</span>
              <select
                value={linkedStayId}
                onChange={(e) => applyStay(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-xs font-semibold text-ink-800 focus:outline-none"
              >
                <option value="">從住宿清單選一間…</option>
                {accommodations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.hotel_name}
                    {a.check_in_date ? `（${a.check_in_date.slice(5)} 入住）` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {isStay ? (
            <div>
              <label className="mb-1 block font-medium text-ink-700">地址</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="例：부산광역시 중구 중앙대로 26"
                className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
              />
              <label className="mb-1 mt-3 block font-medium text-ink-700">飯店名稱（顯示在備註）</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例：L7 海雲台飯店"
                className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
              />
            </div>
          ) : (
          <div>
            <label className="mb-1 block font-medium text-ink-700">
              行程 / 地點名稱 *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：清水寺、藍瓶咖啡 京都六角店"
              className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
            />
          </div>
          )}

          {/* 手機上日期、時間欄太窄會互相蓋住，窄螢幕改成上下排 */}
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              dateDrivesDay ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
            }`}
          >
            {!dateDrivesDay && (
              <div>
                <label className="mb-1 block font-medium text-ink-700">第幾天</label>
                <input
                  type="number"
                  min={1}
                  value={manualDayNum}
                  onChange={(e) => setManualDayNum(Number(e.target.value))}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 focus:border-brand-600 focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="mb-1 flex items-center justify-between font-medium text-ink-700">
                日期
                {dateDrivesDay && derivedDayNum !== null && (
                  <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    Day {derivedDayNum}
                  </span>
                )}
              </label>
              <input
                type="date"
                required={dateDrivesDay}
                min={dateDrivesDay ? tripStartDate : undefined}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`block h-10 w-full min-w-0 appearance-none rounded-xl border bg-white px-2.5 py-2 text-left focus:outline-none ${
                  dateInvalid
                    ? 'border-retro-red focus:border-retro-red'
                    : 'border-ink-200 focus:border-brand-600'
                }`}
              />
              {dateInvalid && (
                <p className="mt-1 text-[11px] font-semibold text-retro-red">
                  請選 {tripStartDate} 之後的日期
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 flex items-center justify-between font-medium text-ink-700">
                時間
                {canPickZone && (
                  <span
                    role="radiogroup"
                    aria-label="時間用哪個時區"
                    className="inline-flex rounded border border-ink-200 bg-ink-50 text-[11px] font-bold leading-none"
                  >
                    {[destTimeZone, HOME_TIMEZONE].map((tz) => (
                      <button
                        key={tz}
                        type="button"
                        role="radio"
                        aria-checked={timeZone === tz}
                        onClick={() => setTimeZone(tz)}
                        className={`rounded px-1.5 py-1 transition ${
                          timeZone === tz
                            ? tz === HOME_TIMEZONE
                              ? 'bg-sky-700 text-white'
                              : 'bg-brand-700 text-white'
                            : 'text-ink-600'
                        }`}
                      >
                        {getZoneShortName(tz)}
                      </button>
                    ))}
                  </span>
                )}
              </label>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                aria-label={`${getZoneShortName(timeZone)}時間`}
                className="block h-10 w-full min-w-0 appearance-none rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-left focus:border-brand-600 focus:outline-none"
              />
              {(() => {
                // 換算成另一邊的時間，方便對照（例如填台灣起飛時間，看韓國是幾點）
                const preview = convertSlotBetweenZones(date, timeSlot, timeZone, otherZone);
                return preview && !preview.isSameTimeZone ? (
                  <p className="mt-1 font-mono text-[11px] font-semibold text-sky-700">
                    = {getZoneShortName(otherZone)} {preview.taiwanDisplay}
                  </p>
                ) : null;
              })()}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-ink-700">停留時間</label>
            <DurationInput minutes={durationMin} onChange={setDurationMin} label="停留時間" />
          </div>

          <div className={`grid gap-2.5 ${isStay ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {!isStay && (
            <div>
              <label className="mb-1 block font-medium text-ink-700">分類</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-ink-200 bg-white px-2.5 py-2 focus:border-brand-600 focus:outline-none"
              >
                {/* 住宿改從 ＋ 的「新增住宿」加，一般行程不列這個分類（舊資料本來就是住宿的照樣顯示） */}
                {ITINERARY_CATEGORIES.filter((c) => c !== '住宿' || category === '住宿').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            )}
            <div>
              <label className="mb-1 block font-medium text-ink-700">狀態</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ItineraryStatus)}
                className="w-full rounded-xl border border-ink-200 bg-white px-2.5 py-2 focus:border-brand-600 focus:outline-none"
              >
                <option value="planned">待前往</option>
                <option value="done">已完成</option>
                <option value="skipped">已略過</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-ink-700">
              交通接駁提醒（車次 / 路線 / 出口）
            </label>
            <input
              type="text"
              value={transitNote}
              onChange={(e) => setTransitNote(e.target.value)}
              placeholder="例：京阪本線至祇園四條站，步行 8 分鐘"
              className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
            />
          </div>

          {/* 住宿只要地址和時間，不放備註、連結、參考圖 */}
          {!isStay && (
          <>
          <div>
            <label className="mb-1 block font-medium text-ink-700">
              備註 / 必點項目 / 預約代號
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例：11:30 先抽整理券、預約代號 #8821"
              className="w-full rounded-xl border border-ink-200 px-3.5 py-2 focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-ink-700">
              相關連結（官網、訂位頁、攻略文章…）
            </label>
            <textarea
              rows={2}
              value={linksText}
              onChange={(e) => setLinksText(e.target.value)}
              placeholder="一行貼一個網址"
              inputMode="url"
              className="w-full rounded-xl border border-ink-200 px-3.5 py-2 focus:border-brand-600 focus:outline-none"
            />
          </div>

          <ImagePickerField
            label="參考圖（菜單、門票、航班截圖…）"
            images={images}
            onChange={setImages}
            onUpload={onUploadImage}
            onUploadingChange={setUploadingImages}
          />

          </>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-ink-700">
                緯度 lat（選填）
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                placeholder="34.994856"
                className="w-full rounded-xl border border-ink-200 px-3 py-2 focus:border-brand-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-ink-700">
                經度 lng（選填）
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(e) => setLngStr(e.target.value)}
                placeholder="135.785046"
                className="w-full rounded-xl border border-ink-200 px-3 py-2 focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>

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
              disabled={submitting || dateInvalid || uploadingImages}
              className="flex-1 rounded-xl bg-brand-700 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
            >
              {submitting ? '儲存中...' : isStay ? '儲存住宿' : '儲存行程'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
