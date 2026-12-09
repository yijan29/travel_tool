import { Navigation } from 'lucide-react';
import { MAP_APP_LABELS, useMapApp, type MapApp } from '../utils/mapApp';

const APPS: MapApp[] = ['google', 'naver'];

/** 切換導航要用 Google Map 還是 Naver Map（記在這支手機上） */
export function MapAppToggle({ className = '' }: { className?: string }) {
  const [app, setApp] = useMapApp();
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
