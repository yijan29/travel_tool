import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';

/*
 * 右下角浮動按鈕（＋、地圖切換）收起／展開的狀態。
 * 行程、地圖、記帳頁共用同一份：一頁收起，其他頁也跟著收起，展開也一樣。
 * 不存起來，每次打開 App 一律先顯示。
 */
let hidden = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setHidden(next: boolean) {
  if (hidden === next) return;
  hidden = next;
  listeners.forEach((listener) => listener());
}

export function useFabHidden(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribe, () => hidden);
  return [value, setHidden];
}

/**
 * 浮動按鈕直排：下面多一個 ⌄ 可以往下收起；收起後只在底部導覽列正上方留一個小 ⌃。
 * onCollapse：收起前要做的事（例如關掉展開中的選單）。
 */
export function CollapsibleFab({
  children,
  onCollapse,
}: {
  children: ReactNode;
  onCollapse?: () => void;
}) {
  const [isHidden, setIsHidden] = useFabHidden();

  return (
    <>
      <div className="relative w-14">
        <div
          inert={isHidden}
          className={`flex w-14 flex-col items-center gap-1.5 transition-all duration-300 ease-out ${
            isHidden ? 'pointer-events-none translate-y-[130%] opacity-0' : 'translate-y-0 opacity-100'
          }`}
        >
          {children}
          <button
            type="button"
            onClick={() => {
              onCollapse?.();
              setIsHidden(true);
            }}
            aria-label="收起浮動按鈕"
            title="收起"
            className="pointer-events-auto flex h-6 w-10 items-center justify-center rounded-full border border-ink-200 bg-white/95 text-ink-500 shadow-sm hover:text-ink-800"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>
      {/* 收起後只留一個小 ⌃，貼在底部導覽列正上方（導覽列高約 4rem，再留一點空隙）。
          掛到 body 上，位置才是對整個畫面算，不受頁面容器影響 */}
      {isHidden &&
        createPortal(
          <div
            className="pointer-events-none fixed inset-x-0 z-20 mx-auto flex max-w-xl justify-end px-4"
            style={{ bottom: 'calc(max(0.5rem, env(safe-area-inset-bottom)) + 4.25rem)' }}
          >
            <div className="flex w-14 justify-center">
              <button
                type="button"
                onClick={() => setIsHidden(false)}
                aria-label="顯示浮動按鈕"
                title="顯示"
                className="pointer-events-auto flex h-5 w-8 items-center justify-center rounded-full border border-ink-200 bg-white/95 text-ink-500 shadow-sm hover:text-ink-800"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
