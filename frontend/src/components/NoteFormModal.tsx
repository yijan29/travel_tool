import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import type { NoteItem, NoteType, PhraseCategory } from '../types/travel';

export const PHRASE_CATEGORIES: PhraseCategory[] = ['餐廳', '交通', '購物', '住宿', '緊急', '其他'];

export type NoteDraft = Omit<NoteItem, 'id' | 'trip_id' | 'created_at'>;

const MODAL_TITLES: Record<NoteType, [string, string]> = {
  phrase: ['新增句子或單字', '編輯句子'],
  image: ['新增圖片', '編輯圖片'],
  link: ['新增文章', '編輯文章'],
  shopping: ['新增想買的', '編輯想買的'],
};

interface NoteFormModalProps {
  type: NoteType;
  /** 編輯時帶入原本的項目；新增時為 null */
  editing: NoteItem | null;
  defaultCurrency: string;
  onClose: () => void;
  onSave: (draft: NoteDraft) => Promise<void> | void;
  onDelete?: () => void;
  onUploadImage: (file: File) => Promise<string>;
}

const inputClass =
  'w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none';

function emptyDraft(type: NoteType, currency: string): NoteDraft {
  return {
    type,
    title: '',
    local_text: '',
    pronunciation: '',
    category: type === 'phrase' ? '其他' : '',
    url: '',
    image_url: '',
    note: '',
    place: '',
    price: 0,
    currency: type === 'shopping' ? currency : '',
    is_done: false,
    owner: '',
  };
}

/** 有沒有帶 http(s)，沒有就幫忙補 https:// */
function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function NoteFormModal({
  type,
  editing,
  defaultCurrency,
  onClose,
  onSave,
  onDelete,
  onUploadImage,
}: NoteFormModalProps) {
  const [draft, setDraft] = useState<NoteDraft>(() => {
    if (!editing) return emptyDraft(type, defaultCurrency);
    const { id: _id, trip_id: _trip, created_at: _created, ...rest } = editing;
    return rest;
  });
  const [priceText, setPriceText] = useState(editing?.price ? String(editing.price) : '');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      set('image_url', await onUploadImage(file));
    } catch (err) {
      setError(`圖片上傳失敗：${err instanceof Error ? err.message : '請稍後再試'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: NoteDraft = {
      ...draft,
      title: draft.title.trim(),
      local_text: draft.local_text.trim(),
      pronunciation: draft.pronunciation.trim(),
      note: draft.note.trim(),
      place: draft.place.trim(),
      url: normalizeUrl(draft.url),
      image_url: draft.image_url.trim(),
      price: Number(priceText) > 0 ? Number(priceText) : 0,
    };
    if (type === 'phrase' && !next.local_text) return setError('請填當地語言的句子');
    if (type === 'image' && !next.image_url) return setError('請上傳圖片或貼上圖片網址');
    if (type === 'link' && !next.url) return setError('請貼上文章網址');
    if (type === 'shopping' && !next.title) return setError('請填品項名稱');
    if (type === 'link' && !next.title) {
      try {
        next.title = new URL(next.url).hostname.replace(/^www\./, '');
      } catch {
        return setError('網址格式不正確');
      }
    }
    await onSave(next);
    onClose();
  };

  // 圖片欄：上傳或貼網址，有圖就顯示預覽
  const imageField = (label: string) => (
    <div className="space-y-2">
      <p className="text-xs font-bold text-ink-500">{label}</p>
      {draft.image_url ? (
        <div className="relative overflow-hidden rounded-xl border border-ink-200 bg-ink-100">
          <img src={draft.image_url} alt="" className="max-h-48 w-full object-contain" />
          <button
            type="button"
            onClick={() => set('image_url', '')}
            className="absolute right-2 top-2 rounded-full bg-ink-950/70 p-1.5 text-white"
            aria-label="移除圖片"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-300 py-4 text-xs font-bold text-ink-600 hover:bg-ink-50"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ImagePlus className="h-4 w-4" />
          )}
          {uploading ? '上傳中…' : '從手機選圖片或截圖'}
        </button>
      )}
      {!draft.image_url && (
        <input
          type="url"
          inputMode="url"
          value={draft.image_url}
          onChange={(e) => set('image_url', e.target.value)}
          placeholder="或貼上圖片網址"
          className={inputClass}
        />
      )}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePickImage} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink-900">{MODAL_TITLES[type][editing ? 1 : 0]}</h3>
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
          {type === 'phrase' && (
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

          {type === 'image' && (
            <>
              {imageField('圖片 *')}
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="說明（例：地鐵路線圖）"
                className={inputClass}
              />
            </>
          )}

          {type === 'link' && (
            <>
              <input
                type="url"
                inputMode="url"
                value={draft.url}
                onChange={(e) => set('url', e.target.value)}
                placeholder="文章網址 *"
                className={inputClass}
              />
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="標題（不填就顯示網站名稱）"
                className={inputClass}
              />
              <textarea
                value={draft.note}
                onChange={(e) => set('note', e.target.value)}
                placeholder="自己的說明（例：這篇有寫怎麼走比較不累）"
                rows={2}
                className={inputClass}
              />
              {imageField('封面圖（選填）')}
            </>
          )}

          {type === 'shopping' && (
            <>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="品項名稱 *（例：Round Lab 防曬乳）"
                className={inputClass}
              />
              <input
                type="text"
                value={draft.place}
                onChange={(e) => set('place', e.target.value)}
                placeholder="在哪裡買（例：Olive Young 西面店）"
                className={inputClass}
              />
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
                <div className="flex items-center justify-center rounded-xl border border-ink-200 bg-ink-50 font-bold text-ink-700">
                  {draft.currency || defaultCurrency}
                </div>
              </div>
              <input
                type="text"
                value={draft.note}
                onChange={(e) => set('note', e.target.value)}
                placeholder="備註（選填，例：幫媽媽買兩瓶）"
                className={inputClass}
              />
              {imageField('圖片（選填）')}
            </>
          )}

          {error && <p className="text-xs font-bold text-retro-red">{error}</p>}

          <div className="flex gap-2 pt-1">
            {editing && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('確定從手帳刪除這一項？')) {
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
              disabled={uploading}
              className="flex-1 rounded-xl bg-brand-700 py-2.5 font-bold text-white shadow-xs hover:bg-brand-800 disabled:opacity-60"
            >
              儲存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
