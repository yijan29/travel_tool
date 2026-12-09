import { useEffect, useState } from 'react';

/** 這支手機選的「我是誰」，每趟旅程各記一份；備忘錄和個人記帳共用 */
const ownerStorageKey = (tripId: string) => `travel-notebook-owner:${tripId}`;

function loadOwner(tripId: string): string {
  try {
    return localStorage.getItem(ownerStorageKey(tripId)) ?? '';
  } catch {
    return '';
  }
}

export function useTripOwner(tripId: string): [string, (name: string) => void] {
  const [owner, setOwnerState] = useState(() => loadOwner(tripId));
  useEffect(() => setOwnerState(loadOwner(tripId)), [tripId]);
  const setOwner = (name: string) => {
    setOwnerState(name);
    try {
      localStorage.setItem(ownerStorageKey(tripId), name);
    } catch {
      // 無痕模式寫不進去也沒關係，只是下次要重選
    }
  };
  return [owner, setOwner];
}
