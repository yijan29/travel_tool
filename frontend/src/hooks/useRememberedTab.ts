import { useState } from 'react';

const STORAGE_PREFIX = 'my_travel_pwa_tab_v1_';

/**
 * 分頁裡的小分頁：記住上次開到哪一個（存在這支手機），下次回來停在同一個。
 * 存的值不在 options 裡（例如小分頁改名或搬走了）就用預設值。
 */
export function useRememberedTab<T extends string>(
  page: string,
  options: readonly T[],
  fallback: T
): [T, (next: T) => void] {
  const storageKey = `${STORAGE_PREFIX}${page}`;
  const [tab, setTab] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved && (options as readonly string[]).includes(saved) ? (saved as T) : fallback;
    } catch {
      return fallback;
    }
  });

  const update = (next: T) => {
    setTab(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // ignore
    }
  };

  return [tab, update];
}
