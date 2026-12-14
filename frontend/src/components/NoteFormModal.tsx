import { useState } from 'react';
import { MapPin, Trash2, X } from 'lucide-react';
import type { NoteItem, PhraseCategory, ShoppingPriority } from '../types/travel';
import { ImagePickerField } from './ImageAttachments';
import { normalizeUrl, splitLinks } from '../utils/links';
import { currencyName } from '../utils/currency';

export const PHRASE_CATEGORIES: PhraseCategory[] = ['餐廳', '交通', '購物', '住宿', '緊急', '其他'];
export const SHOPPING_PRIORITIES: ShoppingPriority[] = ['必買', '有看到再買'];

/** 購物清單的標籤和顏色；一項只貼一個，可以不貼 */
export const SHOPPING_TAGS: { tag: string; className: string }[] = [
  { tag: '伴手禮', className: 'bg-amber-100 text-amber-800' },
  { tag: '零食', className: 'bg-orange-100 text-orange-800' },
  { tag: '美妝', className: 'bg-pink-100 text-pink-800' },
  { tag: '保養品', className: 'bg-violet-100 text-violet-800' },
  { tag: '藥品', className: 'bg-emerald-100 text-emerald-800' },
  { tag: '服飾', className: 'bg-sky-100 text-sky-800' },
  { tag: '3C', className: 'bg-slate-200 text-slate-800' },
  { tag: '其他', className: 'bg-ink-100 text-ink-700' },
];

export function shoppingTagClass(tag: string): string {
  return SHOPPING_TAGS.find((t) => t.tag === tag)?.className ?? 'bg-ink-100 text-ink-700';
}

/** 備忘錄一則、購物清單最多幾張圖 */
export const NOTE_MAX_IMAGES = 5;

export type NoteDraft = Omit<NoteItem, 'id' | 'trip_id' | 'created_at'>;

/** 表單只分三種；舊的 image／link 編輯時當成 entry */
export type NoteFormKind = 'phrase' | 'entry' | 'shopping';

const MODAL_TITLES: Record<NoteFormKind, [string, string]> = {
  phrase: ['新增句子或單字', '編輯句子'],
  entry: ['新增備忘錄', '編輯備忘錄'],
  shopping: ['新增購物清單', '編輯購物清單'],
};

interface NoteFormModalProps {
  kind: NoteFormKind;
  /** 編輯時帶入原本的項目；新增時為 null */
  editing: NoteItem | null;
  defaultCurrency: string;
  /** 購物清單：旅程的匯率（1 外幣 = ? 台幣），用來換算大約台幣 */
  exchangeRate?: number;
  /** 購物清單：已經用過的地點，給輸入框下拉建議 */
  placeSuggestions?: string[];
  /** 購物清單：在某個地點底下按新增時，預先帶入地點 */
  defaultPlace?: string;
  /** 會話卡：新增時預先選好的分類（目前篩選的那一類） */
  defaultCategory?: string;
  onClose: () => void;
  onSave: (draft: NoteDraft) => Promise<void> | void;
  onDelete?: () => void;
  onUploadImage: (file: File) => Promise<string>;
}

const inputClass =
  'w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none';

/** 舊資料只有 image_url，一律併進 images */
export function noteImages(item: Pick<NoteItem, 'images' | 'image_url'>): string[] {
  const list = [...(item.images ?? [])];
  if (item.image_url && !list.includes(item.image_url)) list.unshift(item.image_url);
  return list;
}

/** url 欄可放多個連結，一行一個 */
export function noteLinks(url: string): string[] {
  return splitLinks(url);
}

function emptyDraft(
  kind: NoteFormKind,
  currency: string,
  place: string,
  phraseCategory = '其他'
): NoteDraft {
  return {
    type: kind,
    title: '',
    local_text: '',
    pronunciation: '',
    category: kind === 'phrase' ? phraseCategory : kind === 'shopping' ? '必買' : '',
    url: '',
    image_url: '',
    images: [],
    note: '',
    place,
    price: 0,
    currency: kind === 'shopping' ? currency : '',
    is_done: false,
    owner: '',
    tag: '',
  };
}

