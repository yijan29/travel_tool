import { useState } from 'react';
import { Check, Copy, Link2, RefreshCw, Share2, Unlink, X } from 'lucide-react';
import type { TripItem } from '../types/travel';
import { buildShareUrl, generateShareKey } from '../utils/share';

interface ShareTripModalProps {
  trip: TripItem;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
  onClose: () => void;
}

export function ShareTripModal({ trip, onUpdateTrip, onClose }: ShareTripModalProps) {
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const shareKey = (trip.share_key || '').trim();
  const shareUrl = shareKey ? buildShareUrl({ tripId: trip.id, key: shareKey }) : '';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const saveKey = async (nextKey: string) => {
    setSaving(true);
    try {
      await onUpdateTrip({ ...trip, share_key: nextKey });
      setCopied(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('複製這個連結：', shareUrl);
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: trip.name,
        text: `一起看「${trip.name}」的行程和記帳`,
        url: shareUrl,
      });
    } catch {
      // 使用者取消分享
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 text-lg font-bold text-slate-900">
            <Share2 className="h-5 w-5 text-teal-700" />
            分享旅程
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-3 text-sm font-semibold text-slate-800">{trip.name}</p>

        <ul className="mb-4 space-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
          <li>・拿到連結的人不需要通行碼，可以一起看和修改這個旅程的行程、住宿、記帳、打包清單和照片。</li>
          <li>・他們看不到你的其他旅程，也不能改旅程名稱、日期或刪除旅程。</li>
          <li>・任何拿到連結的人都能進來，請只傳給一起旅行的人。</li>
        </ul>

        {shareKey ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
              <Link2 className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-700 focus:outline-none"
                aria-label="分享連結"
              />
            </div>

            <div className={`grid gap-2 ${canNativeShare ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? '已複製' : '複製連結'}
              </button>
              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-700 py-2.5 text-sm font-bold text-teal-800 hover:bg-teal-50"
                >
                  <Share2 className="h-4 w-4" />
                  傳送給朋友
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm('產生新連結後，舊連結會立刻失效，已經在用的人需要你重新傳新連結。確定嗎？')) {
                    void saveKey(generateShareKey());
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                換一個新連結
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm('停止分享後，所有人用舊連結都進不來了。確定嗎？')) {
                    void saveKey('');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                停止分享
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveKey(generateShareKey())}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" />
            {saving ? '建立中…' : '建立分享連結'}
          </button>
        )}
      </div>
    </div>
  );
}
