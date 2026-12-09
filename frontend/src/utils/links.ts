/** 連結欄可放多個網址，一行一個 */
export function splitLinks(text: string | null | undefined): string[] {
  return String(text ?? '')
    .split('\n')
    .map((u) => u.trim())
    .filter(Boolean);
}

/** 沒寫 http(s):// 的網址自動補上 https:// */
export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** 顯示用的網站名稱（去掉 www.） */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
