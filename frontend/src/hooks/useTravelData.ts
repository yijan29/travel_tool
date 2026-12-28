import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchBootstrapFromGas,
  fetchLocalPois,
  mergePois,
  poiBelongsToTrip,
  GasAuthError,
  GasForbiddenError,
  isGasConfigured,
  mutateGasSheet,
  uploadDrivePhotoToGas,
} from '../api/gasClient';
import {
  DEFAULT_PACKING_TEMPLATE,
  MOCK_BOOTSTRAP_DATA,
} from '../data/mockData';
import type {
  AccommodationItem,
  ChecklistItem,
  ExpenseItem,
  ItineraryItem,
  NoteItem,
  PoiItem,
  SheetName,
  TravelBootstrapData,
  TripItem,
} from '../types/travel';
import {
  clearPasscode,
  clearPendingMutations,
  clearTravelCache,
  loadActiveTripId,
  loadCachedBootstrap,
  loadPasscode,
  loadPendingMutations,
  saveActiveTripId,
  saveCachedBootstrap,
  savePasscode,
  savePendingMutations,
  type PendingMutation,
} from '../utils/storage';
import { normalizeItineraryCategory } from '../utils/categories';
import { compressImageFile } from '../utils/imageCompress';
import { joinNames, parseNames } from '../utils/split';
import {
  parseSettleRules,
  renameInSettleRules,
  serializeSettleRules,
} from '../utils/settleRules';
import {
  buildShareToken,
  clearShareLinkFromLocation,
  parseShareToken,
  readShareLinkFromLocation,
  type ShareCredential,
} from '../utils/share';

// 開啟分享連結：只在 App 啟動時判斷一次（模組層級記住結果，避免 React StrictMode 重跑）
let startupShareLink: ShareCredential | null | undefined;
function resolveStartupShareLink(gasEnabled: boolean): ShareCredential | null {
  if (startupShareLink !== undefined) return startupShareLink;
  startupShareLink = null;
  const link = readShareLinkFromLocation();
  if (!link) return null;
  clearShareLinkFromLocation();
  if (!gasEnabled) return null;

  const stored = loadPasscode();
  if (stored && !parseShareToken(stored)) {
    // 旅程主人點自己的分享連結：直接切到那個旅程
    saveActiveTripId(link.tripId);
    return null;
  }
  const token = buildShareToken(link);
  if (stored === token) return null; // 已經在這個分享旅程裡
  if (stored) {
    // 換到另一個分享旅程：清掉前一個分享旅程的快取與待同步異動
    clearPasscode();
    clearPendingMutations();
    clearTravelCache();
  }
  startupShareLink = link;
  return link;
}

export type SyncMode = 'synced' | 'offline' | 'demo';
export type AuthState = 'demo_unconfigured' | 'locked' | 'guest' | 'authenticated';

const FALLBACK_TRIP: TripItem = MOCK_BOOTSTRAP_DATA.trips[0];

const EMPTY_DATA: TravelBootstrapData = {
  trips: [],
  itinerary: [],
  accommodations: [],
  expenses: [],
  checklist: [],
  notes: [],
};

/** 住宿圖片在試算表裡是一格，用換行分隔多個網址 */
function toAccommodationRow(item: AccommodationItem): Record<string, unknown> {
  return { ...item, images: (item.images ?? []).join('\n') };
}

/** 行程參考圖同樣存成一格、換行分隔 */
function toItineraryRow(item: ItineraryItem): Record<string, unknown> {
  return { ...item, images: (item.images ?? []).join('\n') };
}

/** 備忘錄圖片也是一格、換行分隔 */
function toNoteRow(item: NoteItem): Record<string, unknown> {
  return { ...item, images: (item.images ?? []).join('\n'), sort_order: item.sort_order ?? '' };
}

