import { useEffect, useState } from 'react';

/** 這支手機選的「我是誰」，每趟旅程各記一份；備忘錄、購物清單、打包清單和個人記帳共用 */
const ownerStorageKey = (tripId: string) => `travel-notebook-owner:${tripId}`;
const OWNER_CHANGE_EVENT = 'trip-owner-change';

function loadOwner(tripId: string): string {
  try {
    return localStorage.getItem(ownerStorageKey(tripId)) ?? '';
  } catch {
    return '';
  }
}

export function useTripOwner(tripId: string): [string, (name: string) => void] {
  const [owner, setOwnerState] = useState(() => loadOwner(tripId));

  // 換旅程時重讀；其他畫面改了「我是誰」時也跟著更新（例如備忘錄頁上方選單改了，打包清單立刻換人）
  useEffect(() => {
    setOwnerState(loadOwner(tripId));
    // 事件直接帶名字，localStorage 寫不進去（無痕模式）時也能同步
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ tripId: string; name: string }>).detail;
      if (detail?.tripId === tripId) setOwnerState(detail.name);
    };
    const onStorage = () => setOwnerState(loadOwner(tripId));
    window.addEventListener(OWNER_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(OWNER_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [tripId]);

  const setOwner = (name: string) => {
    setOwnerState(name);
    try {
      localStorage.setItem(ownerStorageKey(tripId), name);
    } catch {
      // 無痕模式寫不進去也沒關係，只是下次要重選
    }
    window.dispatchEvent(new CustomEvent(OWNER_CHANGE_EVENT, { detail: { tripId, name } }));
  };

  return [owner, setOwner];
}
