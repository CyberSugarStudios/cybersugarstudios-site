export const rid = (n = 10) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
};

export const cx = (...xs) => xs.filter(Boolean).join(' ');

export const byKey = (arr, key = 'id') => Object.fromEntries(arr.map((x) => [x[key], x]));

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function hashColor(s = '') {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `c${(h % 4) + 1}`;
}

export const firstName = (name = '') => name.trim().split(/\s+/)[0] || name;

/** Pulls a Google Drive folder or file ID out of a pasted link (or returns the input if it already is one). */
export function driveId(urlOrId = '') {
  const s = urlOrId.trim();
  const m = s.match(/\/folders\/([\w-]{10,})/) || s.match(/\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(s) ? s : '';
}

export const isGoogleUrl = (u = '') => /^https:\/\/(drive|docs)\.google\.com\//.test(u.trim());

export function safeUrl(u = '') {
  try {
    const url = new URL(u.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch { return ''; }
}

export function storageGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
}
export function storageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: fine */ }
}

/** "A", "A and B", or "A, B, and C". */
export const andList = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);

export const sum = (xs) => xs.reduce((a, b) => a + b, 0);
