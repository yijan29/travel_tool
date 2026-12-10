import { AlertCircle, Compass, KeyRound, Loader2, RefreshCw, Users } from 'lucide-react';

interface ShareOpeningScreenProps {
  /** null＝還在開；auth＝連結失效；network＝連不上 */
  error: 'auth' | 'network' | null;
  isOpening: boolean;
  onRetry: () => void;
  /** 改用通行碼登入（旅程主人自己） */
  onUsePasscode: () => void;
}

/** 從分享連結進來時顯示：正在開啟朋友分享的旅程，不跳輸入通行碼 */
export function ShareOpeningScreen({
  error,
  isOpening,
  onRetry,
  onUsePasscode,
}: ShareOpeningScreenProps) {
  const failed = error !== null && !isOpening;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-900 via-ink-900 to-ink-950 px-5 py-10 text-white">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/95 p-6 text-center text-ink-900 shadow-2xl backdrop-blur-md">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-md">
          <Compass className="h-8 w-8" />
        </div>
        <p className="mx-auto mb-2 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
          <Users className="h-3 w-3" />
          朋友分享的旅程
        </p>

        {!failed ? (
          <div role="status" className="space-y-2">
            <h1 className="text-lg font-black">正在開啟旅程…</h1>
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-700" />
            <p className="text-xs leading-relaxed text-ink-500">
              第一次開啟要從雲端載入行程，約需幾秒鐘。
              <br />
              之後在這支手機上就會直接打開。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <h1 className="text-lg font-black">打不開這個分享連結</h1>
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-left text-xs leading-relaxed text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {error === 'auth'
                  ? '這個連結已經失效，可能是旅程主人停止分享或換了新連結。請向旅程主人要最新的連結。'
                  : '連不上雲端，請確認網路後再試一次。'}
              </span>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-brand-800"
            >
              <RefreshCw className="h-4 w-4" />
              重試
            </button>
            <button
              type="button"
              onClick={onUsePasscode}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-ink-200 bg-ink-50 py-2.5 text-xs font-bold text-ink-700 hover:bg-ink-100"
            >
              <KeyRound className="h-4 w-4" />
              我是旅程主人，用通行碼登入
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
