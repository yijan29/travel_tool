import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { LockScreen } from './components/LockScreen';
import { ShareOpeningScreen } from './components/ShareOpeningScreen';
import { PostcardHero } from './components/PostcardHero';
import { ShareTripModal } from './components/ShareTripModal';
import {
  getCountryFlag,
  TripManagerModal,
} from './components/TripManagerModal';
import { useTravelData } from './hooks/useTravelData';
import { ItineraryPage } from './pages/ItineraryPage';
import { MapPoiPage } from './pages/MapPoiPage';
import { NotebookPage } from './pages/NotebookPage';
import { BudgetPage } from './pages/BudgetPage';
import { PhraseCards } from './components/PhraseCards';
import type { TabKey } from './types/travel';
import { isNaverCountry, NaverAvailableContext } from './utils/mapApp';
import { checkForAppUpdate } from './utils/pwaUpdate';

const TAB_TITLES: Record<TabKey, string> = {
  itinerary: '行程、交通與住宿',
  map: '地圖與景點探索池',
  phrases: '會話卡與住宿地址',
  budget: '個人記帳與分帳',
  notebook: '備忘錄、購物與打包清單',
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('itinerary');
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [persistentError, setPersistentError] = useState<string | null>(null);
  const [copiedBannerError, setCopiedBannerError] = useState(false);

  const {
    trips,
    isSharedSession,
    activeTrip,
    activeItinerary,
    activeAccommodations,
    activeExpenses,
    activeChecklist,
    pois,
    authState,
    authError,
    isUnlocking,
    openingShareLink,
    shareLinkError,
    retryShareLink,
    dismissShareLink,
    syncMode,
    isSyncing,
    pendingCount,
    toast,
    selectTrip,
    createTrip,
    updateTrip,
    deleteTrip,
    unlockWithPasscode,
    enterGuestDemo,
    openLockScreen,
    lockAndLogout,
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
  } = useTravelData();

  const handleSelectTrip = (tripId: string) => {
    selectTrip(tripId);
    setSelectedDay(1);
  };

  const handleChangeTripTimeZone = (tzId: string) => {
    void updateTrip({ ...activeTrip, timezone: tzId });
  };

  const handleCopyBannerError = async () => {
    if (!persistentError) return;
    try {
      await navigator.clipboard.writeText(persistentError);
      setCopiedBannerError(true);
      setTimeout(() => setCopiedBannerError(false), 2000);
    } catch {
      // ignore
    }
  };

  // 從分享連結進來：顯示「正在開啟旅程」，不要先跳出輸入通行碼
  if (authState === 'locked' && openingShareLink) {
    return (
      <ShareOpeningScreen
        error={shareLinkError}
        isOpening={isUnlocking}
        onRetry={retryShareLink}
        onUsePasscode={dismissShareLink}
      />
    );
  }

  if (authState === 'locked') {
    return (
      <LockScreen
        error={authError}
        isUnlocking={isUnlocking}
        onUnlock={unlockWithPasscode}
        onEnterGuestDemo={enterGuestDemo}
      />
    );
  }

  return (
    <NaverAvailableContext.Provider value={isNaverCountry(activeTrip.country_code)}>
    <div className="min-h-screen bg-ink-50 pb-24">
      {/* Sticky App Header with Multi-Trip Switcher */}
      <header className="sticky top-0 z-20 border-b-2 border-ink-900 bg-brand-700 text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setTripModalOpen(true)}
            className="flex min-w-0 items-center gap-2.5 rounded-2xl pr-2 text-left transition hover:bg-white/10"
            title={isSharedSession ? '管理這趟旅程' : '切換或管理旅程'}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-white/80 bg-brand-800 text-lg text-white">
              {getCountryFlag(activeTrip.country_code)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h1 className="truncate text-sm font-extrabold leading-tight text-white">
                  {activeTrip.name}
                </h1>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-brand-50" />
              </div>
              <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-brand-50">
                {isSharedSession && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                    <Users className="h-2.5 w-2.5" />
                    共享旅程
                  </span>
                )}
                {TAB_TITLES[activeTab]}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                syncMode === 'synced'
                  ? 'bg-emerald-50 text-emerald-700'
                  : syncMode === 'offline'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-ink-100 text-ink-600'
              }`}
            >
              {syncMode === 'synced' ? (
                <Cloud className="h-3.5 w-3.5" />
              ) : syncMode === 'offline' ? (
                <CloudOff className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {pendingCount > 0
                ? `待同步 ${pendingCount}`
                : syncMode === 'synced'
                  ? '已同步'
                  : syncMode === 'offline'
                    ? '離線快取'
                    : '示範資料'}
            </span>

            {authState === 'authenticated' && (
              <>
                {!isSharedSession && (
                  <button
                    type="button"
                    onClick={() => setShareModalOpen(true)}
                    title="分享這個旅程給旅伴"
                    className="rounded-xl border border-white/30 p-2 text-white hover:bg-white/10"
                    aria-label="分享旅程"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void checkForAppUpdate();
                    void syncFromCloud(false);
                  }}
                  disabled={isSyncing}
                  title="重新與 Google Sheets 同步並檢查 PWA 新版本"
                  className="rounded-xl border border-white/30 p-2 text-white hover:bg-white/10 disabled:opacity-50"
                  aria-label="重新同步並檢查更新"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${isSyncing ? 'animate-spin text-retro-gold' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        isSharedSession
                          ? '確定要離開這個分享的旅程嗎？之後要再用分享連結才能進來。'
                          : '確定要鎖定登出並清除此裝置的私人行程快取嗎？'
                      )
                    ) {
                      lockAndLogout();
                    }
                  }}
                  title={isSharedSession ? '離開分享的旅程' : '鎖定登出'}
                  className="rounded-xl border border-white/30 p-2 text-white hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="鎖定登出"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            )}

            {authState === 'guest' && (
              <button
                type="button"
                onClick={openLockScreen}
                className="inline-flex items-center gap-1 rounded-xl bg-retro-red px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-retro-tomato"
              >
                <KeyRound className="h-3.5 w-3.5" />
                解鎖
              </button>
            )}
          </div>
        </div>
      </header>

      <PostcardHero trip={activeTrip} />

      {/* Main Content */}
      <main className="mx-auto max-w-xl px-4 py-4">
        {persistentError && (
          <div
            role="alert"
            className="mb-4 space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <p className="select-all break-all font-medium leading-relaxed">
                  {persistentError}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPersistentError(null)}
                className="shrink-0 rounded-lg p-1 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
                aria-label="關閉錯誤訊息"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopyBannerError}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
              >
                {copiedBannerError ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedBannerError ? '已複製' : '複製錯誤訊息'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'itinerary' && (
          <ItineraryPage
            activeTrip={activeTrip}
            items={activeItinerary}
            accommodations={activeAccommodations}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onChangeTripTimeZone={handleChangeTripTimeZone}
            onCreate={createItinerary}
            onUpdate={updateItinerary}
            onReorder={updateItineraryBatch}
            onUploadImage={uploadItineraryImage}
            onDelete={deleteItinerary}
            onCreateStay={createAccommodation}
            onUpdateStay={updateAccommodation}
            onDeleteStay={deleteAccommodation}
            onUploadStayImage={uploadStayImage}
          />
        )}

        {activeTab === 'map' && (
          <MapPoiPage
            activeTrip={activeTrip}
            itinerary={activeItinerary}
            accommodations={activeAccommodations}
            pois={pois}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onAddPoiToDay={createItinerary}
            onUpdateItineraryBatch={updateItineraryBatch}
            onInsertItinerary={insertItinerary}
          />
        )}

        {activeTab === 'phrases' && (
          <PhraseCards
            activeTrip={activeTrip}
            phrases={activeNotes.filter((n) => n.type === 'phrase')}
            accommodations={activeAccommodations}
            onCreate={createNote}
            onUpdate={updateNote}
            onDelete={deleteNote}
            onUploadImage={uploadNoteImage}
          />
        )}

        {activeTab === 'budget' && (
          <BudgetPage
            activeTrip={activeTrip}
            expenses={activeExpenses}
            selectedDay={selectedDay}
            onCreate={createExpense}
            onUpdate={updateExpense}
            onDelete={deleteExpense}
            onUpdateTrip={updateTrip}
          />
        )}

        {activeTab === 'notebook' && (
          <NotebookPage
            activeTrip={activeTrip}
            notes={activeNotes.filter((n) => n.type !== 'phrase')}
            onCreate={createNote}
            onUpdate={updateNote}
            onReorder={updateNotesBatch}
            onDelete={deleteNote}
            onUploadImage={uploadNoteImage}
            packing={{
              checklist: activeChecklist,
              onCreateChecklist: createChecklistItem,
              onToggleChecklist: toggleChecklistItem,
              onToggleChecklistMember: toggleChecklistMember,
              onUpdateTrip: updateTrip,
              onDeleteChecklist: deleteChecklistItem,
              onUpdateChecklist: (item) => updateChecklistBatch([item]),
              onReorderChecklist: updateChecklistBatch,
            }}
          />
        )}

      </main>

      {/* Multi-Trip Manager Modal */}
      {shareModalOpen && !isSharedSession && (
        <ShareTripModal
          trip={activeTrip}
          onUpdateTrip={updateTrip}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {tripModalOpen && (
        <TripManagerModal
          trips={trips}
          activeTripId={activeTrip.id}
          onSelectTrip={handleSelectTrip}
          onCreateTrip={async (trip, applyTpl) => {
            await createTrip(trip, applyTpl);
            setSelectedDay(1);
          }}
          onUpdateTrip={updateTrip}
          onRenameMember={renameMember}
          onRemoveMember={removeMember}
          sharedMode={isSharedSession}
          onDeleteTrip={async (tripId) => {
            await deleteTrip(tripId);
            setSelectedDay(1);
          }}
          onClose={() => setTripModalOpen(false)}
        />
      )}


      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed bottom-20 inset-x-0 z-40 mx-auto flex max-w-md justify-center px-4">
          <div className="rounded-full bg-ink-900/95 px-4 py-2 text-xs font-semibold text-white shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <BottomNav activeTab={activeTab} onChange={setActiveTab} />
    </div>
    </NaverAvailableContext.Provider>
  );
}

export default App;
