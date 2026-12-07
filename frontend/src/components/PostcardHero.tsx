import type { TripItem } from '../types/travel';

interface PostcardHeroProps {
  trip: TripItem;
}

/** 國家代碼轉英文國名（大寫），例：kr → KOREA；查不到就回傳代碼本身 */
function countryNameEn(code: string): string {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase());
    return (name ?? code).replace(/^South /, '').toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** 起訖日期算出旅程天數；日期不完整時回傳 null */
function tripDays(start: string, end: string): number | null {
  const s = Date.parse(start);
  const e = Date.parse(end);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  return Math.round((e - s) / 86_400_000) + 1;
}

/** 地名越長字越小，避免換行 */
function titleSizeClass(text: string): string {
  if (text.length <= 2) return 'text-6xl';
  if (text.length <= 4) return 'text-5xl';
  if (text.length <= 6) return 'text-4xl';
  return 'text-3xl';
}

/** 美式復古明信片標題：「Greetings from 釜山」 */
export function PostcardHero({ trip }: PostcardHeroProps) {
  const place = trip.destination?.trim() || trip.name;
  const days = tripDays(trip.start_date, trip.end_date);
  const year = trip.start_date?.slice(0, 4);
  const meta = [
    countryNameEn(trip.country_code),
    days ? `${days} DAYS` : null,
    year || null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      aria-label={`${place} 旅程`}
      className="retro-double-rule relative overflow-hidden bg-brand-700 px-4 pb-4 pt-9 text-center"
    >
      {/* 放大的白邊手寫字，半透明墊在地名後面當背景 */}
      <p
        aria-hidden="true"
        className="retro-script-outline pointer-events-none absolute -left-2 top-0 -rotate-[8deg] whitespace-nowrap font-[family-name:var(--font-script)] text-[3.75rem] leading-none text-retro-gold opacity-55"
      >
        Greetings from
      </p>
      <span className="sr-only">Greetings from</span>
      <h2
        className={`retro-postcard-text relative font-black leading-tight tracking-[0.1em] ${titleSizeClass(place)}`}
      >
        {place}
      </h2>
      <p className="relative mt-1 text-[11px] font-semibold tracking-[0.3em] text-ink-50">{meta}</p>
    </section>
  );
}
