import { useMemo, useState } from 'react';
import { BedDouble, Maximize2, Pencil, Plus, Square, Volume2, X } from 'lucide-react';
import type { AccommodationItem, NoteItem, TripItem } from '../types/travel';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { useSpeech } from '../hooks/useSpeech';
import { DriverCardModal } from './DriverCardModal';
import { NoteFormModal, PHRASE_CATEGORIES, type NoteDraft } from './NoteFormModal';

interface PhraseCardsProps {
  activeTrip: TripItem;
  phrases: NoteItem[];
  accommodations: AccommodationItem[];
  onCreate: (draft: NoteDraft) => Promise<void>;
  onUpdate: (item: NoteItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUploadImage: (file: File) => Promise<string>;
}

/** 會話卡分類郵戳的顏色，和行程卡片右上角的分類郵戳同一種樣式 */
const PHRASE_STAMP_COLORS: Record<string, string> = {
  餐廳: 'text-retro-red',
  交通: 'text-brand-600',
  購物: 'text-yellow-600',
  住宿: 'text-amber-700',
  緊急: 'text-rose-600',
  其他: 'text-ink-500',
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

/** 喇叭按鈕外圈的朗讀進度環 */
function ProgressRing({ progress }: { progress: number }) {
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden
      className="pointer-events-none absolute -inset-[7px] h-[calc(100%+14px)] w-[calc(100%+14px)] -rotate-90"
    >
      <circle cx="20" cy="20" r={radius} fill="none" strokeWidth="3" className="stroke-brand-100" />
      <circle
        cx="20"
        cy="20"
        r={radius}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - progress)}
        className="stroke-brand-600"
      />
    </svg>
  );
}

/** 大字模式依句子長短調整字級，盡量一個畫面放得下 */
function bigTextClass(text: string): string {
  if (text.length <= 8) return 'text-6xl';
  if (text.length <= 16) return 'text-5xl';
  if (text.length <= 30) return 'text-4xl';
  return 'text-3xl';
}

