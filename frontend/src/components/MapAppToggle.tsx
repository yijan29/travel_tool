import { Navigation } from 'lucide-react';
import { MAP_APP_LABELS, useMapApp, type MapApp } from '../utils/mapApp';

const APPS: MapApp[] = ['google', 'naver'];

/**
 * 切換導航要用 Google Map 還是 Naver Map（記在這支手機上）。
 * floating：放在右下角 ＋ 正下方的迷你直排版，捲到哪都切得到
 */
export function MapAppToggle({
  className = '',
  floating = false,
}: {
  className?: string;
  floating?: boolean;
}) {
  const [app, setApp] = useMapApp();

  if (floating) {
    // 圓角方形開關（和 ＋ 一樣 56×56）：上 Google、下 Naver，選到的那格有色塊滑過去
    const isNaver = app === 'naver';
    return (
      <div
        role="radiogroup"
        aria-label="導航使用的地圖"
        title="導航按鈕要開哪個地圖 App"
        className={`relative flex h-14 w-14 flex-col rounded-2xl border border-ink-200 bg-white/95 p-1 shadow-md shadow-ink-950/20 backdrop-blur ${className}`}
      >
        {/* 滑動色塊：Google 橘、Naver 綠 */}
        <span
          aria-hidden
          className={`absolute inset-x-1 top-1 h-[calc(50%-0.25rem)] rounded-xl shadow-sm transition-all duration-300 ease-out ${
            isNaver ? 'translate-y-full bg-[#03C75A]' : 'translate-y-0 bg-orange-500'
          }`}
        />
        {APPS.map((key) => {
          const on = app === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setApp(key)}
              className={`relative z-10 flex-1 rounded-xl text-[10px] font-bold leading-tight transition-colors duration-300 ${
                on ? 'text-white' : 'text-ink-500 hover:text-ink-800'
              }`}
            >
              {MAP_APP_LABELS[key]}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="導航使用的地圖"
      title="導航按鈕要開哪個地圖 App"
      className={`inline-flex items-center gap-1 rounded-xl bg-ink-200/70 p-1 text-[11px] font-semibold ${className}`}
    >
      <Navigation className="ml-1 h-3.5 w-3.5 text-ink-500" aria-hidden />
      {APPS.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => setApp(key)}
          aria-pressed={app === key}
          className={`rounded-lg px-2 py-1 transition ${
            app === key
              ? key === 'naver'
                ? 'bg-[#03C75A] text-white shadow-xs'
                : 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-600 hover:text-ink-900'
          }`}
        >
          {MAP_APP_LABELS[key]}
        </button>
      ))}
    </div>
  );
}
