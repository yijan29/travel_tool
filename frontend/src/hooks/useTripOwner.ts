import { useEffect, useState } from 'react';

/**
 * 這支手機選的「我是誰」，每趟旅程各記一份。
 * - 預設（main）：備忘錄、購物清單和個人記帳共用，可以選「大家共用」
 * - packing：打包清單自己記一份，切備忘錄的人不會影響它；還沒選過時沿用 main
 */
export type OwnerScope = 'main' | 'packing';

const ownerStorageKey = (tripId: string, scope: OwnerScope) =>
  scope === 'main' ? `travel-notebook-owner:${tripId}` : `travel-notebook-owner:${scope}:${tripId}`;
const OWNER_CHANGE_EVENT = 'trip-owner-change';

function loadOwner(tripId: string, scope: OwnerScope): string {
  try {
    const saved = localStorage.getItem(ownerStorageKey(tripId, scope));
    if (saved !== null || scope === 'main') return saved ?? '';
    // 第一次用：沿用 main 的人，並另外存一份，之後 main 怎麼切都不會帶著跑
    const fallback = localStorage.getItem(ownerStorageKey(tripId, 'main')) ?? '';
    if (fallback) localStorage.setItem(ownerStorageKey(tripId, scope), fallback);
    return fallback;
  } catch {
    return '';
  }
}

export function useTripOwner(
  tripId: string,
  scope: OwnerScope = 'main'
): [string, (name: string) => void] {
  const [owner, setOwnerState] = useState(() => loadOwner(tripId, scope));

  // 換旅程時重讀；其他畫面改了「我是誰」時也跟著更新（例如備忘錄頁上方選單改了，打包清單立刻換人）
  useEffect(() => {
    setOwnerState(loadOwner(tripId, scope));
    // 事件直接帶名字，localStorage 寫不進去（無痕模式）時也能同步
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ tripId: string; scope: OwnerScope; name: string }>).detail;
      if (detail?.tripId === tripId && detail.scope === scope) setOwnerState(detail.name);
    };
    const onStorage = () => setOwnerState(loadOwner(tripId, scope));
    window.addEventListener(OWNER_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(OWNER_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [tripId, scope]);

  const setOwner = (name: string) => {
    setOwnerState(name);
    try {
      localStorage.setItem(ownerStorageKey(tripId, scope), name);
    } catch {
      // 無痕模式寫不進去也沒關係，只是下次要重選
    }
    window.dispatchEvent(new CustomEvent(OWNER_CHANGE_EVENT, { detail: { tripId, scope, name } }));
  };

  return [owner, setOwner];
}