export function useTravelData() {
  const gasEnabled = isGasConfigured();
  const pendingShareLink = resolveStartupShareLink(gasEnabled);
  const shareUnlockStartedRef = useRef(false);

  const [passcode, setPasscode] = useState<string | null>(() =>
    gasEnabled ? loadPasscode() : null
  );

  const [authState, setAuthState] = useState<AuthState>(() => {
    if (!gasEnabled) return 'demo_unconfigured';
    return loadPasscode() ? 'authenticated' : 'locked';
  });

  const [authError, setAuthError] = useState<string | null>(null);
  // 上次解鎖失敗的原因：auth＝通行碼／分享金鑰不對，network＝連不上
  const [authErrorKind, setAuthErrorKind] = useState<'auth' | 'network' | null>(null);
  // 從分享連結開啟但失敗時，使用者選擇改輸入通行碼
  const [shareLinkDismissed, setShareLinkDismissed] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(() => Boolean(pendingShareLink));
  const shareCredential = useMemo(() => parseShareToken(passcode), [passcode]);
  const isSharedSession = shareCredential !== null;

  const [data, setData] = useState<TravelBootstrapData>(() => {
    if (!gasEnabled) return loadCachedBootstrap() ?? MOCK_BOOTSTRAP_DATA;
    if (loadPasscode()) return loadCachedBootstrap() ?? EMPTY_DATA;
    return MOCK_BOOTSTRAP_DATA;
  });

  const [activeTripId, setActiveTripId] = useState<string>(() => {
    return loadActiveTripId() ?? MOCK_BOOTSTRAP_DATA.trips[0].id;
  });

  const [pendingQueue, setPendingQueue] = useState<PendingMutation[]>(() =>
    gasEnabled && loadPasscode() ? loadPendingMutations() : []
  );

  // data/pois/{tripId}.json 的景點（爬蟲產生）；試算表 POI_Pool 的景點在 data.pois
  const [jsonPois, setJsonPois] = useState<PoiItem[]>([]);
  const [syncMode, setSyncMode] = useState<SyncMode>(
    gasEnabled ? 'offline' : 'demo'
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const flushingRef = useRef(false);

  const activeTrip: TripItem = useMemo(() => {
    if (data.trips.length === 0) return FALLBACK_TRIP;
    return data.trips.find((t) => t.id === activeTripId) ?? data.trips[0];
  }, [activeTripId, data.trips]);

  // Keep activeTripId synchronized whenever trips load or active trip gets removed
  useEffect(() => {
    if (data.trips.length > 0 && !data.trips.some((t) => t.id === activeTripId)) {
      const nextId = data.trips[0].id;
      setActiveTripId(nextId);
      saveActiveTripId(nextId);
    }
  }, [activeTripId, data.trips]);

  const selectTrip = useCallback((tripId: string) => {
    setActiveTripId(tripId);
    saveActiveTripId(tripId);
  }, []);

  // Trip-scoped data views
  const activeItinerary = useMemo(
    () =>
      data.itinerary
        .filter((it) => it.trip_id === activeTrip.id)
        // 本機快取可能還是舊分類名稱（餐廳、飯店），顯示前統一換成新名稱
        .map((it) => {
          const category = normalizeItineraryCategory(it.category);
          return category === it.category ? it : { ...it, category };
        }),
    [activeTrip.id, data.itinerary]
  );

  const activeAccommodations = useMemo(
    () => data.accommodations.filter((acc) => acc.trip_id === activeTrip.id),
    [activeTrip.id, data.accommodations]
  );

  const activeExpenses = useMemo(
    () => data.expenses.filter((exp) => exp.trip_id === activeTrip.id),
    [activeTrip.id, data.expenses]
  );

  const activeChecklist = useMemo(
    () => data.checklist.filter((chk) => chk.trip_id === activeTrip.id),
    [activeTrip.id, data.checklist]
  );

  const activeNotes = useMemo(
    () => (data.notes ?? []).filter((n) => n.trip_id === activeTrip.id),
    [activeTrip.id, data.notes]
  );

  // 景點池 = 試算表 POI_Pool（這趟旅程的）＋ JSON；同 id 或同名時試算表優先
  const pois = useMemo(
    () =>
      mergePois(
        (data.pois ?? []).filter((p) => poiBelongsToTrip(p, activeTrip)),
        jsonPois
      ),
    [activeTrip, data.pois, jsonPois]
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  const persist = useCallback(
    (next: TravelBootstrapData) => {
      setData(next);
      if (authState !== 'guest') {
        saveCachedBootstrap(next);
      }
    },
    [authState]
  );

  const updatePendingQueue = useCallback((nextQueue: PendingMutation[]) => {
    setPendingQueue(nextQueue);
    savePendingMutations(nextQueue);
  }, []);

  const handleUnauthorized = useCallback((message?: string) => {
    clearPasscode();
    clearPendingMutations();
    clearTravelCache();
    setPasscode(null);
    setPendingQueue([]);
    setAuthState('locked');
    setSyncMode('offline');
    setData(EMPTY_DATA);
    setAuthError(message || '通行碼已失效或錯誤，請重新解鎖');
  }, []);

  const flushPendingMutations = useCallback(
    async (activeToken: string, silent = false): Promise<boolean> => {
      if (flushingRef.current) return false;
      const currentQueue = loadPendingMutations();
      if (currentQueue.length === 0) return true;

      flushingRef.current = true;
      let remaining = [...currentQueue];
      let flushedCount = 0;

      try {
        while (remaining.length > 0) {
          const item = remaining[0];
          try {
            await mutateGasSheet(item.sheet, item.action, item.payload, activeToken);
            flushedCount += 1;
          } catch (itemErr) {
            if (!(itemErr instanceof GasForbiddenError)) throw itemErr;
            // 沒有權限的異動不會因重試而成功，直接捨棄
            showToast(`這筆變更無法儲存：${itemErr.message}`);
          }
          remaining = remaining.slice(1);
          updatePendingQueue(remaining);
        }

        if (flushedCount > 0 && !silent) {
          showToast(`已自動補同步 ${flushedCount} 筆離線變更至 Google Sheets`);
        }
        return true;
      } catch (err) {
        if (err instanceof GasAuthError) {
          handleUnauthorized(err.message);
          return false;
        }
        console.warn('離線佇列補同步暫時失敗，將於恢復連線時重試:', err);
        setSyncMode('offline');
        return false;
      } finally {
        flushingRef.current = false;
      }
    },
    [handleUnauthorized, showToast, updatePendingQueue]
  );

  const unlockWithPasscode = useCallback(
    async (candidate: string): Promise<boolean> => {
      const trimmed = candidate.trim();
      if (!trimmed) {
        setAuthError('請輸入解鎖通行碼');
        return false;
      }

      setIsUnlocking(true);
      setAuthError(null);
      setAuthErrorKind(null);
      try {
        const remote = await fetchBootstrapFromGas(trimmed);
        savePasscode(trimmed);
        setPasscode(trimmed);
        saveCachedBootstrap(remote);
        setData(remote);
        if (remote.trips.length > 0) {
          const savedTrip = loadActiveTripId();
          const chosen =
            savedTrip && remote.trips.some((t) => t.id === savedTrip)
              ? savedTrip
              : remote.trips[0].id;
          setActiveTripId(chosen);
          saveActiveTripId(chosen);
        }
        setAuthState('authenticated');
        setSyncMode('synced');
        showToast(
          parseShareToken(trimmed)
            ? `已開啟分享的旅程：${remote.trips[0]?.name ?? ''}`
            : '解鎖成功，已載入你的多旅程資料'
        );
        return true;
      } catch (err) {
        if (err instanceof GasAuthError) {
          setAuthError(err.message);
          setAuthErrorKind('auth');
        } else {
          setAuthError('無法連線至 GAS 伺服器，請檢查網路或確認 GAS 已部署最新版 Code.gs');
          setAuthErrorKind('network');
        }
        return false;
      } finally {
        setIsUnlocking(false);
      }
    },
    [showToast]
  );

  const enterGuestDemo = useCallback(() => {
    setAuthError(null);
    setAuthState('guest');
    setSyncMode('demo');
    setData(MOCK_BOOTSTRAP_DATA);
    setActiveTripId(MOCK_BOOTSTRAP_DATA.trips[0].id);
    showToast('已進入訪客示範模式（可自由切換釜山／京都示範旅程）');
  }, [showToast]);

  const openLockScreen = useCallback(() => {
    setAuthError(null);
    setAuthState('locked');
  }, []);

  const lockAndLogout = useCallback(() => {
    clearPasscode();
    clearPendingMutations();
    clearTravelCache();
    setPasscode(null);
    setPendingQueue([]);
    setData(EMPTY_DATA);
    setAuthError(null);
    setAuthState('locked');
    setSyncMode('offline');
    showToast(
      parseShareToken(passcode)
        ? '已離開分享的旅程'
        : '已登出並清除此裝置的私人行程快取'
    );
  }, [passcode, showToast]);

  const syncFromCloud = useCallback(
    async (silent = false) => {
      if (!gasEnabled || authState !== 'authenticated' || !passcode) {
        setSyncMode('demo');
        if (!silent) {
          showToast(
            authState === 'guest'
              ? '目前為訪客示範模式，請先解鎖以同步個人 Google Sheets'
              : '目前為示範模式（設定 VITE_GAS_API_URL 後即連線 Google Sheets）'
          );
        }
        return;
      }

      setIsSyncing(true);
      try {
        const allFlushed = await flushPendingMutations(passcode, silent);
        if (!allFlushed) {
          setSyncMode('offline');
          if (!silent) {
            showToast('網路尚未恢復，離線異動保留於待同步佇列');
          }
          return;
        }

        const remote = await fetchBootstrapFromGas(passcode);
        setData(remote);
        saveCachedBootstrap(remote);
        setSyncMode('synced');
        if (!silent) showToast('已與 Google Sheets 同步最新資料');
      } catch (err) {
        if (err instanceof GasAuthError) {
          handleUnauthorized(err.message);
          return;
        }
        console.warn('GAS 同步失敗，改用離線快取:', err);
        setSyncMode('offline');
        if (!silent) showToast('網路或 API 無法連線，已切換至離線快取模式');
      } finally {
        setIsSyncing(false);
      }
    },
    [authState, flushPendingMutations, gasEnabled, handleUnauthorized, passcode, showToast]
  );

  useEffect(() => {
    if (authState === 'authenticated') {
      void syncFromCloud(true);
    }
  }, [authState, syncFromCloud]);

  // 從分享連結開啟：自動用分享憑證登入
  useEffect(() => {
    if (!pendingShareLink || shareUnlockStartedRef.current) return;
    shareUnlockStartedRef.current = true;
    void unlockWithPasscode(buildShareToken(pendingShareLink));
  }, [pendingShareLink, unlockWithPasscode]);

  /** 分享連結還在開啟中或開啟失敗：畫面顯示「開啟分享的旅程」，不要跳出輸入通行碼 */
  const openingShareLink =
    Boolean(pendingShareLink) && authState === 'locked' && !shareLinkDismissed;
  const shareLinkError: 'auth' | 'network' | null = openingShareLink ? authErrorKind : null;
  const retryShareLink = useCallback(() => {
    if (pendingShareLink) void unlockWithPasscode(buildShareToken(pendingShareLink));
  }, [pendingShareLink, unlockWithPasscode]);
  const dismissShareLink = useCallback(() => {
    setAuthError(null);
    setAuthErrorKind(null);
    setShareLinkDismissed(true);
  }, []);

  // 多人共用旅程：回到 App 時與開著時每分鐘抓一次最新資料，才看得到別人的變更
  useEffect(() => {
    if (!gasEnabled || authState !== 'authenticated' || !passcode) return;
    let lastRefresh = Date.now();
    const refresh = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (Date.now() - lastRefresh < 20_000) return;
      lastRefresh = Date.now();
      void syncFromCloud(true);
    };
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [authState, gasEnabled, passcode, syncFromCloud]);

  // 切換旅程時只載入該旅程專屬的景點池 data/pois/{tripId}.json，完全隔離不混雜
  // （試算表 POI_Pool 的景點隨 bootstrap 一起同步，在上面的 pois 合併）
  useEffect(() => {
    let cancelled = false;
    void fetchLocalPois(activeTrip.id)
      .then((list) => {
        if (!cancelled) setJsonPois(list);
      })
      .catch(() => {
        if (!cancelled) setJsonPois([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTrip.id]);

  useEffect(() => {
    if (!gasEnabled || authState !== 'authenticated' || !passcode) return;
    const handleOnline = () => {
      void syncFromCloud(false);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authState, gasEnabled, passcode, syncFromCloud]);

  const syncMutation = useCallback(
    async (
      sheet: SheetName,
      action: 'create' | 'update' | 'delete',
      payload: Record<string, unknown>
    ) => {
      if (!gasEnabled || authState !== 'authenticated' || !passcode) return;

      const existingQueue = loadPendingMutations();
      if (existingQueue.length > 0 || !navigator.onLine) {
        const queuedItem: PendingMutation = {
          id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sheet,
          action,
          payload,
          queuedAt: new Date().toISOString(),
        };
        const nextQueue = [...existingQueue, queuedItem];
        updatePendingQueue(nextQueue);
        if (navigator.onLine) {
          const ok = await flushPendingMutations(passcode, true);
          if (ok) {
            setSyncMode('synced');
            return;
          }
        }
        setSyncMode('offline');
        showToast(`離線暫存（待同步 ${nextQueue.length} 筆），連網後自動寫回雲端`);
        return;
      }

      try {
        await mutateGasSheet(sheet, action, payload, passcode);
        setSyncMode('synced');
      } catch (err) {
        if (err instanceof GasAuthError) {
          handleUnauthorized(err.message);
          return;
        }
        if (err instanceof GasForbiddenError) {
          showToast(`這筆變更無法儲存：${err.message}`);
          void syncFromCloud(true);
          return;
        }
        console.warn('雲端寫入失敗，加入離線待同步佇列:', err);
        const queuedItem: PendingMutation = {
          id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sheet,
          action,
          payload,
          queuedAt: new Date().toISOString(),
        };
        const nextQueue = [...loadPendingMutations(), queuedItem];
        updatePendingQueue(nextQueue);
        setSyncMode('offline');
        showToast(`已暫存於待同步佇列（${nextQueue.length} 筆），恢復連線將自動寫回`);
      }
    },
    [
      authState,
      flushPendingMutations,
      gasEnabled,
      handleUnauthorized,
      passcode,
      showToast,
      syncFromCloud,
      updatePendingQueue,
    ]
  );

  // --- Trips CRUD ---
  const createTrip = useCallback(
    async (trip: Omit<TripItem, 'id'>, applyPackingTemplate = true) => {
      const slug = trip.country_code || 'trip';
      const newTrip: TripItem = {
        ...trip,
        id: `trip-${slug}-${Date.now().toString(36)}`,
      };

      const seededChecklist: ChecklistItem[] = applyPackingTemplate
        ? DEFAULT_PACKING_TEMPLATE.map((tpl, idx) => ({
            id: `chk-${Date.now()}-${idx}`,
            trip_id: newTrip.id,
            category: tpl.category,
            item_name: tpl.item_name,
            is_packed: false,
            note: tpl.note,
          }))
        : [];

      persist({
        ...data,
        trips: [...data.trips, newTrip],
        checklist: [...data.checklist, ...seededChecklist],
      });
      selectTrip(newTrip.id);
      showToast(`已建立新旅程：${newTrip.name}`);

      await syncMutation('Trips', 'create', { ...newTrip });
      for (const chk of seededChecklist) {
        await syncMutation('Checklist', 'create', { ...chk });
      }
    },
    [data, persist, selectTrip, showToast, syncMutation]
  );

  const updateTrip = useCallback(
    async (trip: TripItem) => {
      persist({
        ...data,
        trips: data.trips.map((t) => (t.id === trip.id ? trip : t)),
      });
      showToast(`已更新旅程設定：${trip.name}`);
      await syncMutation('Trips', 'update', { ...trip });
    },
    [data, persist, showToast, syncMutation]
  );

  const deleteTrip = useCallback(
    async (tripId: string) => {
      const remainingTrips = data.trips.filter((t) => t.id !== tripId);
      persist({
        ...data,
        trips: remainingTrips,
        itinerary: data.itinerary.filter((it) => it.trip_id !== tripId),
        accommodations: data.accommodations.filter((acc) => acc.trip_id !== tripId),
        expenses: data.expenses.filter((exp) => exp.trip_id !== tripId),
        checklist: data.checklist.filter((chk) => chk.trip_id !== tripId),
        notes: (data.notes ?? []).filter((n) => n.trip_id !== tripId),
      });
      if (remainingTrips.length > 0 && activeTripId === tripId) {
        selectTrip(remainingTrips[0].id);
      }
      showToast('已刪除該旅程與其行程紀錄');
      await syncMutation('Trips', 'delete', { id: tripId });
    },
    [activeTripId, data, persist, selectTrip, showToast, syncMutation]
  );

  // --- Itinerary CRUD (auto-bound to activeTrip.id) ---
  const createItinerary = useCallback(
    async (item: Omit<ItineraryItem, 'id' | 'trip_id'>) => {
      const created: ItineraryItem = {
        ...item,
        id: `it-${Date.now()}`,
        trip_id: activeTrip.id,
      };
      persist({ ...data, itinerary: [...data.itinerary, created] });
      showToast(`已新增行程：${created.title}`);
      await syncMutation('Itinerary', 'create', toItineraryRow(created));
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  /** 新增行程並同時更新其他行程（插到指定位置時要重排 sort_order）；本機只寫一次 */
  const insertItinerary = useCallback(
    async (item: Omit<ItineraryItem, 'id' | 'trip_id'>, changed: ItineraryItem[]) => {
      const created: ItineraryItem = {
        ...item,
        id: `it-${Date.now()}`,
        trip_id: activeTrip.id,
      };
      const byId = new Map(changed.map((it) => [it.id, it]));
      persist({
        ...data,
        itinerary: [...data.itinerary.map((it) => byId.get(it.id) ?? it), created],
      });
      showToast(`已新增行程：${created.title}`);
      await syncMutation('Itinerary', 'create', toItineraryRow(created));
      for (const it of changed) {
        await syncMutation('Itinerary', 'update', toItineraryRow(it));
      }
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  const updateItinerary = useCallback(
    async (item: ItineraryItem) => {
      persist({
        ...data,
        itinerary: data.itinerary.map((it) => (it.id === item.id ? item : it)),
      });
      await syncMutation('Itinerary', 'update', toItineraryRow(item));
    },
    [data, persist, syncMutation]
  );

  /** 一次更新多筆行程（拖曳排序用）：本機只寫一次，避免連續呼叫時互相蓋掉 */
  const updateItineraryBatch = useCallback(
    async (changed: ItineraryItem[]) => {
      if (changed.length === 0) return;
      const byId = new Map(changed.map((it) => [it.id, it]));
      persist({
        ...data,
        itinerary: data.itinerary.map((it) => byId.get(it.id) ?? it),
      });
      for (const item of changed) {
        await syncMutation('Itinerary', 'update', toItineraryRow(item));
      }
    },
    [data, persist, syncMutation]
  );

  const deleteItinerary = useCallback(
    async (id: string) => {
      persist({
        ...data,
        itinerary: data.itinerary.filter((it) => it.id !== id),
      });
      showToast('已刪除行程項目');
      await syncMutation('Itinerary', 'delete', { id });
    },
    [data, persist, showToast, syncMutation]
  );

  // --- Accommodations CRUD ---
  const createAccommodation = useCallback(
    async (item: Omit<AccommodationItem, 'id' | 'trip_id'>) => {
      const created: AccommodationItem = {
        ...item,
        id: `acc-${Date.now()}`,
        trip_id: activeTrip.id,
      };
      persist({ ...data, accommodations: [...data.accommodations, created] });
      showToast(`已新增住宿：${created.hotel_name}`);
      await syncMutation('Accommodations', 'create', toAccommodationRow(created));
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  const updateAccommodation = useCallback(
    async (item: AccommodationItem) => {
      persist({
        ...data,
        accommodations: data.accommodations.map((acc) =>
          acc.id === item.id ? item : acc
        ),
      });
      showToast(`已更新住宿：${item.hotel_name}`);
      await syncMutation('Accommodations', 'update', toAccommodationRow(item));
    },
    [data, persist, showToast, syncMutation]
  );

  const deleteAccommodation = useCallback(
    async (id: string) => {
      persist({
        ...data,
        accommodations: data.accommodations.filter((acc) => acc.id !== id),
      });
      showToast('已刪除住宿資料');
      await syncMutation('Accommodations', 'delete', { id });
    },
    [data, persist, showToast, syncMutation]
  );

  // --- Expenses CRUD ---
  const createExpense = useCallback(
    async (item: Omit<ExpenseItem, 'id' | 'trip_id'>) => {
      const created: ExpenseItem = {
        ...item,
        id: `exp-${Date.now()}`,
        trip_id: activeTrip.id,
      };
      persist({ ...data, expenses: [created, ...data.expenses] });
      showToast(`已記錄花費：${created.item_name}`);
      await syncMutation('Expenses', 'create', { ...created });
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  const updateExpense = useCallback(
    async (item: ExpenseItem) => {
      persist({
        ...data,
        expenses: data.expenses.map((exp) => (exp.id === item.id ? item : exp)),
      });
      showToast(`已更新花費：${item.item_name}`);
      await syncMutation('Expenses', 'update', { ...item });
    },
    [data, persist, showToast, syncMutation]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      persist({
        ...data,
        expenses: data.expenses.filter((exp) => exp.id !== id),
      });
      showToast('已刪除花費項目');
      await syncMutation('Expenses', 'delete', { id });
    },
    [data, persist, showToast, syncMutation]
  );

  // --- Checklist CRUD ---
  const createChecklistItem = useCallback(
    async (item: Omit<ChecklistItem, 'id' | 'trip_id'>) => {
      const created: ChecklistItem = {
        ...item,
        id: `chk-${Date.now()}`,
        trip_id: activeTrip.id,
      };
      persist({ ...data, checklist: [...data.checklist, created] });
      showToast(`已新增清單：${created.item_name}`);
      await syncMutation('Checklist', 'create', { ...created });
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  const toggleChecklistItem = useCallback(
    async (item: ChecklistItem) => {
      const updated: ChecklistItem = { ...item, is_packed: !item.is_packed };
      persist({
        ...data,
        checklist: data.checklist.map((c) => (c.id === item.id ? updated : c)),
      });
      await syncMutation('Checklist', 'update', { ...updated });
    },
    [data, persist, syncMutation]
  );

  // 旅伴各自勾選：只送「誰、勾或取消」，由後端合併名單，避免同時勾同一項時互相蓋掉
  const toggleChecklistMember = useCallback(
    async (item: ChecklistItem, name: string) => {
      const current = parseNames(item.packed_by);
      const packed = !current.includes(name);
      const updated: ChecklistItem = {
        ...item,
        packed_by: joinNames(packed ? [...current, name] : current.filter((n) => n !== name)),
      };
      persist({
        ...data,
        checklist: data.checklist.map((c) => (c.id === item.id ? updated : c)),
      });
      await syncMutation('Checklist', 'update', {
        id: item.id,
        packed_toggle_name: name,
        packed_toggle_value: packed,
      });
    },
    [data, persist, syncMutation]
  );

  const deleteChecklistItem = useCallback(
    async (id: string) => {
      persist({
        ...data,
        checklist: data.checklist.filter((c) => c.id !== id),
      });
      showToast('已移除打包項目');
      await syncMutation('Checklist', 'delete', { id });
    },
    [data, persist, showToast, syncMutation]
  );

  // --- Notes（會話卡、備忘錄、購物清單）CRUD ---
  const createNote = useCallback(
    async (item: Omit<NoteItem, 'id' | 'trip_id' | 'created_at'>) => {
      const created: NoteItem = {
        ...item,
        id: `note-${Date.now()}`,
        trip_id: activeTrip.id,
        created_at: new Date().toISOString(),
      };
      persist({ ...data, notes: [...(data.notes ?? []), created] });
      showToast('已新增');
      await syncMutation('Notes', 'create', toNoteRow(created));
    },
    [activeTrip.id, data, persist, showToast, syncMutation]
  );

  const updateNote = useCallback(
    async (item: NoteItem) => {
      persist({
        ...data,
        notes: (data.notes ?? []).map((n) => (n.id === item.id ? item : n)),
      });
      await syncMutation('Notes', 'update', toNoteRow(item));
    },
    [data, persist, syncMutation]
  );

  /** 打包清單拖曳排序：一次更新好幾項的 sort_order */
  const updateChecklistBatch = useCallback(
    async (changed: ChecklistItem[]) => {
      if (changed.length === 0) return;
      const byId = new Map(changed.map((c) => [c.id, c]));
      persist({ ...data, checklist: data.checklist.map((c) => byId.get(c.id) ?? c) });
      for (const item of changed) {
        await syncMutation('Checklist', 'update', { ...item, sort_order: item.sort_order ?? '' });
      }
    },
    [data, persist, syncMutation]
  );

  const updateNotesBatch = useCallback(
    async (changed: NoteItem[]) => {
      if (changed.length === 0) return;
      const byId = new Map(changed.map((n) => [n.id, n]));
      persist({ ...data, notes: (data.notes ?? []).map((n) => byId.get(n.id) ?? n) });
      for (const item of changed) {
        await syncMutation('Notes', 'update', toNoteRow(item));
      }
    },
    [data, persist, syncMutation]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      persist({ ...data, notes: (data.notes ?? []).filter((n) => n.id !== id) });
      showToast('已刪除');
      await syncMutation('Notes', 'delete', { id });
    },
    [data, persist, showToast, syncMutation]
  );

  // --- 旅伴改名、移除：連同這趟旅程裡用到這個名字的資料一起處理 ---

  /** 旅伴改名：旅伴名單、記帳（付款人、分攤）、備忘錄和購物清單、打包清單全部換成新名字 */
  const renameMember = useCallback(
    async (tripId: string, oldName: string, newName: string) => {
      const baseTrip = data.trips.find((t) => t.id === tripId);
      if (!baseTrip) return;
      const next = newName.trim();
      const members = parseNames(baseTrip.members);
      if (!next || next === oldName || members.includes(next)) return;
      const swap = (names: string | undefined) =>
        joinNames(parseNames(names).map((n) => (n === oldName ? next : n)));
      const inTrip = <T extends { trip_id: string }>(row: T) => row.trip_id === tripId;

      const trip: TripItem = {
        ...baseTrip,
        members: swap(baseTrip.members),
        settle_rules: renameInSettleRules(baseTrip.settle_rules, members, oldName, next),
      };
      const expenses = data.expenses
        .filter(inTrip)
        .filter((e) => e.paid_by === oldName || parseNames(e.split_with).includes(oldName))
        .map((e) => ({
          ...e,
          paid_by: e.paid_by === oldName ? next : e.paid_by,
          split_with: swap(e.split_with),
        }));
      const notes = (data.notes ?? [])
        .filter(inTrip)
        .filter((n) => n.owner === oldName)
        .map((n) => ({ ...n, owner: next }));
      const checklist = data.checklist
        .filter(inTrip)
        .filter((c) => c.owner === oldName || parseNames(c.packed_by).includes(oldName))
        .map((c) => ({
          ...c,
          owner: c.owner === oldName ? next : c.owner,
          packed_by: swap(c.packed_by),
        }));

      const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
      const expMap = byId(expenses);
      const noteMap = byId(notes);
      const chkMap = byId(checklist);
      persist({
        ...data,
        trips: data.trips.map((t) => (t.id === trip.id ? trip : t)),
        expenses: data.expenses.map((e) => expMap.get(e.id) ?? e),
        notes: (data.notes ?? []).map((n) => noteMap.get(n.id) ?? n),
        checklist: data.checklist.map((c) => chkMap.get(c.id) ?? c),
      });
      showToast(`已把「${oldName}」改名為「${next}」`);

      await syncMutation('Trips', 'update', { ...trip });
      for (const e of expenses) await syncMutation('Expenses', 'update', { ...e });
      for (const n of notes) await syncMutation('Notes', 'update', toNoteRow(n));
      for (const c of checklist) await syncMutation('Checklist', 'update', { ...c });
    },
    [data, persist, showToast, syncMutation]
  );

  /**
   * 移除旅伴：分帳紀錄留著（結算才不會亂掉），
   * 他的個人記帳、備忘錄、購物清單、自己的打包項目刪掉，大家都要帶的項目把他的打勾拿掉
   */
  const removeMember = useCallback(
    async (tripId: string, name: string) => {
      const baseTrip = data.trips.find((t) => t.id === tripId);
      if (!baseTrip) return;
      const inTrip = <T extends { trip_id: string }>(row: T) => row.trip_id === tripId;
      const remaining = parseNames(baseTrip.members).filter((n) => n !== name);
      const trip: TripItem = {
        ...baseTrip,
        members: joinNames(remaining),
        // 少了一個人的組、指定跟他結算的規則都一起清掉
        settle_rules: serializeSettleRules(parseSettleRules(baseTrip.settle_rules, remaining)),
      };
      // 個人記帳＝沒有分攤對象、由他付的紀錄
      const removedExpenses = data.expenses.filter(
        (e) => inTrip(e) && e.paid_by === name && parseNames(e.split_with).length === 0
      );
      const removedNotes = (data.notes ?? []).filter((n) => inTrip(n) && n.owner === name);
      const removedChecklist = data.checklist.filter((c) => inTrip(c) && c.owner === name);
      const unpacked = data.checklist
        .filter((c) => inTrip(c) && c.owner !== name && parseNames(c.packed_by).includes(name))
        .map((c) => ({
          ...c,
          packed_by: joinNames(parseNames(c.packed_by).filter((n) => n !== name)),
        }));

      const removedExpenseIds = new Set(removedExpenses.map((e) => e.id));
      const removedNoteIds = new Set(removedNotes.map((n) => n.id));
      const removedChkIds = new Set(removedChecklist.map((c) => c.id));
      const unpackedMap = new Map(unpacked.map((c) => [c.id, c]));
      persist({
        ...data,
        trips: data.trips.map((t) => (t.id === trip.id ? trip : t)),
        expenses: data.expenses.filter((e) => !removedExpenseIds.has(e.id)),
        notes: (data.notes ?? []).filter((n) => !removedNoteIds.has(n.id)),
        checklist: data.checklist
          .filter((c) => !removedChkIds.has(c.id))
          .map((c) => unpackedMap.get(c.id) ?? c),
      });
      showToast(`已移除旅伴「${name}」`);

      await syncMutation('Trips', 'update', { ...trip });
      for (const e of removedExpenses) await syncMutation('Expenses', 'delete', { id: e.id });
      for (const n of removedNotes) await syncMutation('Notes', 'delete', { id: n.id });
      for (const c of removedChecklist) await syncMutation('Checklist', 'delete', { id: c.id });
      for (const c of unpacked) await syncMutation('Checklist', 'update', { ...c });
    },
    [data, persist, showToast, syncMutation]
  );

  /**
   * 圖片上傳（備忘錄、住宿共用）：壓縮後上傳到 Drive 的 {tripId}/{folder} 資料夾，回傳縮圖網址。
   * 示範模式（沒接 GAS）只回傳壓縮後的本機圖片。
   */
  const uploadImage = useCallback(
    async (file: File, folder: string): Promise<string> => {
      const online = gasEnabled && authState === 'authenticated' && Boolean(passcode);
      const compressed = await compressImageFile(file, online ? 1600 : 640, online ? 0.82 : 0.7);
      if (!online || !passcode) return compressed.dataUrl;
      try {
        const uploaded = await uploadDrivePhotoToGas(
          {
            tripId: activeTrip.id,
            dayFolder: folder,
            fileName: compressed.fileName,
            mimeType: compressed.mimeType,
            base64Data: compressed.base64Data,
          },
          passcode
        );
        return uploaded.thumbnailUrl;
      } catch (err) {
        if (err instanceof GasAuthError) handleUnauthorized(err.message);
        throw err;
      }
    },
    [activeTrip.id, authState, gasEnabled, handleUnauthorized, passcode]
  );

  const uploadNoteImage = useCallback((file: File) => uploadImage(file, 'Notes'), [uploadImage]);
  const uploadStayImage = useCallback((file: File) => uploadImage(file, 'Stays'), [uploadImage]);
  const uploadItineraryImage = useCallback(
    (file: File) => uploadImage(file, 'ItineraryRefs'),
    [uploadImage]
  );

  return {
    isSharedSession,
    trips: data.trips,
    activeTrip,
    activeItinerary,
    activeAccommodations,
    activeExpenses,
    activeChecklist,
    pois,
    authState,
    passcode,
    authError,
    isUnlocking,
    openingShareLink,
    shareLinkError,
    retryShareLink,
    dismissShareLink,
    syncMode,
    isSyncing,
    pendingCount: pendingQueue.length,
    toast,
    showToast,
    selectTrip,
    createTrip,
    updateTrip,
    deleteTrip,
    unlockWithPasscode,
    enterGuestDemo,
    openLockScreen,
    lockAndLogout,
    handleUnauthorized,
    syncFromCloud,
    createItinerary,
    insertItinerary,
    updateItinerary,
    updateItineraryBatch,
    deleteItinerary,
    createAccommodation,
    updateAccommodation,
    deleteAccommodation,
    createExpense,
    updateExpense,
    deleteExpense,
    createChecklistItem,
    toggleChecklistItem,
    toggleChecklistMember,
    deleteChecklistItem,
    activeNotes,
    createNote,
    updateNote,
    updateNotesBatch,
    updateChecklistBatch,
    renameMember,
    removeMember,
    deleteNote,
    uploadNoteImage,
    uploadStayImage,
    uploadItineraryImage,
  };
}
