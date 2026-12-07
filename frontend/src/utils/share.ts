/**
 * 單一旅程分享連結。
 * 連結格式：{網站}/#trip={tripId}&key={shareKey}
 * 金鑰放在 # 之後，不會送到 GitHub Pages 伺服器。
 * 開啟後 App 以「share:{tripId}:{shareKey}」作為通行碼呼叫 GAS，GAS 只允許存取該旅程。
 */

const SHARE_TOKEN_PREFIX = 'share:';

export interface ShareCredential {
  tripId: string;
  key: string;
}

export function buildShareToken(cred: ShareCredential): string {
  return `${SHARE_TOKEN_PREFIX}${cred.tripId}:${cred.key}`;
}

/** 通行碼若是分享憑證就解析出旅程與金鑰，否則回傳 null（代表旅程主人） */
export function parseShareToken(token: string | null | undefined): ShareCredential | null {
  if (!token || !token.startsWith(SHARE_TOKEN_PREFIX)) return null;
  const rest = token.slice(SHARE_TOKEN_PREFIX.length);
  const sep = rest.lastIndexOf(':');
  if (sep <= 0) return null;
  const tripId = rest.slice(0, sep);
  const key = rest.slice(sep + 1);
  return tripId && key ? { tripId, key } : null;
}

export function readShareLinkFromLocation(): ShareCredential | null {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const tripId = (params.get('trip') || '').trim();
  const key = (params.get('key') || '').trim();
  return tripId && key ? { tripId, key } : null;
}

/** 讀完分享連結後把 # 參數從網址列拿掉，避免被截圖或再轉傳 */
export function clearShareLinkFromLocation(): void {
  const { pathname, search } = window.location;
  window.history.replaceState(null, '', `${pathname}${search}`);
}

export function buildShareUrl(cred: ShareCredential): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL || '/'}`;
  const params = new URLSearchParams({ trip: cred.tripId, key: cred.key });
  return `${base}#${params.toString()}`;
}

/** 128-bit 隨機金鑰，base64url 編碼（22 字元） */
export function generateShareKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
