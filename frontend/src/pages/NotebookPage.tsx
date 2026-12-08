import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Languages,
  Link as LinkIcon,
  MapPin,
  Maximize2,
  Pencil,
  Plus,
  ShoppingBag,
  Square,
  UserRound,
  Volume2,
  X,
} from 'lucide-react';
import { NoteFormModal, PHRASE_CATEGORIES, type NoteDraft } from '../components/NoteFormModal';
import type { NoteItem, NoteType, TripItem } from '../types/travel';
import { sizedImageUrl } from '../utils/photoUrl';
import { parseNames } from '../utils/split';

/** 這支手機上次選的「我是誰」，每趟旅程各記一份 */
const ownerStorageKey = (tripId: string) => `travel-notebook-owner:${tripId}`;

function loadOwner(tripId: string): string {
  try {
    return localStorage.getItem(ownerStorageKey(tripId)) ?? '';
  } catch {
    return '';
  }
}

interface NotebookPageProps {
  activeTrip: TripItem;
  notes: NoteItem[];
  onCreate: (draft: NoteDraft) => Promise<void>;
  onUpdate: (item: NoteItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUploadImage: (file: File) => Promise<string>;
}

const SUB_TABS: { key: NoteType; label: string; icon: typeof Languages }[] = [
  { key: 'phrase', label: '會話卡', icon: Languages },
  { key: 'image', label: '圖片', icon: ImageIcon },
  { key: 'link', label: '文章', icon: FileText },
  { key: 'shopping', label: '想買的', icon: ShoppingBag },
];

const ADD_LABELS: Record<NoteType, string> = {
  phrase: '新增句子或單字',
  image: '新增圖片',
  link: '貼上文章網址',
  shopping: '新增想買的東西',
};

/** 旅程國家 → 語音朗讀用的語言代碼 */
const SPEECH_LANG: Record<string, string> = {
  kr: 'ko-KR',
  jp: 'ja-JP',
  th: 'th-TH',
  vn: 'vi-VN',
  cn: 'zh-CN',
  hk: 'zh-HK',
  tw: 'zh-TW',
  us: 'en-US',
  gb: 'en-GB',
  au: 'en-AU',
  sg: 'en-SG',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  it: 'it-IT',
  id: 'id-ID',
  my: 'ms-MY',
  ph: 'fil-PH',
};

function speak(text: string, lang: string | undefined) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  if (lang) utter.lang = lang;
  utter.rate = 0.85;
  window.speechSynthesis.speak(utter);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function mapsSearchUrl(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

/** 大字模式依句子長短調整字級，盡量一個畫面放得下 */
function bigTextClass(text: string): string {
  if (text.length <= 8) return 'text-6xl';
  if (text.length <= 16) return 'text-5xl';
  if (text.length <= 30) return 'text-4xl';
  return 'text-3xl';
}

export function NotebookPage({
  activeTrip,
  notes,
  onCreate,
  onUpdate,
  onDelete,
  onUploadImage,
}: NotebookPageProps) {
  const [subTab, setSubTab] = useState<NoteType>('phrase');
  const [owner, setOwnerState] = useState(() => loadOwner(activeTrip.id));
  useEffect(() => setOwnerState(loadOwner(activeTrip.id)), [activeTrip.id]);
  const setOwner = (name: string) => {
    setOwnerState(name);
    try {
      localStorage.setItem(ownerStorageKey(activeTrip.id), name);
    } catch {
      // 無痕模式寫不進去也沒關係，只是下次要重選
    }
  };

  // 下拉選單：大家共用＋旅伴名單；已被移出名單但還有手帳的人也列出來，才看得到舊資料
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const ownerOptions = useMemo(() => {
    const extra = notes.map((n) => n.owner).filter((o) => o && !members.includes(o));
    return ['', ...members, ...Array.from(new Set(extra))];
  }, [members, notes]);
  const hasOwners = ownerOptions.length > 1;
  const currentOwner = ownerOptions.includes(owner) ? owner : '';
  const ownerLabel = (name: string) => name || '大家共用';
  const visibleNotes = hasOwners
    ? notes.filter((n) => (n.owner || '') === currentOwner)
    : notes;
  const [phraseFilter, setPhraseFilter] = useState<string>('全部');
  const [formState, setFormState] = useState<{ type: NoteType; editing: NoteItem | null } | null>(
    null
  );
  const [bigPhrase, setBigPhrase] = useState<NoteItem | null>(null);
  const [viewImage, setViewImage] = useState<NoteItem | null>(null);

  const speechLang = SPEECH_LANG[activeTrip.country_code?.toLowerCase() ?? ''];
  // 韓文要在空格處換行，不要把一個詞拆兩半（日文、中文沒空格，維持逐字換行）
  const wordBreak = speechLang === 'ko-KR' ? 'break-keep' : '';
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const currency = activeTrip.default_currency || 'TWD';
  const rate = activeTrip.default_exchange_rate || 0;

  const byType = useMemo(() => {
    const groups: Record<NoteType, NoteItem[]> = { phrase: [], image: [], link: [], shopping: [] };
    [...visibleNotes]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .forEach((n) => groups[n.type]?.push(n));
    return groups;
  }, [visibleNotes]);

  const phraseCategories = useMemo(() => {
    const used = new Set(byType.phrase.map((p) => p.category || '其他'));
    return PHRASE_CATEGORIES.filter((c) => used.has(c));
  }, [byType.phrase]);

  useEffect(() => {
    if (phraseFilter !== '全部' && !phraseCategories.includes(phraseFilter as never)) {
      setPhraseFilter('全部');
    }
  }, [phraseCategories, phraseFilter]);

  const visiblePhrases =
    phraseFilter === '全部'
      ? byType.phrase
      : byType.phrase.filter((p) => (p.category || '其他') === phraseFilter);

  // 想買的：沒買的排前面，已買的放最後
  const shopping = [...byType.shopping].sort((a, b) => Number(a.is_done) - Number(b.is_done));
  const toBuy = shopping.filter((s) => !s.is_done);
  const toTwd = (item: NoteItem): number | null => {
    if (!item.price) return null;
    if (item.currency === 'TWD') return item.price;
    if (item.currency === currency && rate > 0) return item.price * rate;
    return null;
  };
  const toBuyTwd = toBuy.reduce((sum, s) => sum + (toTwd(s) ?? 0), 0);

  const openCreate = () => setFormState({ type: subTab, editing: null });
  const openEdit = (item: NoteItem) => setFormState({ type: item.type, editing: item });

  const handleSave = async (draft: NoteDraft) => {
    if (formState?.editing) {
      await onUpdate({ ...formState.editing, ...draft });
    } else {
      await onCreate({ ...draft, owner: hasOwners ? currentOwner : '' });
    }
  };

  const addButton = (
    <button
      type="button"
      onClick={openCreate}
      className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-300 py-3 text-xs font-bold text-ink-700 hover:bg-ink-100"
    >
      <Plus className="h-4 w-4" />
      {ADD_LABELS[subTab]}
    </button>
  );

  const emptyHint = (text: string) => (
    <p className="rounded-2xl bg-white/60 px-4 py-6 text-center text-xs text-ink-500">{text}</p>
  );

  return (
    <div className="space-y-4">
      {hasOwners && (
        <label className="flex items-center gap-2 rounded-2xl border bg-white px-4 py-2.5 shadow-xs">
          <UserRound className="h-4 w-4 shrink-0 text-ink-700" />
          <span className="shrink-0 text-xs font-bold text-ink-700">誰的手帳</span>
          <select
            value={currentOwner}
            onChange={(e) => setOwner(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
          >
            {ownerOptions.map((name) => (
              <option key={name || '__shared'} value={name}>
                {ownerLabel(name)}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Sub-tab switcher */}
      <div
        role="tablist"
        aria-label="手帳分類"
        className="grid grid-cols-4 rounded-2xl bg-ink-200/75 p-1 text-xs font-bold"
      >
        {SUB_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={subTab === key}
            onClick={() => setSubTab(key)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition ${
              subTab === key ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-600'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
            {byType[key].length > 0 && (
              <span className="sr-only">（{byType[key].length} 項）</span>
            )}
          </button>
        ))}
      </div>

      {/* 會話卡 */}
      {subTab === 'phrase' && (
        <div className="space-y-3">
          {phraseCategories.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {['全部', ...phraseCategories].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPhraseFilter(c)}
                  aria-pressed={phraseFilter === c}
                  className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-bold ${
                    phraseFilter === c
                      ? 'border-ink-900 bg-ink-900 text-ink-50'
                      : 'border-ink-300 bg-white text-ink-600'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {visiblePhrases.length === 0 &&
            emptyHint('把常用句子或單字存起來，到時候點放大直接拿給當地人看。')}
          {visiblePhrases.map((p) => (
            <article key={p.id} className="rounded-2xl border bg-white p-4 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-ink-500">{p.title || '　'}</p>
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="-mr-1 -mt-1 rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                  aria-label={`編輯 ${p.local_text}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
              <p lang={speechLang} className={`mt-0.5 text-xl font-black leading-snug text-ink-950 ${wordBreak}`}>
                {p.local_text}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-xs text-ink-600">{p.pronunciation}</p>
                <div className="flex shrink-0 gap-1.5">
                  {canSpeak && (
                    <button
                      type="button"
                      onClick={() => speak(p.local_text, speechLang)}
                      className="rounded-full border-2 border-ink-900 p-1.5 text-ink-900 hover:bg-ink-100"
                      aria-label={`唸出來：${p.local_text}`}
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBigPhrase(p)}
                    className="rounded-full border-2 border-brand-700 bg-brand-700 p-1.5 text-white hover:bg-brand-800"
                    aria-label={`放大給當地人看：${p.local_text}`}
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
          {addButton}
        </div>
      )}

      {/* 圖片 */}
      {subTab === 'image' && (
        <div className="space-y-3">
          {byType.image.length === 0 &&
            emptyHint('網路上看到別人分享的路線圖、菜單、攻略圖，截圖存在這裡。')}
          {byType.image.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5">
              {byType.image.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setViewImage(img)}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl border bg-ink-100 text-left shadow-xs"
                >
                  <img
                    src={sizedImageUrl(img.image_url, 'grid')}
                    alt={img.title || '手帳圖片'}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  {img.title && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2.5">
                      <p className="truncate text-[11px] font-medium text-white">{img.title}</p>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
          {addButton}
        </div>
      )}

      {/* 文章 */}
      {subTab === 'link' && (
        <div className="space-y-3">
          {byType.link.length === 0 &&
            emptyHint('找到好用的攻略文章，貼網址再寫一句重點，之後就不用到處翻。')}
          {byType.link.map((l) => (
            <article key={l.id} className="flex gap-3 rounded-2xl border bg-white p-3 shadow-xs">
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand-100 text-brand-700"
                aria-hidden="true"
                tabIndex={-1}
              >
                {l.image_url ? (
                  <img src={sizedImageUrl(l.image_url, 'mini')} alt="" className="h-full w-full object-cover" />
                ) : (
                  <LinkIcon className="h-6 w-6" />
                )}
              </a>
              <div className="min-w-0 flex-1">
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-1 text-sm font-bold leading-snug text-ink-950 hover:text-brand-700"
                >
                  {l.title}
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                </a>
                <p className="truncate text-[11px] text-brand-600">{hostOf(l.url)}</p>
                {l.note && <p className="mt-1 text-xs leading-relaxed text-ink-700">{l.note}</p>}
              </div>
              <button
                type="button"
                onClick={() => openEdit(l)}
                className="self-start rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                aria-label={`編輯 ${l.title}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
          {addButton}
        </div>
      )}

      {/* 想買的 */}
      {subTab === 'shopping' && (
        <div className="space-y-3">
          {shopping.length > 0 && (
            <div className="flex items-center justify-between rounded-2xl border bg-white px-4 py-2.5 text-xs shadow-xs">
              <span className="font-bold text-ink-900">
                {toBuy.length > 0 ? `還沒買 ${toBuy.length} 項` : '全部買齊了'}
              </span>
              {toBuyTwd > 0 && (
                <span className="font-mono font-bold text-brand-700">
                  預估 ≈ NT$ {Math.round(toBuyTwd).toLocaleString()}
                </span>
              )}
            </div>
          )}
          {shopping.length === 0 &&
            emptyHint('把想買的東西、在哪裡買、大概多少錢記下來，逛街時打開對照。')}
          {shopping.map((s) => {
            const twd = toTwd(s);
            return (
              <article
                key={s.id}
                className={`flex items-center gap-3 rounded-2xl border bg-white p-3 shadow-xs ${
                  s.is_done ? 'opacity-60' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => openEdit(s)}
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100 text-ink-500"
                  aria-label={`編輯 ${s.title}`}
                >
                  {s.image_url ? (
                    <img src={sizedImageUrl(s.image_url, 'mini')} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ShoppingBag className="h-6 w-6" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    className={`block max-w-full truncate text-left text-sm font-bold text-ink-950 ${
                      s.is_done ? 'line-through decoration-retro-red decoration-2' : ''
                    }`}
                  >
                    {s.title}
                  </button>
                  {s.place && (
                    <a
                      href={mapsSearchUrl(s.place)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-0.5 truncate text-xs text-ink-700 hover:text-brand-700"
                    >
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{s.place}</span>
                    </a>
                  )}
                  {s.price > 0 && (
                    <p className="text-xs">
                      <span className="font-mono font-bold text-ink-900">
                        {s.currency} {s.price.toLocaleString()}
                      </span>
                      {twd !== null && s.currency !== 'TWD' && (
                        <span className="ml-1 font-mono text-ink-500">
                          ≈ NT$ {Math.round(twd).toLocaleString()}
                        </span>
                      )}
                    </p>
                  )}
                  {s.note && <p className="truncate text-[11px] text-ink-500">{s.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void onUpdate({ ...s, is_done: !s.is_done })}
                  aria-pressed={s.is_done}
                  aria-label={`${s.title}${s.is_done ? '已買' : '還沒買'}`}
                  className={`shrink-0 rounded-full border-2 p-1.5 ${
                    s.is_done
                      ? 'border-brand-700 bg-brand-700 text-white'
                      : 'border-ink-900 text-ink-900 hover:bg-ink-100'
                  }`}
                >
                  {s.is_done ? <Check className="h-4 w-4" strokeWidth={3} /> : <Square className="h-4 w-4 opacity-0" />}
                </button>
              </article>
            );
          })}
          {addButton}
        </div>
      )}

      {/* 大字模式：拿給當地人看 */}
      {bigPhrase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="大字會話卡"
          onClick={() => setBigPhrase(null)}
          className="fixed inset-0 z-50 flex flex-col bg-white"
        >
          <div className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] text-xs text-ink-500">
            <span>點畫面任何地方關閉</span>
            <X className="h-5 w-5" />
          </div>
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <p
              lang={speechLang}
              className={`font-black leading-tight text-ink-950 ${wordBreak} ${bigTextClass(bigPhrase.local_text)}`}
            >
              {bigPhrase.local_text}
            </p>
            {(bigPhrase.title || bigPhrase.pronunciation) && (
              <div className="mt-6 w-3/5 border-t-4 border-double border-ink-300 pt-4">
                {bigPhrase.title && <p className="text-lg text-ink-700">{bigPhrase.title}</p>}
                {bigPhrase.pronunciation && (
                  <p className="mt-1 text-sm text-ink-400">{bigPhrase.pronunciation}</p>
                )}
              </div>
            )}
          </div>
          {canSpeak && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speak(bigPhrase.local_text, speechLang);
              }}
              className="mx-6 mb-[max(1.5rem,env(safe-area-inset-bottom))] inline-flex items-center justify-center gap-2 rounded-full border-2 border-ink-900 bg-brand-700 py-3.5 text-base font-black text-white shadow-xs"
            >
              <Volume2 className="h-5 w-5" />
              唸出來
            </button>
          )}
        </div>
      )}

      {/* 圖片放大 */}
      {viewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={viewImage.title || '手帳圖片'}
          className="fixed inset-0 z-50 flex flex-col bg-ink-950/95"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] text-ink-50">
            <p className="min-w-0 truncate text-sm font-bold">{viewImage.title}</p>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={() => {
                  const target = viewImage;
                  setViewImage(null);
                  openEdit(target);
                }}
                className="rounded-full p-2 hover:bg-white/10"
                aria-label="編輯圖片"
              >
                <Pencil className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setViewImage(null)}
                className="rounded-full p-2 hover:bg-white/10"
                aria-label="關閉"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center p-3" onClick={() => setViewImage(null)}>
            <img
              src={sizedImageUrl(viewImage.image_url, 'full')}
              alt={viewImage.title || '手帳圖片'}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}

      {formState && (
        <NoteFormModal
          type={formState.type}
          editing={formState.editing}
          defaultCurrency={currency}
          onClose={() => setFormState(null)}
          onSave={handleSave}
          onDelete={formState.editing ? () => void onDelete(formState.editing!.id) : undefined}
          onUploadImage={onUploadImage}
        />
      )}
    </div>
  );
}
