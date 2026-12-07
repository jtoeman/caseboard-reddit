// Caseboard #1 is the first valid case in the sheet, then one number per calendar day,
// so a post title never changes if a broken day is fixed later [Owner, this session].
export const FIRST_CASE_DATE = '2026-09-24';

export const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

// en-CA formats as YYYY-MM-DD; the IANA zone handles daylight saving.
const ET_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// "Today" changes at midnight in New York, where the cases are written.
export function getTodayKey(now: Date = new Date()): string {
  return ET_DATE_FORMATTER.format(now);
}

export function addDays(dateKey: string, days: number): string {
  const t = new Date(`${dateKey}T00:00:00Z`).getTime() + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export function caseNumberFor(dateKey: string): number {
  const ms = new Date(`${dateKey}T00:00:00Z`).getTime() - new Date(`${FIRST_CASE_DATE}T00:00:00Z`).getTime();
  return Math.round(ms / 86400000) + 1;
}

// "Monday, Dec 7"
export function formatLongDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// "Dec 7, 2026"
export function formatShortDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Post title: "Caseboard #75: Monday, Dec 7"
export function postTitleFor(dateKey: string): string {
  return `Caseboard #${caseNumberFor(dateKey)}: ${formatLongDate(dateKey)}`;
}

// "Case 75: Thanksgiving" when the day has a theme, plain "Case 75" otherwise.
export function caseLabel(dateKey: string, theme: string): string {
  const n = caseNumberFor(dateKey);
  return theme ? `Case ${n}: ${theme}` : `Case ${n}`;
}

// Seconds until the next midnight in New York, when the next case opens.
export function secondsUntilMidnightET(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const elapsed = (get('hour') % 24) * 3600 + get('minute') * 60 + get('second');
  return 86400 - elapsed;
}

export function formatCountdown(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return 'less than a minute';
}
