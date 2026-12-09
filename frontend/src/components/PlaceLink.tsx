import type { ReactNode } from 'react';
import {
  buildPlaceHref,
  MAP_APP_LABELS,
  openNaverMap,
  resolveNaverPlaceLinks,
  useMapApp,
  type PlaceOptions,
} from '../utils/mapApp';

interface PlaceLinkProps {
  place: PlaceOptions;
  className?: string;
  /** 只有圖示、沒有文字的按鈕才需要 */
  iconOnly?: boolean;
  children: ReactNode;
}

/** 地點資訊連結：依使用者選的地圖 App（Google / Naver）開啟地點 */
export function PlaceLink({ place, className, iconOnly = false, children }: PlaceLinkProps) {
  const [app] = useMapApp();
  return (
    <a
      href={buildPlaceHref(app, place)}
      target="_blank"
      rel="noopener noreferrer"
      title={`在 ${MAP_APP_LABELS[app]} Map 查看`}
      aria-label={iconOnly ? `在 ${MAP_APP_LABELS[app]} Map 查看「${place.name}」` : undefined}
      className={className}
      onClick={(e) => {
        if (app !== 'naver') return;
        e.preventDefault();
        void openNaverMap(() => resolveNaverPlaceLinks(place));
      }}
    >
      {children}
    </a>
  );
}
