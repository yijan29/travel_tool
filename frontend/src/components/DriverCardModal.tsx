import { Check, Copy, Maximize2, Navigation, X } from 'lucide-react';
import { useState } from 'react';
import type { AccommodationItem } from '../types/travel';
import { NavLink } from './NavLink';

interface DriverCardModalProps {
  accommodation: AccommodationItem;
  /** 旅程國家（ISO 兩碼小寫），用來決定「請載我到這裡」要用哪國的話 */
  countryCode?: string;
  onClose: () => void;
}

const ENGLISH_REQUEST = 'Please take me here';

/** 給司機看的「請載我到這裡」，用旅遊國家的語言；英語系國家或沒對到的就只寫英文 */
const TAXI_REQUEST: Record<string, { text: string; lang: string }> = {
  kr: { text: '여기로 가 주세요', lang: 'ko' },
  jp: { text: 'ここへお願いします', lang: 'ja' },
  th: { text: 'กรุณาไปส่งที่นี่', lang: 'th' },
  vn: { text: 'Làm ơn đưa tôi đến đây', lang: 'vi' },
  cn: { text: '请带我去这里', lang: 'zh-CN' },
  hk: { text: '唔該去呢度', lang: 'zh-HK' },
  tw: { text: '請載我到這裡', lang: 'zh-TW' },
  fr: { text: "Emmenez-moi ici, s'il vous plaît", lang: 'fr' },
  de: { text: 'Bitte bringen Sie mich hierhin', lang: 'de' },
  es: { text: 'Lléveme aquí, por favor', lang: 'es' },
  it: { text: 'Mi porti qui, per favore', lang: 'it' },
  id: { text: 'Tolong antar saya ke sini', lang: 'id' },
  my: { text: 'Tolong hantar saya ke sini', lang: 'ms' },
  ph: { text: 'Pakihatid po ako dito', lang: 'fil' },
};

export function DriverCardModal({ accommodation, countryCode, onClose }: DriverCardModalProps) {
  const request = TAXI_REQUEST[countryCode?.toLowerCase() ?? ''];
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(accommodation.local_address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures on insecure contexts
    }
  };

  const navOptions = {
    destinationName: accommodation.local_address || accommodation.hotel_name,
    destinationLat: accommodation.lat,
    destinationLng: accommodation.lng,
    travelMode: 'driving',
    launchNavigation: true,
  } as const;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="給司機看大字地址卡"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-ink-950 p-6 text-white"
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-semibold tracking-wide text-amber-300">
          <Maximize2 className="h-3.5 w-3.5" />
          TAXI / 司機專用大字地址卡
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20"
          aria-label="關閉全螢幕大字卡"
        >
          <X className="h-6 w-6" />
        </button>
      </div>

      <div className="my-auto py-8 text-center">
        <p className="mb-3 text-base font-medium text-brand-300">
          {request && (
            <>
              <span lang={request.lang}>{request.text}</span>
              {' · '}
            </>
          )}
          <span lang="en">{ENGLISH_REQUEST}</span>
        </p>
        <h2 className="mb-6 text-2xl font-bold text-ink-200 sm:text-3xl">
          {accommodation.hotel_name}
        </h2>
        <div className="rounded-3xl border-2 border-amber-400/70 bg-white px-5 py-8 text-ink-950 shadow-2xl">
          <p
            lang={request?.lang}
            className={`break-words ${request?.lang === 'ko' ? 'break-keep' : ''} text-3xl font-black leading-snug tracking-wide sm:text-5xl`}
          >
            {accommodation.local_address}
          </p>
        </div>
        {accommodation.notes && (
          <p className="mt-5 text-sm text-ink-300">{accommodation.notes}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 safe-bottom">
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center justify-center gap-2 rounded-2xl bg-white/15 py-3.5 text-sm font-semibold text-white hover:bg-white/25"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
          {copied ? '已複製地址' : '複製當地地址'}
        </button>
        <NavLink
          options={navOptions}
          className="flex items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3.5 text-sm font-semibold text-white hover:bg-brand-500"
        >
          <Navigation className="h-4 w-4" />
          開啟車用導航
        </NavLink>
      </div>
    </div>
  );
}
