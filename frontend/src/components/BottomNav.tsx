import {
  BedDouble,
  CalendarDays,
  CheckSquare,
  MapPin,
  NotebookPen,
  Wallet,
} from 'lucide-react';
import type { TabKey } from '../types/travel';

interface BottomNavProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
}

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof CalendarDays }[] = [
  { key: 'itinerary', label: '行程', icon: CalendarDays },
  { key: 'map', label: '地圖', icon: MapPin },
  { key: 'stays', label: '住宿', icon: BedDouble },
  { key: 'budget', label: '記帳', icon: Wallet },
  { key: 'notebook', label: '手帳', icon: NotebookPen },
  { key: 'packing', label: '打包', icon: CheckSquare },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="主導覽列"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 safe-bottom"
    >
      {/* 浮動的半透明咖啡色膠囊，後面的內容會模糊透出來 */}
      <div className="pointer-events-auto mx-auto grid max-w-xl grid-cols-6 gap-0.5 rounded-full border border-white/15 bg-ink-950/65 p-1.5 shadow-lg shadow-ink-950/30 backdrop-blur-xl">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'bg-white/20 font-black text-ink-50'
                  : 'text-ink-200 hover:bg-white/10 hover:text-ink-50'
              }`}
            >
              <Icon
                className={`h-5 w-5 ${isActive ? 'text-retro-gold' : ''}`}
                strokeWidth={isActive ? 2.3 : 1.9}
              />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
