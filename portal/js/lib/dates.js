// Dates are stored as plain "YYYY-MM-DD" strings in the studio's time zone, so a due date means the
// same day for everyone. Helpers here never shift a date across time zones.
import { studioTimeZone } from '../config.js';

const DAY = 86400000;

export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: studioTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const toUTC = (iso) => Date.parse(`${iso}T00:00:00Z`);
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * DAY);
export const diffDays = (a, b) => Math.round((toUTC(a) - toUTC(b)) / DAY);
export const weekday = (iso) => (new Date(toUTC(iso)).getUTCDay() + 6) % 7; // Monday = 0
export const startOfWeek = (iso) => addDays(iso, -weekday(iso));
export const isWeekend = (iso) => weekday(iso) >= 5;
export const isValid = (iso) => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(toUTC(iso));
export const fromMillis = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: studioTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

export function fmt(iso, opts = { month: 'short', day: 'numeric' }) {
  if (!iso) return '';
  return new Date(toUTC(iso)).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
}
export const fmtLong = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' });
export const fmtFull = (iso) => fmt(iso, { month: 'short', day: 'numeric', year: 'numeric' });

/** Short, human due label: "Today", "Tomorrow", "Fri", "Dec 12", "3d late". */
export function dueText(iso, now = today()) {
  if (!iso) return '';
  const d = diffDays(iso, now);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d}d late`;
  if (d < 7) return fmt(iso, { weekday: 'short' });
  return fmt(iso, iso.slice(0, 4) === now.slice(0, 4) ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtMinutes(min) {
  if (!min) return '0m';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export function fmtAgo(ms) {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const d = Math.round(s / 86400);
  return d < 30 ? `${d}d ago` : fmtFull(fromMillis(ms));
}
