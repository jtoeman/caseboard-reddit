import type { CaseData } from '../../shared/game/types';
import { DATE_KEY_RE, FIRST_CASE_DATE, getTodayKey } from '../../shared/game/dates';

// One file per day, made by scripts/build-cases.mjs. These stay in the server bundle:
// the client only ever gets a PublicView of today's or a past case through /api/.
const modules = import.meta.glob<CaseData>('../data/cases/*.json', { eager: true, import: 'default' });

const cases = new Map<string, CaseData>();
for (const c of Object.values(modules)) cases.set(c.date, c);

export function todayKey(): string {
  return getTodayKey();
}

export type CaseLookup = { ok: true; data: CaseData } | { ok: false; message: string };

// Only today's case and past cases can be played. Never a future day.
export function findCase(dateKey: string): CaseLookup {
  if (!DATE_KEY_RE.test(dateKey)) return { ok: false, message: 'That case date is not valid.' };
  if (dateKey < FIRST_CASE_DATE) return { ok: false, message: 'That case is not in the Archive.' };
  if (dateKey > todayKey()) return { ok: false, message: 'That case is not open yet.' };
  const data = cases.get(dateKey);
  if (!data) return { ok: false, message: 'There is no case for that day.' };
  return { ok: true, data };
}

// Every playable day (first case through today) that has a case, newest first.
export function playableDates(): string[] {
  const today = todayKey();
  return [...cases.keys()].filter((d) => d >= FIRST_CASE_DATE && d <= today).sort().reverse();
}

export function themeFor(dateKey: string): string {
  return cases.get(dateKey)?.theme ?? '';
}