export function NoteFormModal({
  kind,
  editing,
  defaultCurrency,
  exchangeRate = 0,
  placeSuggestions = [],
  defaultPlace = '',
  defaultCategory,
  onClose,
  onSave,
  onDelete,
  onUploadImage,
}: NoteFormModalProps) {
  const [draft, setDraft] = useState<NoteDraft>(() => {
    if (!editing) return emptyDraft(kind, defaultCurrency, defaultPlace, defaultCategory);
    const { id: _id, trip_id: _trip, created_at: _created, ...rest } = editing;
    // 舊版的單張圖片併進多張圖片，存檔後就只用 images
    return {
      ...rest,
      type: kind,
      images: noteImages(editing),
      image_url: '',
      category:
        kind === 'shopping' && !SHOPPING_PRIORITIES.includes(rest.category as ShoppingPriority)
          ? '必買'
          : rest.category,
    };
  });
  const [linksText, setLinksText] = useState(() => noteLinks(editing?.url ?? '').join('\n'));
  const [priceText, setPriceText] = useState(editing?.price ? String(editing.price) : '');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading || submitting) return;
    const links = noteLinks(linksText).map(normalizeUrl);
    const next: NoteDraft = {
      ...draft,
      title: draft.title.trim(),
      local_text: draft.local_text.trim(),
      pronunciation: draft.pronunciation.trim(),
      note: draft.note.trim(),
      place: draft.place.trim(),
      url: kind === 'entry' || kind === 'shopping' ? links.join('\n') : draft.url,
      price: Number(priceText) > 0 ? Number(priceText) : 0,
    };
    if (kind === 'phrase' && !next.local_text) return setError('請填當地語言的句子');
    if (kind === 'shopping' && !next.title) return setError('請填品項名稱');
    if (
      kind === 'entry' &&
      !next.title &&
      !next.note &&
      links.length === 0 &&
      (next.images ?? []).length === 0
    ) {
      return setError('至少放一張圖片、一個連結或寫點備註');
    }
    setSubmitting(true);
    try {
      await onSave(next);
    } finally {
      setSubmitting(false);
    }
    onClose();
  };

  const placeListId = 'note-place-suggestions';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink-900">{MODAL_TITLES[kind][editing ? 1 : 0]}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          {kind === 'phrase' && (
            <>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="中文意思（例：這個多少錢？）"
                className={inputClass}
              />
              <textarea
                value={draft.local_text}
                onChange={(e) => set('local_text', e.target.value)}
                placeholder="當地語言（例：이거 얼마예요?）*"
                rows={2}
                className={`${inputClass} text-base`}
              />
              <input
                type="text"
                value={draft.pronunciation}
                onChange={(e) => set('pronunciation', e.target.value)}
                placeholder="讀音（選填，例：i-geo eol-ma-ye-yo）"
                className={inputClass}
              />
              <div className="flex flex-wrap gap-1.5">
                {PHRASE_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => set('category', c)}
                    aria-pressed={draft.category === c}
                    className={`rounded-full border-2 px-3 py-1 text-xs font-bold ${
                      draft.category === c
                        ? 'border-ink-900 bg-ink-900 text-ink-50'
                        : 'border-ink-300 text-ink-600'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </>
          )}

          {kind === 'entry' && (
            <>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="標題（例：甘川洞散步路線）"
                className={inputClass}
              />
              <ImagePickerField
                label={`圖片（最多 ${NOTE_MAX_IMAGES} 張）`}
                images={draft.images ?? []}
                onChange={(next) => set('images', next)}
                onUpload={onUploadImage}
                onUploadingChange={setUploading}
                max={NOTE_MAX_IMAGES}
              />
              <textarea
                value={linksText}
                onChange={(e) => setLinksText(e.target.value)}
                placeholder="連結（一行一個，例：攻略文章、IG 貼文）"
                rows={2}
                inputMode="url"
                className={inputClass}
              />
              <textarea
                value={draft.note}
                onChange={(e) => set('note', e.target.value)}
                placeholder="備註（例：從下面坐小巴上去再走下來比較不累）"
                rows={3}
                className={inputClass}
              />
              <label className="flex items-center gap-2 rounded-xl border border-ink-200 px-3.5 focus-within:border-brand-600">
                <MapPin className="h-4 w-4 shrink-0 text-ink-400" />
                <input
                  type="text"
                  value={draft.place}
                  onChange={(e) => set('place', e.target.value)}
                  placeholder="標記地點（例：甘川洞文化村）"
                  className="min-w-0 flex-1 py-2.5 focus:outline-none"
                />
              </label>
            </>
          )}

          {kind === 'shopping' && (
            <>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="品項名稱 *（例：Round Lab 防曬乳）"
                className={inputClass}
              />
              <label className="flex items-center gap-2 rounded-xl border border-ink-200 px-3.5 focus-within:border-brand-600">
                <MapPin className="h-4 w-4 shrink-0 text-ink-400" />
                <input
                  type="text"
                  list={placeListId}
                  value={draft.place}
                  onChange={(e) => set('place', e.target.value)}
                  placeholder="在哪裡買（例：Olive Young 西面店）"
                  className="min-w-0 flex-1 py-2.5 focus:outline-none"
                />
              </label>
              <datalist id={placeListId}>
                {placeSuggestions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              <div
                role="radiogroup"
                aria-label="優先度"
                className="grid grid-cols-2 rounded-xl bg-ink-100 p-1 text-xs font-bold"
              >
                {SHOPPING_PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={draft.category === p}
                    onClick={() => set('category', p)}
                    className={`rounded-lg py-2 transition ${
                      draft.category === p
                        ? p === '必買'
                          ? 'bg-retro-red text-white shadow-xs'
                          : 'bg-white text-ink-900 shadow-xs'
                        : 'text-ink-500'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <div role="radiogroup" aria-label="標籤" className="flex flex-wrap gap-1.5">
                {SHOPPING_TAGS.map(({ tag, className }) => {
                  const on = (draft.tag ?? '') === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      // 再點一次取消標籤
                      onClick={() => set('tag', on ? '' : tag)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                        on ? `${className} ring-2 ring-ink-900` : 'border border-ink-200 text-ink-500'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  placeholder="大概價格"
                  className={`${inputClass} col-span-2 font-mono`}
                />
                {/* 幣別：當地幣和台幣可以切換（旅程本來就用台幣時只有台幣） */}
                {defaultCurrency === 'TWD' ? (
                  <div className="flex items-center justify-center rounded-xl border border-ink-200 bg-ink-50 font-bold text-ink-700">
                    TWD
                  </div>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label="價格幣別"
                    className="grid grid-cols-2 rounded-xl border border-ink-200 bg-ink-50 p-0.5 text-xs font-bold"
                  >
                    {[defaultCurrency, 'TWD'].map((code) => {
                      const on = (draft.currency || defaultCurrency) === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => set('currency', code)}
                          className={`rounded-lg transition ${
                            on ? 'bg-brand-700 text-white shadow-xs' : 'text-ink-500 hover:text-ink-800'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              {(() => {
                const cur = draft.currency || defaultCurrency;
                const amount = Number(priceText);
                if (!(amount > 0) || defaultCurrency === 'TWD') return null;
                const rateOk = exchangeRate > 0;
                let text = '旅程還沒設定匯率，無法換算';
                if (rateOk && cur === 'TWD') {
                  text = `≈ ${Math.round(amount / exchangeRate).toLocaleString()} ${currencyName(defaultCurrency)}`;
                } else if (rateOk && cur === defaultCurrency) {
                  text = `≈ NT$ ${Math.round(amount * exchangeRate).toLocaleString()}`;
                } else if (cur !== defaultCurrency && cur !== 'TWD') {
                  return null;
                }
                return (
                  <p className="-mt-1 px-1 font-mono text-xs font-bold text-brand-700" aria-live="polite">
                    {text}
                  </p>
                );
              })()}
              <input
                type="text"
                value={draft.note}
                onChange={(e) => set('note', e.target.value)}
                placeholder="備註（選填，例：幫媽媽買兩瓶）"
                className={inputClass}
              />
              <textarea
                value={linksText}
                onChange={(e) => setLinksText(e.target.value)}
                placeholder="連結（選填，一行一個，例：商品頁、開箱文）"
                aria-label="連結"
                rows={2}
                inputMode="url"
                className={inputClass}
              />
              <ImagePickerField
                label={`圖片（最多 ${NOTE_MAX_IMAGES} 張）`}
                images={draft.images ?? []}
                onChange={(next) => set('images', next)}
                onUpload={onUploadImage}
                onUploadingChange={setUploading}
                max={NOTE_MAX_IMAGES}
              />
            </>
          )}

          {error && <p className="text-xs font-bold text-retro-red">{error}</p>}

          <div className="flex gap-2 pt-1">
            {editing && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('確定刪除這一項？')) {
                    onDelete();
                    onClose();
                  }
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 px-3 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                刪除
              </button>
            )}
            <button
              type="submit"
              disabled={uploading || submitting}
              className="flex-1 rounded-xl bg-brand-700 py-2.5 font-bold text-white shadow-xs hover:bg-brand-800 disabled:opacity-60"
            >
              {uploading ? '圖片上傳中…' : submitting ? '儲存中…' : '儲存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
