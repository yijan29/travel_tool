import type { ReactNode } from 'react';
import type { DirectionsOptions } from '../utils/geo';
import { buildNavHref, openNaverMap, resolveNaverMapLinks, useMapApp } from '../utils/mapApp';

interface NavLinkProps {
  options: DirectionsOptions;
  className?: string;
  title?: string;
  children: ReactNode;
}

/** 導航按鈕：依使用者選的地圖 App（Google / Naver）開啟路線 */
export function NavLink({ options, className, title, children }: NavLinkProps) {
  const [app] = useMapApp();
  return (
    <a
      href={buildNavHref(app, options)}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      className={className}
      onClick={(e) => {
        if (app !== 'naver') return;
        e.preventDefault();
        void openNaverMap(() => resolveNaverMapLinks(options));
      }}
    >
      {children}
    </a>
  );
}
