import { useState } from 'react';

interface DurationInputProps {
  /** 總分鐘數 */
  minutes: number;
  onChange: (minutes: number) => void;
  /** 給螢幕閱讀器的名稱，例如「停留時間」 */
  label: string;
}

/** 「[ ] 小時 [ ] 分」兩格輸入，對外一律用總分鐘數；分鐘填超過 60 也照算 */
export function DurationInput({ minutes, onChange, label }: DurationInputProps) {
  const [hours, setHours] = useState(() => {
    const h = Math.floor(minutes / 60);
    return h > 0 ? String(h) : '';
  });
  const [mins, setMins] = useState(() => String(minutes % 60));

  const emit = (h: string, m: string) => {
    const hn = Number(h) || 0;
    const mn = Number(m) || 0;
    onChange(Math.max(0, Math.round(hn * 60 + mn)));
  };

  const inputClass =
    'w-16 min-w-0 rounded-xl border border-ink-200 px-2.5 py-2 text-center focus:border-brand-600 focus:outline-none';

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={hours}
        placeholder="0"
        onChange={(e) => {
          setHours(e.target.value);
          emit(e.target.value, mins);
        }}
        aria-label={`${label}（小時）`}
        className={inputClass}
      />
      <span className="text-ink-600">小時</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        step={5}
        value={mins}
        placeholder="0"
        onChange={(e) => {
          setMins(e.target.value);
          emit(hours, e.target.value);
        }}
        aria-label={`${label}（分鐘）`}
        className={inputClass}
      />
      <span className="text-ink-600">分</span>
    </div>
  );
}
