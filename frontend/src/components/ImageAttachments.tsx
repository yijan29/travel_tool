import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { sizedImageUrl } from '../utils/photoUrl';

/**
 * 表單用的圖片欄：可一次選多張，逐張壓縮上傳，縮圖右上角 ✕ 移除。
 * 住宿與行程的參考圖共用。
 */
export function ImagePickerField({
  label,
  images,
  onChange,
  onUpload,
  onUploadingChange,
  max = 8,
}: {
  label: string;
  images: string[];
  onChange: (next: string[]) => void;
  /** 壓縮並上傳一張圖片，回傳可顯示的網址 */
  onUpload: (file: File) => Promise<string>;
  /** 上傳中要讓外層的儲存按鈕先停用 */
  onUploadingChange?: (uploading: boolean) => void;
  max?: number;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    onUploadingChange?.(busy);
  };

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const room = max - images.length;
    if (files.length === 0 || room <= 0) return;
    setBusy(true);
    setError('');
    let next = images;
    try {
      for (const file of files.slice(0, room)) {
        next = [...next, await onUpload(file)];
        onChange(next);
      }
    } catch (err) {
      setError(`圖片上傳失敗：${err instanceof Error ? err.message : '請稍後再試'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-500">
        {label}
        {images.length > 0 && `　${images.length}/${max}`}
      </p>
      <div className="flex flex-wrap gap-2">
        {images.map((url, idx) => (
          <div
            key={`${idx}-${url.slice(-24)}`}
            className="relative h-20 w-20 overflow-hidden rounded-xl border border-ink-200 bg-ink-100"
          >
            <img src={sizedImageUrl(url, 'mini')} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(images.filter((_, i) => i !== idx))}
              className="absolute right-1 top-1 rounded-full bg-ink-950/70 p-1 text-white"
              aria-label="移除這張圖片"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {images.length < max && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-300 text-[11px] font-bold text-ink-500 hover:bg-ink-50 disabled:opacity-60"
          >
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            {uploading ? '上傳中' : '加圖片'}
          </button>
        )}
      </div>
      {error && <p className="text-[11px] font-semibold text-retro-red">{error}</p>}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => void handlePick(e)}
      />
    </div>
  );
}

/** 卡片上的縮圖列，點一下全螢幕放大 */
export function ImageThumbStrip({ images, label }: { images: string[]; label: string }) {
  const [viewing, setViewing] = useState<string | null>(null);
  if (images.length === 0) return null;
  return (
    <>
      <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
        {images.map((url, idx) => (
          <button
            key={`${idx}-${url.slice(-24)}`}
            type="button"
            onClick={() => setViewing(url)}
            className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-ink-200 bg-ink-100"
            aria-label={`放大${label}的第 ${idx + 1} 張圖片`}
          >
            <img
              src={sizedImageUrl(url, 'mini')}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>
      {viewing && <ImageViewer url={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function ImageViewer({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="圖片"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/90 p-4"
    >
      <img
        src={sizedImageUrl(url, 'full')}
        alt=""
        className="max-h-full max-w-full rounded-lg object-contain"
      />
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"
        aria-label="關閉"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
