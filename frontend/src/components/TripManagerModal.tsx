import { useState } from 'react';
import {
  CalendarRange,
  Check,
  Edit3,
  Globe2,
  Plus,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { TripItem } from '../types/travel';
import { TripMembersEditor } from './TripMembersEditor';
import { useTripOwner } from '../hooks/useTripOwner';
import { joinNames, parseNames } from '../utils/split';

interface TripManagerModalProps {
  trips: TripItem[];
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: (
    trip: Omit<TripItem, 'id'>,
    applyPackingTemplate: boolean
  ) => Promise<void>;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
  onDeleteTrip: (tripId: string) => Promise<void>;
  /** 旅伴改名、移除（連同那趟旅程的資料一起處理） */
  onRenameMember: (tripId: string, oldName: string, newName: string) => Promise<void>;
  onRemoveMember: (tripId: string, name: string) => Promise<void>;
  /** 朋友分享進來的：只能編輯這趟旅程，不能切換、新增或刪除旅程 */
  sharedMode?: boolean;
  onClose: () => void;
}

interface CountryPreset {
  code: string;
  label: string;
  flag: string;
  timezone: string;
  currency: string;
  rate: number;
}

export const COUNTRY_PRESETS: CountryPreset[] = [
  { code: 'kr', label: '韓國', flag: '🇰🇷', timezone: 'Asia/Seoul', currency: 'KRW', rate: 0.024 },
  { code: 'jp', label: '日本', flag: '🇯🇵', timezone: 'Asia/Tokyo', currency: 'JPY', rate: 0.215 },
  { code: 'th', label: '泰國', flag: '🇹🇭', timezone: 'Asia/Bangkok', currency: 'THB', rate: 0.95 },
  { code: 'vn', label: '越南', flag: '🇻🇳', timezone: 'Asia/Bangkok', currency: 'VND', rate: 0.0013 },
  { code: 'sg', label: '新加坡', flag: '🇸🇬', timezone: 'Asia/Singapore', currency: 'SGD', rate: 24.2 },
  { code: 'fr', label: '歐洲', flag: '🇪🇺', timezone: 'Europe/Paris', currency: 'EUR', rate: 35.0 },
  { code: 'gb', label: '英國', flag: '🇬🇧', timezone: 'Europe/London', currency: 'GBP', rate: 41.0 },
  { code: 'au', label: '澳洲', flag: '🇦🇺', timezone: 'Australia/Sydney', currency: 'AUD', rate: 21.0 },
  { code: 'us', label: '美國（西岸）', flag: '🇺🇸', timezone: 'America/Los_Angeles', currency: 'USD', rate: 32.5 },
  { code: 'tw', label: '台灣', flag: '🇹🇼', timezone: 'Asia/Taipei', currency: 'TWD', rate: 1 },
];

export function getCountryFlag(countryCode: string): string {
  const code = (countryCode || '').toLowerCase();
  return COUNTRY_PRESETS.find((c) => c.code === code)?.flag ?? '✈️';
}

export function TripManagerModal({
  trips,
  activeTripId,
  onSelectTrip,
  onCreateTrip,
  onUpdateTrip,
  onDeleteTrip,
  onRenameMember,
  onRemoveMember,
  sharedMode = false,
  onClose,
}: TripManagerModalProps) {
  // 分享模式一打開就是這趟旅程的編輯表單
  const sharedTrip = sharedMode ? (trips.find((t) => t.id === activeTripId) ?? null) : null;

  const [formMode, setFormMode] = useState<'none' | 'create' | 'edit'>(
    sharedTrip ? 'edit' : 'none'
  );
  const [editingTrip, setEditingTrip] = useState<TripItem | null>(sharedTrip);

  const [name, setName] = useState(sharedTrip?.name ?? '');
  const [destination, setDestination] = useState(sharedTrip?.destination ?? '');
  const [countryCode, setCountryCode] = useState(
    sharedTrip ? sharedTrip.country_code || 'kr' : 'jp'
  );
  const [timezone, setTimezone] = useState(
    sharedTrip ? sharedTrip.timezone || 'Asia/Seoul' : 'Asia/Tokyo'
  );
  const [currency, setCurrency] = useState(
    sharedTrip ? sharedTrip.default_currency || 'KRW' : 'JPY'
  );
  const [exchangeRate, setExchangeRate] = useState(
    sharedTrip ? String(sharedTrip.default_exchange_rate || 1) : '0.215'
  );
  const [startDate, setStartDate] = useState(sharedTrip?.start_date ?? '');
  const [endDate, setEndDate] = useState(sharedTrip?.end_date ?? '');
  const [applyPackingTemplate, setApplyPackingTemplate] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // 旅伴：建立旅程時先記在表單裡，一起建立；
  // 編輯旅程時直接改那趟旅程（改名、移除會連同舊資料一起處理，所以馬上儲存）
  const [newMembers, setNewMembers] = useState<string[]>([]);
  const liveEditingTrip = editingTrip
    ? (trips.find((t) => t.id === editingTrip.id) ?? editingTrip)
    : null;
  const [me, setMe] = useTripOwner(liveEditingTrip?.id ?? activeTripId);
  const editMembers = parseNames(liveEditingTrip?.members);
  const renameEditMember = (oldName: string, newName: string) => {
    if (!liveEditingTrip) return;
    // 這支手機「我是」的人改名了，跟著換成新名字
    if (me === oldName) setMe(newName);
    void onRenameMember(liveEditingTrip.id, oldName, newName);
  };

  const applyPreset = (code: string) => {
    setCountryCode(code);
    const preset = COUNTRY_PRESETS.find((p) => p.code === code);
    if (preset) {
      setTimezone(preset.timezone);
      setCurrency(preset.currency);
      setExchangeRate(String(preset.rate));
    }
  };

  const openCreateForm = () => {
    setEditingTrip(null);
    setName('');
    setDestination('');
    applyPreset('jp');
    setStartDate('');
    setEndDate('');
    setApplyPackingTemplate(true);
    setNewMembers([]);
    setFormMode('create');
  };

  const openEditForm = (trip: TripItem) => {
    setEditingTrip(trip);
    setName(trip.name);
    setDestination(trip.destination);
    setCountryCode(trip.country_code || 'kr');
    setTimezone(trip.timezone || 'Asia/Seoul');
    setCurrency(trip.default_currency || 'KRW');
    setExchangeRate(String(trip.default_exchange_rate || 1));
    setStartDate(trip.start_date || '');
    setEndDate(trip.end_date || '');
    setFormMode('edit');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);

    const parsedRate = Number(exchangeRate);
    const payload: Omit<TripItem, 'id'> = {
      name: name.trim(),
      destination: destination.trim() || name.trim(),
      country_code: countryCode.trim().toLowerCase() || 'kr',
      timezone: timezone.trim() || 'Asia/Seoul',
      default_currency: currency.trim().toUpperCase() || 'KRW',
      default_exchange_rate:
        Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 1,
      start_date: startDate,
      end_date: endDate,
      status: editingTrip?.status ?? 'active',
    };

    try {
      if (formMode === 'edit' && editingTrip) {
        // 旅伴可能在表單打開後改過，以最新的旅程資料為底
        const latest = trips.find((t) => t.id === editingTrip.id) ?? editingTrip;
        await onUpdateTrip({ ...latest, ...payload, id: editingTrip.id });
      } else {
        await onCreateTrip({ ...payload, members: joinNames(newMembers) }, applyPackingTemplate);
      }
      setFormMode('none');
      if (formMode === 'create' || sharedMode) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-ink-900">
              {sharedMode ? '管理這趟旅程' : '切換與管理旅程'}
            </h2>
            <p className="text-[11px] text-ink-500">
              {sharedMode
                ? '朋友分享給你的旅程：可以改設定和旅伴，不能新增或刪除旅程'
                : '每趟旅程的行程、時區、地圖景點、住宿、記帳與相簿各自獨立'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-600"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Create / Edit Form */}
        {formMode !== 'none' ? (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand-900">
                {formMode === 'edit' ? '編輯旅程設定' : '建立新旅程'}
              </h3>
              {!sharedMode && (
                <button
                  type="button"
                  onClick={() => setFormMode('none')}
                  className="text-xs font-semibold text-ink-500 hover:text-ink-800"
                >
                  返回列表
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-ink-700">
                旅程名稱 *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例：2026 日本東京 6 天自由行"
                className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 text-xs focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  國家快速套用（自動設時區與幣別）
                </label>
                <select
                  value={countryCode}
                  onChange={(e) => applyPreset(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-xs font-semibold"
                >
                  {COUNTRY_PRESETS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.flag} {p.label} ({p.currency})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  主要城市 / 目的地
                </label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="例：東京、京都、釜山"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  預設幣別
                </label>
                <input
                  type="text"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  預設台幣匯率
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            {/* 手機上日期欄會撐開互相蓋住：min-w-0 讓格子縮得下，appearance-none 拿掉 iOS 預設寬度 */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  出發日期
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="block h-10 w-full min-w-0 appearance-none rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-left text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-bold text-ink-700">
                  回程日期
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="block h-10 w-full min-w-0 appearance-none rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-left text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-ink-700">
                <Users className="h-3.5 w-3.5" />
                旅伴
              </label>
              {formMode === 'edit' && liveEditingTrip ? (
                <>
                  <TripMembersEditor
                    members={editMembers}
                    onChange={(next) =>
                      void onUpdateTrip({ ...liveEditingTrip, members: joinNames(next) })
                    }
                    onRename={renameEditMember}
                    onRemove={(name) => void onRemoveMember(liveEditingTrip.id, name)}
                    getRemoveMessage={(name) =>
                      `確定移除旅伴「${name}」？\n\n` +
                      '分帳紀錄會保留，照樣算進結算。\n' +
                      `${name}的個人記帳、備忘錄、購物清單和自己的打包項目會一起刪除，無法復原。`
                    }
                  />
                  <p className="mt-1.5 text-[11px] text-ink-500">
                    點名字可以改名。旅伴的新增、改名、移除會馬上儲存，改名時舊資料會一起換成新名字。
                  </p>
                </>
              ) : (
                <>
                  <TripMembersEditor
                    members={newMembers}
                    onChange={setNewMembers}
                    onRename={(oldName, newName) =>
                      setNewMembers((list) => list.map((n) => (n === oldName ? newName : n)))
                    }
                    onRemove={(name) => setNewMembers((list) => list.filter((n) => n !== name))}
                    getRemoveMessage={(name) => `確定移除「${name}」？`}
                  />
                  <p className="mt-1.5 text-[11px] text-ink-500">
                    記帳分帳、備忘錄、打包清單都會用這份名單，之後在編輯旅程裡也能再改。
                  </p>
                </>
              )}
            </div>

            {formMode === 'create' && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/60 p-3 text-xs text-brand-950">
                <input
                  type="checkbox"
                  checked={applyPackingTemplate}
                  onChange={(e) => setApplyPackingTemplate(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand-700"
                />
                <span>
                  <strong>自動建立通用行前打包範本</strong>（護照、海外網卡、行動電源、常備藥品等 5 項）
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-brand-700 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-brand-800 disabled:opacity-50"
            >
              {submitting
                ? '儲存中...'
                : formMode === 'edit'
                  ? '更新旅程設定'
                  : '建立並切換至此旅程'}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              {trips.map((trip) => {
                const isActive = trip.id === activeTripId;
                return (
                  <div
                    key={trip.id}
                    className={`flex items-center gap-3 rounded-2xl border p-3.5 transition ${
                      isActive
                        ? 'border-brand-600 bg-brand-50/70 shadow-xs'
                        : 'border-ink-200 bg-white hover:border-ink-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrip(trip.id);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <span className="mt-0.5 text-2xl leading-none">
                        {getCountryFlag(trip.country_code)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-ink-900">
                            {trip.name}
                          </p>
                          {isActive && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold text-white">
                              <Check className="h-2.5 w-2.5" />
                              使用中
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-500">
                          {(trip.start_date || trip.end_date) && (
                            <span className="inline-flex items-center gap-1">
                              <CalendarRange className="h-3 w-3" />
                              {trip.start_date || '?'} → {trip.end_date || '?'}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Wallet className="h-3 w-3" />
                            {trip.default_currency} ({trip.default_exchange_rate})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Globe2 className="h-3 w-3" />
                            {trip.timezone}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(trip)}
                        className="rounded-lg p-1.5 text-ink-400 hover:bg-white hover:text-ink-700"
                        aria-label="編輯旅程"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      {trips.length > 1 && !sharedMode && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                `確定要刪除整趟旅程「${trip.name}」及旗下所有行程、住宿、記帳與打包資料嗎？`
                              )
                            ) {
                              void onDeleteTrip(trip.id);
                            }
                          }}
                          className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="刪除旅程"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!sharedMode && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand-700 py-3 text-xs font-bold text-white shadow-sm hover:bg-brand-800"
            >
              <Plus className="h-4 w-4" />
              建立新旅程（例如日本、泰國、歐洲...）
            </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
