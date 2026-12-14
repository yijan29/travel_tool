import { useState } from 'react';
import {
  BedDouble,
  CalendarRange,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Maximize2,
  Navigation,
  Plus,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { DriverCardModal } from '../components/DriverCardModal';
import { ImagePickerField, ImageThumbStrip } from '../components/ImageAttachments';
import type { AccommodationItem } from '../types/travel';
import { NavLink } from '../components/NavLink';

interface AccommodationsPageProps {
  accommodations: AccommodationItem[];
  onCreate: (item: Omit<AccommodationItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdate: (item: AccommodationItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** 壓縮並上傳一張圖片，回傳可顯示的網址 */
  onUploadImage: (file: File) => Promise<string>;
  /** 旅程國家（ISO 兩碼），司機大字卡用當地語言 */
  countryCode?: string;
}

/** 座標欄：空白或不是數字都當成沒填 */
function parseCoord(text: string): number | null {
  if (!text.trim()) return null;
  const n = Number(text.trim());
  return Number.isFinite(n) ? n : null;
}

export function AccommodationsPage({
  accommodations,
  onCreate,
  onUpdate,
  onDelete,
  onUploadImage,
  countryCode,
}: AccommodationsPageProps) {
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [driverCardItem, setDriverCardItem] = useState<AccommodationItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<AccommodationItem | null>(null);

  const [hotelName, setHotelName] = useState('');
  const [localAddress, setLocalAddress] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [bookingRef, setBookingRef] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');

  const resetForm = () => {
    setEditingItem(null);
    setHotelName('');
    setLocalAddress('');
    setCheckIn('');
    setCheckOut('');
    setBookingRef('');
    setWifiPassword('');
    setNotes('');
    setLatStr('');
    setLngStr('');
    setImages([]);
    // 換一張表單時重置圖片欄（清掉上一次的錯誤訊息）
    setFormKey((k) => k + 1);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (acc: AccommodationItem) => {
    setEditingItem(acc);
    setHotelName(acc.hotel_name);
    setLocalAddress(acc.local_address);
    setCheckIn(acc.check_in_date);
    setCheckOut(acc.check_out_date);
    setBookingRef(acc.booking_ref);
    setWifiPassword(acc.wifi_password);
    setNotes(acc.notes);
    setLatStr(acc.lat !== null ? String(acc.lat) : '');
    setLngStr(acc.lng !== null ? String(acc.lng) : '');
    setImages(acc.images ?? []);
    setFormKey((k) => k + 1);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelName.trim() || !localAddress.trim() || uploading || submitting) return;
    const basePayload: Omit<AccommodationItem, 'id' | 'trip_id'> = {
      hotel_name: hotelName.trim(),
      local_address: localAddress.trim(),
      check_in_date: checkIn,
      check_out_date: checkOut,
      booking_ref: bookingRef.trim(),
      wifi_password: wifiPassword.trim(),
      lat: parseCoord(latStr),
      lng: parseCoord(lngStr),
      notes: notes.trim(),
      images,
    };

    setSubmitting(true);
    try {
      if (editingItem) {
        await onUpdate({
          ...basePayload,
          id: editingItem.id,
          trip_id: editingItem.trip_id,
        });
      } else {
        await onCreate(basePayload);
      }
    } finally {
      setSubmitting(false);
    }

    resetForm();
    setShowForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-ink-900">住宿資訊與司機大字卡</h2>
          <p className="text-xs text-ink-500">
            搭計程車時點選「給司機看」即可全螢幕放大當地語言地址
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              resetForm();
              setShowForm(false);
            } else {
              openCreateForm();
            }
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-brand-700 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? '收起' : '新增住宿'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-brand-200 bg-white p-4 text-sm shadow-xs"
        >
          <h3 className="font-bold text-brand-900">
            {editingItem ? '編輯住宿紀錄' : '新增住宿紀錄'}
          </h3>
          <input
            type="text"
            required
            value={hotelName}
            onChange={(e) => setHotelName(e.target.value)}
            placeholder="飯店 / 青旅名稱 *"
            className="w-full rounded-xl border border-ink-200 px-3 py-2 focus:border-brand-600 focus:outline-none"
          />
          <input
            type="text"
            required
            value={localAddress}
            onChange={(e) => setLocalAddress(e.target.value)}
            placeholder="當地語言完整地址（給計程車司機看）*"
            className="w-full rounded-xl border border-ink-200 px-3 py-2 focus:border-brand-600 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs text-ink-500">入住日期</label>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-500">退房日期</label>
              <input
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={bookingRef}
              onChange={(e) => setBookingRef(e.target.value)}
              placeholder="訂房代號（如 Agoda #123）"
              className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={wifiPassword}
              onChange={(e) => setWifiPassword(e.target.value)}
              placeholder="Wi-Fi / 大門密碼"
              className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs"
            />
          </div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="寄放行李規定 / 電話備註"
            className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs"
          />
          <div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                placeholder="緯度 lat（選填）"
                aria-label="緯度"
                className="w-full rounded-xl border border-ink-200 px-3 py-2 font-mono text-xs"
              />
              <input
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(e) => setLngStr(e.target.value)}
                placeholder="經度 lng（選填）"
                aria-label="經度"
                className="w-full rounded-xl border border-ink-200 px-3 py-2 font-mono text-xs"
              />
            </div>
            <p className="mt-1 text-[11px] text-ink-400">
              填了地圖就照這個位置標；沒填會用地址去找
            </p>
          </div>

          <ImagePickerField
            key={formKey}
            label="圖片（訂房確認、大門、房間…）"
            images={images}
            onChange={setImages}
            onUpload={onUploadImage}
            onUploadingChange={setUploading}
          />

          <button
            type="submit"
            disabled={uploading || submitting}
            className="w-full rounded-xl bg-brand-700 py-2.5 text-xs font-bold text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {submitting ? '儲存中…' : editingItem ? '更新住宿資訊' : '儲存住宿'}
          </button>
        </form>
      )}

      {accommodations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-8 text-center text-xs text-ink-500">
          尚未建立住宿資訊，點擊「新增住宿」加入第一間飯店。
        </div>
      ) : (
        <div className="space-y-3.5">
          {accommodations.map((acc) => {
            const navOptions = {
              destinationName: acc.local_address || acc.hotel_name,
              destinationLat: acc.lat,
              destinationLng: acc.lng,
              travelMode: 'transit',
              launchNavigation: true,
            } as const;
            return (
              <article
                key={acc.id}
                className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs"
              >
                <div className="border-b border-ink-100 bg-ink-900 px-4 py-3 text-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BedDouble className="h-5 w-5 shrink-0 text-brand-400" />
                      <h3 className="text-base font-bold">{acc.hotel_name}</h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(acc)}
                        className="rounded-lg p-1 text-ink-400 hover:bg-white/10 hover:text-brand-300"
                        aria-label="編輯住宿"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`確定刪除住宿「${acc.hotel_name}」？`)) {
                            void onDelete(acc.id);
                          }
                        }}
                        className="rounded-lg p-1 text-ink-400 hover:bg-white/10 hover:text-rose-300"
                        aria-label="刪除住宿"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-ink-300">
                    <CalendarRange className="h-3.5 w-3.5 text-brand-300" />
                    {acc.check_in_date || '待定'} → {acc.check_out_date || '待定'}
                  </p>
                </div>

                <div className="space-y-3 p-4">
                  {/* Local address block */}
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-amber-800">
                      <span>當地地址（司機辨識用）</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`${acc.id}-addr`, acc.local_address)}
                        className="inline-flex items-center gap-1 text-amber-700 hover:underline"
                      >
                        {copiedId === `${acc.id}-addr` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === `${acc.id}-addr` ? '已複製' : '複製'}
                      </button>
                    </div>
                    <p className="text-sm font-bold leading-snug text-ink-900">
                      {acc.local_address}
                    </p>
                  </div>

                  {/* Quick details */}
                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    {acc.booking_ref && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(`${acc.id}-ref`, acc.booking_ref)}
                        className="flex items-center justify-between rounded-xl border border-ink-200 px-3 py-2 text-left hover:bg-ink-50"
                      >
                        <span className="flex items-center gap-1.5 text-ink-700">
                          <KeyRound className="h-3.5 w-3.5 text-brand-600" />
                          <span className="font-semibold">{acc.booking_ref}</span>
                        </span>
                        {copiedId === `${acc.id}-ref` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-ink-400" />
                        )}
                      </button>
                    )}

                    {acc.wifi_password && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(`${acc.id}-wifi`, acc.wifi_password)
                        }
                        className="flex items-center justify-between rounded-xl border border-ink-200 px-3 py-2 text-left hover:bg-ink-50"
                      >
                        <span className="flex items-center gap-1.5 text-ink-700">
                          <Wifi className="h-3.5 w-3.5 text-brand-600" />
                          <span className="font-semibold">{acc.wifi_password}</span>
                        </span>
                        {copiedId === `${acc.id}-wifi` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-ink-400" />
                        )}
                      </button>
                    )}
                  </div>

                  {acc.notes && (
                    <p className="text-xs leading-relaxed text-ink-600">
                      📝 {acc.notes}
                    </p>
                  )}

                  <ImageThumbStrip images={acc.images ?? []} label={acc.hotel_name} />

                  {/* Big actions */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setDriverCardItem(acc)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-ink-950 shadow-xs hover:bg-amber-400"
                    >
                      <Maximize2 className="h-4 w-4" />
                      給司機看（大字卡）
                    </button>
                    <NavLink
                      options={navOptions}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-700 py-2.5 text-xs font-semibold text-white hover:bg-brand-800"
                    >
                      <Navigation className="h-4 w-4" />
                      導航回飯店
                    </NavLink>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {driverCardItem && (
        <DriverCardModal
          accommodation={driverCardItem}
          countryCode={countryCode}
          onClose={() => setDriverCardItem(null)}
        />
      )}
    </div>
  );
}
