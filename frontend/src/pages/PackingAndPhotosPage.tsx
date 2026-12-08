import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckSquare,
  Copy,
  Download,
  Image as ImageIcon,
  MapPin,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { PhotoLightboxModal } from '../components/PhotoLightboxModal';
import { TripMembersEditor } from '../components/TripMembersEditor';
import type {
  AccommodationItem,
  ChecklistCategory,
  ChecklistItem,
  DrivePhoto,
  ExpenseItem,
  ItineraryItem,
  TripItem,
} from '../types/travel';
import {
  downloadMarkdownFile,
  generateDailyJournalMarkdown,
} from '../utils/markdownExport';
import { getPhotoDisplayUrl } from '../utils/photoUrl';
import { joinNames, parseNames } from '../utils/split';

interface PackingAndPhotosPageProps {
  activeTrip: TripItem;
  checklist: ChecklistItem[];
  itinerary: ItineraryItem[];
  accommodations: AccommodationItem[];
  expenses: ExpenseItem[];
  dayPhotos: DrivePhoto[];
  loadingPhotos: boolean;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onRefreshPhotos: () => Promise<void>;
  onOpenPhotoUpload: (itineraryId?: string) => void;
  onDeletePhoto: (photo: DrivePhoto) => Promise<void>;
  onCreateChecklist: (item: Omit<ChecklistItem, 'id' | 'trip_id'>) => Promise<void>;
  onToggleChecklist: (item: ChecklistItem) => Promise<void>;
  onToggleChecklistMember: (item: ChecklistItem, name: string) => Promise<void>;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
  onDeleteChecklist: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const CHECKLIST_CATEGORIES: ChecklistCategory[] = [
  '證件金錢',
  '電子3C',
  '衣物日用',
  '常備藥品',
  '其他',
];

const PHOTOS_PER_PAGE = 12;

export function PackingAndPhotosPage({
  activeTrip,
  checklist,
  itinerary,
  accommodations,
  expenses,
  dayPhotos,
  loadingPhotos,
  selectedDay,
  onSelectDay,
  onRefreshPhotos,
  onOpenPhotoUpload,
  onDeletePhoto,
  onCreateChecklist,
  onToggleChecklist,
  onToggleChecklistMember,
  onUpdateTrip,
  onDeleteChecklist,
  onNotify,
}: PackingAndPhotosPageProps) {
  // 旅伴名單和記帳頁共用旅程的 members 欄位
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const hasMembers = members.length > 0;
  const [subTab, setSubTab] = useState<'packing' | 'photos'>('packing');

  // Packing form state
  const [newItemName, setNewItemName] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('證件金錢');
  const [newNote, setNewNote] = useState('');

  // Photos lightbox, pagination & export state
  const dayFolder = `Day${selectedDay}`;
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [visiblePhotoCount, setVisiblePhotoCount] = useState(PHOTOS_PER_PAGE);
  const [copiedMd, setCopiedMd] = useState(false);

  useEffect(() => {
    setVisiblePhotoCount(PHOTOS_PER_PAGE);
  }, [selectedDay]);

  const dayList = useMemo(() => {
    const maxDay = Math.max(3, selectedDay, ...itinerary.map((it) => it.day_num || 1));
    return Array.from({ length: maxDay }, (_, i) => i + 1);
  }, [itinerary, selectedDay]);

  const itineraryTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    itinerary.forEach((it) => map.set(it.id, it.title));
    return map;
  }, [itinerary]);

  /** 這項有哪些旅伴帶好了（只算目前名單內的人） */
  const packedNamesOf = (item: ChecklistItem): string[] => {
    const names = parseNames(item.packed_by);
    return members.filter((m) => names.includes(m));
  };

  /** 有旅伴名單時要全員都帶好才算完成；沒有名單時沿用單一勾選 */
  const isItemDone = (item: ChecklistItem): boolean =>
    hasMembers ? packedNamesOf(item).length === members.length : item.is_packed;

  const packedCount = checklist.filter(isItemDone).length;
  const progressPct =
    checklist.length > 0 ? Math.round((packedCount / checklist.length) * 100) : 0;

  const memberProgress = members.map((name) => {
    const done = checklist.filter((c) => parseNames(c.packed_by).includes(name)).length;
    return {
      name,
      done,
      pct: checklist.length > 0 ? Math.round((done / checklist.length) * 100) : 0,
    };
  });

  const saveMembers = (next: string[]) => {
    void onUpdateTrip({ ...activeTrip, members: joinNames(next) });
  };

  const groupedChecklist = useMemo(() => {
    return CHECKLIST_CATEGORIES.map((category) => ({
      category,
      items: checklist.filter((c) => c.category === category),
    })).filter((group) => group.items.length > 0);
  }, [checklist]);

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    await onCreateChecklist({
      category: newCategory,
      item_name: newItemName.trim(),
      is_packed: false,
      note: newNote.trim(),
    });
    setNewItemName('');
    setNewNote('');
  };

  const buildDayJournal = () => {
    const dayItinerary = itinerary.filter((it) => it.day_num === selectedDay);
    const dayDate = dayItinerary[0]?.date ?? '';
    const dayExpenses = expenses.filter((exp) => exp.day_num === selectedDay);
    const tonightHotel = accommodations.find(
      (acc) =>
        dayDate &&
        dayDate >= acc.check_in_date &&
        dayDate < acc.check_out_date
    );

    return generateDailyJournalMarkdown({
      tripName: activeTrip.name,
      dayNum: selectedDay,
      date: dayDate,
      itinerary: dayItinerary,
      accommodation: tonightHotel,
      expenses: dayExpenses,
      photos: dayPhotos,
    });
  };

  const handleDownloadJournal = () => {
    const md = buildDayJournal();
    downloadMarkdownFile(
      `${activeTrip.id}-${dayFolder.toLowerCase()}.md`,
      md
    );
    onNotify(`已下載 ${dayFolder} 遊記 Markdown 檔案`);
  };

  const handleCopyJournal = async () => {
    try {
      const md = buildDayJournal();
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      onNotify(`已複製 ${dayFolder} 遊記 Markdown 至剪貼簿`);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      handleDownloadJournal();
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab switcher */}
      <div className="grid grid-cols-2 rounded-2xl bg-ink-200/75 p-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => setSubTab('packing')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
            subTab === 'packing'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-600'
          }`}
        >
          <CheckSquare className="h-4 w-4" />
          行前打包清單
        </button>
        <button
          type="button"
          onClick={() => setSubTab('photos')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
            subTab === 'photos'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-600'
          }`}
        >
          <Camera className="h-4 w-4" />
          每日相簿與遊記
        </button>
      </div>

      {subTab === 'packing' ? (
        <div className="space-y-4">
          {/* Progress Card */}
          <div className="space-y-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-ink-900">
                  {hasMembers ? '全員打包完成度' : '打包完成度'}
                </span>
                <span className="font-mono text-xs font-bold text-brand-700">
                  {packedCount} / {checklist.length} ({progressPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {hasMembers && (
              <ul className="space-y-1.5" aria-label="每位旅伴的打包進度">
                {memberProgress.map(({ name, done, pct }) => (
                  <li key={name} className="flex items-center gap-2 text-xs">
                    <span className="w-14 shrink-0 truncate font-bold text-ink-800">{name}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          pct === 100 ? 'bg-emerald-600' : 'bg-retro-latte'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] text-ink-500">
                      {pct === 100 ? '全帶齊' : `還差 ${checklist.length - done} 項`}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 border-t border-dashed border-ink-200 pt-3">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-500">
                <Users className="h-3.5 w-3.5" />
                旅伴（和記帳共用同一份名單）
              </p>
              <TripMembersEditor members={members} onChange={saveMembers} />
              {!hasMembers && (
                <p className="text-xs text-ink-500">
                  加入旅伴後，每個人可以各自勾自己帶了沒，大家也看得到誰還沒帶。
                </p>
              )}
            </div>
          </div>

          {/* Quick Add Bar */}
          <form
            onSubmit={handleAddChecklist}
            className="space-y-2 rounded-2xl border border-ink-200 bg-white p-3.5 shadow-xs"
          >
            <div className="flex gap-2">
              <select
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as ChecklistCategory)
                }
                className="rounded-xl border border-ink-200 bg-ink-50 px-2.5 py-2 text-xs font-semibold text-ink-700"
              >
                {CHECKLIST_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="新增物品或待辦（例：轉接頭）"
                className="min-w-0 flex-1 rounded-xl border border-ink-200 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-700 px-3 py-2 text-white hover:bg-brand-800"
                aria-label="新增清單項目"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="備註（選填，例：放隨身防盜包）"
              className="w-full rounded-xl border border-ink-100 bg-ink-50 px-3 py-1.5 text-xs focus:border-brand-600 focus:bg-white focus:outline-none"
            />
          </form>

          {/* Grouped items */}
          <div className="space-y-3">
            {groupedChecklist.map(({ category, items }) => (
              <section
                key={category}
                className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs"
              >
                <div className="border-b border-ink-100 bg-ink-50 px-4 py-2 text-xs font-bold text-ink-600">
                  {category}（{items.filter(isItemDone).length}/{items.length}）
                </div>
                <ul className="divide-y divide-ink-100">
                  {items.map((item) => {
                    const done = isItemDone(item);
                    const packedNames = packedNamesOf(item);
                    return (
                      <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                        {hasMembers ? (
                          <span
                            className={`mt-0.5 shrink-0 ${done ? 'text-emerald-600' : 'text-ink-400'}`}
                            aria-hidden="true"
                          >
                            {done ? <CheckSquare className="h-5 w-5" /> : <Square className="h-5 w-5" />}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onToggleChecklist(item)}
                            className="mt-0.5 shrink-0 text-brand-700"
                            aria-label={`標記 ${item.item_name}`}
                          >
                            {item.is_packed ? (
                              <CheckSquare className="h-5 w-5 text-emerald-600" />
                            ) : (
                              <Square className="h-5 w-5 text-ink-400" />
                            )}
                          </button>
                        )}
                        <div
                          onClick={hasMembers ? undefined : () => void onToggleChecklist(item)}
                          className={`min-w-0 flex-1 ${hasMembers ? '' : 'cursor-pointer'}`}
                        >
                          <p
                            className={`text-sm font-medium ${
                              done ? 'text-ink-400 line-through' : 'text-ink-800'
                            }`}
                          >
                            {item.item_name}
                          </p>
                          {item.note && (
                            <p className="mt-0.5 text-xs text-ink-500">{item.note}</p>
                          )}
                          {hasMembers && (
                            <ul className="mt-2 divide-y divide-dashed divide-ink-200 rounded-lg border border-ink-200 bg-ink-50/60">
                              {members.map((name) => {
                                const packed = packedNames.includes(name);
                                return (
                                  <li key={name}>
                                    <button
                                      type="button"
                                      onClick={() => void onToggleChecklistMember(item, name)}
                                      aria-pressed={packed}
                                      aria-label={`${name}${packed ? '已帶' : '還沒帶'}：${item.item_name}`}
                                      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-ink-100"
                                    >
                                      {packed ? (
                                        <CheckSquare className="h-4 w-4 shrink-0 text-brand-700" />
                                      ) : (
                                        <Square className="h-4 w-4 shrink-0 text-ink-400" />
                                      )}
                                      <span className={`flex-1 font-bold ${packed ? 'text-ink-800' : 'text-ink-600'}`}>
                                        {name}
                                      </span>
                                      <span className={`text-[11px] ${packed ? 'text-brand-700' : 'text-retro-red'}`}>
                                        {packed ? '已帶' : '還沒帶'}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteChecklist(item.id)}
                          className="rounded-lg p-1 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="刪除項目"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Day selector & Upload / Refresh */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {dayList.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => onSelectDay(day)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${
                    day === selectedDay
                      ? 'bg-brand-700 text-white'
                      : 'border border-ink-200 bg-white text-ink-600'
                  }`}
                >
                  Day {day}
                </button>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenPhotoUpload()}
                className="inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-brand-800"
              >
                <Upload className="h-3.5 w-3.5" />
                上傳
              </button>
              <button
                type="button"
                onClick={() => void onRefreshPhotos()}
                disabled={loadingPhotos}
                className="inline-flex items-center gap-1 rounded-xl border border-ink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-600 hover:bg-ink-50"
                aria-label="重載相簿"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingPhotos ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          {/* One-click Markdown Journal Export */}
          <div className="rounded-2xl border border-brand-200 bg-brand-50/70 p-4">
            <h3 className="mb-1 text-sm font-bold text-brand-950">
              📝 一鍵匯出 {dayFolder} 遊記 Markdown
            </h3>
            <p className="mb-3 text-xs text-brand-800/80">
              自動彙整當日行程、交通備註、今晚住宿、花費明細與精選照片連結，方便貼到 Notion / HackMD / Blog。
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyJournal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-brand-800 shadow-xs hover:bg-brand-100"
              >
                {copiedMd ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedMd ? '已複製 Markdown' : '複製 Markdown'}
              </button>
              <button
                type="button"
                onClick={handleDownloadJournal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-700 py-2 text-xs font-bold text-white shadow-xs hover:bg-brand-800"
              >
                <Download className="h-4 w-4" />
                下載 .md 檔案
              </button>
            </div>
          </div>

          {/* Photo Grid (Stale-While-Revalidate + 12-per-page pagination + w480 thumbnails) */}
          {dayPhotos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-8 text-center">
              <ImageIcon className="mx-auto mb-2 h-8 w-8 text-ink-300" />
              <p className="text-xs font-semibold text-ink-600">
                {loadingPhotos
                  ? `正在載入 ${dayFolder} 相簿...`
                  : `Google Drive 的 ${activeTrip.id}/${dayFolder} 資料夾尚無照片`}
              </p>
              <p className="mt-1 mb-4 text-[11px] text-ink-400">
                可直接點下方按鈕從手機拍照或選圖上傳，系統會自動建立資料夾。
              </p>
              <button
                type="button"
                onClick={() => onOpenPhotoUpload()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-bold text-white hover:bg-brand-800"
              >
                <Camera className="h-4 w-4" />
                上傳第一張 {dayFolder} 照片
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                {dayPhotos.slice(0, visiblePhotoCount).map((photo, idx) => {
                  const linkedTitle = photo.itineraryId
                    ? itineraryTitleMap.get(photo.itineraryId)
                    : undefined;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-ink-200 bg-ink-100 text-left shadow-xs"
                    >
                      <img
                        src={getPhotoDisplayUrl(photo, 'grid')}
                        alt={photo.caption || photo.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      {linkedTitle && (
                        <span className="absolute left-2 top-2 inline-flex max-w-[85%] items-center gap-1 truncate rounded-full bg-ink-900/75 px-2 py-0.5 text-[10px] font-semibold text-brand-200">
                          <MapPin className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">{linkedTitle}</span>
                        </span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2.5">
                        <p className="truncate text-[11px] font-medium text-white">
                          {photo.caption || photo.name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {dayPhotos.length > visiblePhotoCount && (
                <button
                  type="button"
                  onClick={() =>
                    setVisiblePhotoCount((prev) => prev + PHOTOS_PER_PAGE)
                  }
                  className="w-full rounded-xl border border-ink-200 bg-white py-2.5 text-xs font-bold text-brand-800 shadow-xs hover:bg-brand-50"
                >
                  載入更多照片（還有 {dayPhotos.length - visiblePhotoCount} 張）
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {lightboxIndex !== null && dayPhotos.length > 0 && (
        <PhotoLightboxModal
          photos={dayPhotos}
          initialIndex={lightboxIndex}
          getLinkedTitle={(id) => (id ? itineraryTitleMap.get(id) : undefined)}
          onClose={() => setLightboxIndex(null)}
          onDelete={onDeletePhoto}
        />
      )}
    </div>
  );
}
