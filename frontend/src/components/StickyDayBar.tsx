import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

export interface DayBarOption<T extends string | number> {
  value: T;
  label: string;
}

interface StickyDayBarProps<T extends string | number> {
  /** 要列出的選項，例如 Day 1、Day 2（記帳還有「全部天數」） */
  options: DayBarOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** false 時不顯示（例如地圖正在把地點加入行程，地圖自己固定在頂端） */
  enabled?: boolean;
  /** 原本的 Day 票根列：捲到標頭底下（被這條擋住）時才出現 */
  anchorRef: RefObject<HTMLElement | null>;
  /** 換天後要捲回的位置（這個元素會停在固定列正下方） */
  scrollTargetRef: RefObject<HTMLElement | null>;
}

function headerBottom(): number {
  // 標頭被捲走時（頁面內容到底）就貼齊畫面最上緣
  return Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
}

/**
 * 往下捲時固定在 App 標頭正下方的精簡 Day 列（只寫 Day 1、Day 2）。
 * 行程的單日時間軸、地圖、記帳共用。
 * 用 portal 放到 body：頁面裡的祖先元素會讓 fixed 位置偏掉。
 */
export function StickyDayBar<T extends string | number>({
  options,
  selected,
  onSelect,
  enabled = true,
  anchorRef,
  scrollTargetRef,
}: StickyDayBarProps<T>) {
  const [stuck, setStuck] = useState(false);
  const show = stuck && enabled;
  const [top, setTop] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // 從這條換天後要捲回開頭；等新那天的內容畫好才量位置，不然內容長短一變就捲錯地方
  const pendingScrollRef = useRef(false);

  useEffect(() => {
    const update = () => {
      const anchor = anchorRef.current;
      const headerB = headerBottom();
      setTop(headerB);
      if (!anchor) {
        setStuck(false);
        return;
      }
      const barH = barRef.current?.offsetHeight ?? 0;
      // 票根列的底邊被標頭＋這條蓋住就顯示
      setStuck(anchor.getBoundingClientRect().bottom < headerB + barH);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [anchorRef]);

  // 選到的那天捲進這條的可視範圍（天數多時）
  useEffect(() => {
    if (!show) return;
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>(`[data-day="${selected}"]`);
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: left - 16, behavior: 'smooth' });
    }
  }, [selected, show]);

  useLayoutEffect(() => {
    if (!pendingScrollRef.current) return;
    pendingScrollRef.current = false;
    // 直接跳過去，不用平滑捲動：換天時內容長短會變，平滑捲動常停在半路。
    // 有些頁面換天後還會再畫一次（例如記帳的統計），上面的內容又變長變短，
    // 所以接下來幾個畫面再對一次位置。
    const align = () => {
      const target = scrollTargetRef.current;
      if (!target) return;
      const barH = barRef.current?.offsetHeight ?? 0;
      const offset = target.getBoundingClientRect().top - headerBottom() - barH - 8;
      if (Math.abs(offset) > 2) {
        window.scrollTo({ top: Math.max(0, window.scrollY + offset), behavior: 'auto' });
      }
    };
    align();
    const frame = requestAnimationFrame(align);
    const timer = window.setTimeout(align, 150);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [selected, scrollTargetRef]);

  const handleSelect = (value: T) => {
    if (value !== selected) pendingScrollRef.current = true;
    onSelect(value);
  };

  return createPortal(
    <div
      ref={barRef}
      inert={!show}
      aria-hidden={!show}
      style={{ top }}
      className={`fixed inset-x-0 z-10 border-b border-ink-300 bg-ink-50/95 shadow-sm backdrop-blur transition duration-200 ${
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
      }`}
    >
      <div
        ref={listRef}
        role="group"
        aria-label="切換天數"
        className="mx-auto flex max-w-xl gap-1.5 overflow-x-auto px-4 py-2 no-scrollbar"
      >
        {options.map(({ value, label }) => {
          const isSelected = value === selected;
          return (
            <button
              key={value}
              type="button"
              data-day={value}
              onClick={() => handleSelect(value)}
              aria-pressed={isSelected}
              className={`shrink-0 rounded-md border-2 border-ink-900 px-3 py-1 text-xs font-black transition ${
                isSelected
                  ? 'bg-retro-latte text-ink-950 shadow-sm'
                  : 'bg-white text-ink-800 hover:bg-ink-100'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}