/** 會話卡：最上面是住宿地址（給司機看），下面是自己存的句子 */
export function PhraseCards({
  activeTrip,
  phrases,
  accommodations,
  onCreate,
  onUpdate,
  onDelete,
  onUploadImage,
}: PhraseCardsProps) {
  const [savedFilter, setFilter] = useRememberedTab<string>(
    'phrase_filter',
    ['全部', ...PHRASE_CATEGORIES],
    '全部'
  );
  const [formState, setFormState] = useState<{ editing: NoteItem | null } | null>(null);
  const [bigPhrase, setBigPhrase] = useState<NoteItem | null>(null);
  const [driverCard, setDriverCard] = useState<AccommodationItem | null>(null);

  const speechLang = SPEECH_LANG[activeTrip.country_code?.toLowerCase() ?? ''];
  // 韓文要在空格處換行，不要把一個詞拆兩半（日文、中文沒空格，維持逐字換行）
  const wordBreak = speechLang === 'ko-KR' ? 'break-keep' : '';
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const speech = useSpeech();

  const sorted = useMemo(
    () => [...phrases].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [phrases]
  );

  const categories = useMemo(() => {
    const used = new Set(sorted.map((p) => p.category || '其他'));
    return PHRASE_CATEGORIES.filter((c) => used.has(c));
  }, [sorted]);

  // 記住的分類目前沒有句子（例如句子還沒載入或被刪光）就先顯示全部，但不覆蓋記住的值
  const filter = categories.includes(savedFilter as never) ? savedFilter : '全部';

  const stays = accommodations.filter((a) => a.local_address);
  // 住宿卡片只在「全部」裡出現
  const showStays = stays.length > 0 && filter === '全部';
  const visible =
    filter === '全部' ? sorted : sorted.filter((p) => (p.category || '其他') === filter);

  const handleSave = async (draft: NoteDraft) => {
    if (formState?.editing) {
      await onUpdate({ ...formState.editing, ...draft });
    } else {
      await onCreate({ ...draft, owner: '' });
    }
  };


  return (
    <div className="space-y-3">
      {categories.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {['全部', ...categories].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(c)}
              aria-pressed={filter === c}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-bold ${
                filter === c
                  ? 'border-ink-900 bg-ink-900 text-ink-50'
                  : 'border-ink-300 bg-white text-ink-600'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      )}

      {showStays &&
        stays.map((acc) => (
          <article
            key={acc.id}
            className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="inline-flex min-w-0 items-center gap-1 text-xs font-bold text-amber-800">
                <BedDouble className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{acc.hotel_name}</span>
              </p>
              <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-1.5">
                {/* 和句子卡一樣在右上角蓋分類郵戳 */}
                <span className={`retro-stamp text-[11px] ${PHRASE_STAMP_COLORS['住宿']}`}>住宿</span>
              </div>
            </div>
            <p lang={speechLang} className={`mt-1 text-lg font-black leading-snug text-ink-950 ${wordBreak}`}>
              {acc.local_address}
            </p>
            <div className="mt-2 flex items-center justify-end gap-1.5">
              {canSpeak && (
                <button
                  type="button"
                  onClick={() => speech.toggle(`stay-${acc.id}`, acc.local_address, speechLang)}
                  className="relative rounded-full border-2 border-ink-900 p-1.5 text-ink-900 hover:bg-amber-100"
                  aria-label={
                    speech.speakingKey === `stay-${acc.id}`
                      ? `停止朗讀地址：${acc.hotel_name}`
                      : `唸出地址：${acc.hotel_name}`
                  }
                >
                  {speech.speakingKey === `stay-${acc.id}` ? (
                    <>
                      <Square className="h-4 w-4 fill-current" />
                      <ProgressRing progress={speech.progress} />
                    </>
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDriverCard(acc)}
                className="inline-flex items-center gap-1 rounded-full border-2 border-ink-900 bg-amber-400 px-3 py-1 text-xs font-black text-ink-950 hover:bg-amber-300"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                給司機看
              </button>
            </div>
          </article>
        ))}

      {visible.length === 0 && !showStays && (
        <p className="rounded-2xl bg-white/60 px-4 py-6 text-center text-xs text-ink-500">
          把常用句子或單字存起來，到時候點放大直接拿給當地人看。
        </p>
      )}

      {visible.map((p) => (
        <article key={p.id} className="rounded-2xl border bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 text-xs text-ink-500">{p.title || '　'}</p>
            <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-1.5">
              {/* 分類郵戳貼在右上角，一眼看出是哪一類 */}
              <span
                className={`retro-stamp text-[11px] ${
                  PHRASE_STAMP_COLORS[p.category || '其他'] ?? PHRASE_STAMP_COLORS['其他']
                }`}
              >
                {p.category || '其他'}
              </span>
              <button
                type="button"
                onClick={() => setFormState({ editing: p })}
                className="rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                aria-label={`編輯 ${p.local_text}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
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
                  onClick={() => speech.toggle(p.id, p.local_text, speechLang)}
                  className="relative rounded-full border-2 border-ink-900 p-1.5 text-ink-900 hover:bg-ink-100"
                  aria-label={
                    speech.speakingKey === p.id ? `停止朗讀：${p.local_text}` : `唸出來：${p.local_text}`
                  }
                >
                  {speech.speakingKey === p.id ? (
                    <>
                      <Square className="h-4 w-4 fill-current" />
                      <ProgressRing progress={speech.progress} />
                    </>
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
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

      <button
        type="button"
        onClick={() => setFormState({ editing: null })}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-300 py-3 text-xs font-bold text-ink-700 hover:bg-ink-100"
      >
        <Plus className="h-4 w-4" />
        新增句子或單字
      </button>

      {/* 大字模式：拿給當地人看 */}
      {bigPhrase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="大字會話卡"
          onClick={() => {
            speech.stop();
            setBigPhrase(null);
          }}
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
                speech.toggle(`big-${bigPhrase.id}`, bigPhrase.local_text, speechLang);
              }}
              className="relative mx-6 mb-[max(1.5rem,env(safe-area-inset-bottom))] inline-flex items-center justify-center gap-2 overflow-hidden rounded-full border-2 border-ink-900 bg-brand-700 py-3.5 text-base font-black text-white shadow-xs"
            >
              {/* 朗讀進度：深色由左往右填滿 */}
              {speech.speakingKey === `big-${bigPhrase.id}` && (
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-brand-900"
                  style={{ width: `${speech.progress * 100}%` }}
                />
              )}
              <span className="relative inline-flex items-center gap-2">
                {speech.speakingKey === `big-${bigPhrase.id}` ? (
                  <>
                    <Square className="h-5 w-5 fill-current" />
                    停止
                  </>
                ) : (
                  <>
                    <Volume2 className="h-5 w-5" />
                    唸出來
                  </>
                )}
              </span>
            </button>
          )}
        </div>
      )}

      {driverCard && (
        <DriverCardModal
          accommodation={driverCard}
          countryCode={activeTrip.country_code}
          onClose={() => setDriverCard(null)}
        />
      )}

      {formState && (
        <NoteFormModal
          kind="phrase"
          editing={formState.editing}
          // 正在看某個分類時，新增的句子直接放進那個分類
          defaultCategory={
            PHRASE_CATEGORIES.includes(filter as never) ? filter : undefined
          }
          defaultCurrency={activeTrip.default_currency || 'TWD'}
          onClose={() => setFormState(null)}
          onSave={handleSave}
          onDelete={formState.editing ? () => void onDelete(formState.editing!.id) : undefined}
          onUploadImage={onUploadImage}
        />
      )}
    </div>
  );
}
