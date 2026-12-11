import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from 'lucide-react';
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

/** 卡片上的縮圖列，點一下全螢幕放大；有好幾張時可以左右滑 */
export function ImageThumbStrip({ images, label }: { images: string[]; label: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <>
      <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
        {images.map((url, idx) => (
          <button
            key={`${idx}-${url.slice(-24)}`}
            type="button"
            onClick={() => setViewing(idx)}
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
      {viewing !== null && (
        <ImageViewer images={images} startIndex={viewing} onClose={() => setViewing(null)} />
      )}
    </>
  );
}

/**
 * 全螢幕看圖：橫向捲動＋scroll-snap，手指左右滑就換張（原生捲動，跟手又順）。
 * 電腦上有左右箭頭按鈕，也能按鍵盤 ← →，Esc 關閉。
 */
function ImageViewer({
  images,
  startIndex,
  onClose,
}: {
  images: string[];
  startIndex: number;
  onClose: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(startIndex);
  const multiple = images.length > 1;

  // 打開時直接停在點的那一張
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = startIndex * track.clientWidth;
  }, [startIndex]);

  const goTo = useCallback(
    (next: number) => {
      const track = trackRef.current;
      if (!track) return;
      const target = Math.max(0, Math.min(images.length - 1, next));
      track.scrollTo({ left: target * track.clientWidth, behavior: 'smooth' });
    },
    [images.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goTo(index + 1);
      else if (e.key === 'ArrowLeft') goTo(index - 1);
    };
    window.addEventListener('keydown', onKey);
    // 看圖時背景不要跟著捲
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [goTo, index, onClose]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setIndex(Math.round(track.scrollLeft / track.clientWidth));
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={multiple ? `圖片 ${index + 1}／${images.length}` : '圖片'}
      className="fixed inset-0 z-50 bg-ink-950/90"
    >
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-contain no-scrollbar"
      >
        {images.map((url, idx) => (
          <div
            key={`${idx}-${url.slice(-24)}`}
            onClick={onClose}
            className="flex h-full w-full shrink-0 snap-center items-center justify-center p-4"
          >
            <img
              src={sizedImageUrl(url, 'full')}
              alt=""
              loading={Math.abs(idx - startIndex) <= 1 ? 'eager' : 'lazy'}
              decoding="async"
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        ))}
      </div>

      {multiple && (
        <>
          <p className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-bold text-white">
            {index + 1} / {images.length}
          </p>
          {index > 0 && (
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 sm:block"
              aria-label="上一張"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          {index < images.length - 1 && (
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 sm:block"
              aria-label="下一張"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center gap-1.5">
            {images.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === index ? 'w-4 bg-white' : 'w-1.5 bg-white/40'
                }`}
              />
            ))}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"
        aria-label="關閉"
      >
        <X className="h-5 w-5" />
      </button>
    </div>,
    document.body
  );
}
