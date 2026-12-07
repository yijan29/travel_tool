import {
  BedDouble,
  CalendarDays,
  CheckSquare,
  MapPin,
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
  { key: 'packing', label: '打包/相簿', icon: CheckSquare },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="主導覽列"
      className="fixed bottom-0 inset-x-0 z-30 border-t-[3px] border-retro-red bg-ink-900 safe-bottom"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'font-black text-ink-50'
                  : 'text-ink-300 hover:text-ink-50'
              }`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                  isActive ? 'text-retro-gold' : ''
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.3 : 1.9} />
              </span>
              <span className={isActive ? 'border-b-2 border-retro-gold' : 'border-b-2 border-transparent'}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
