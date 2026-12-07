import { context, redis } from '@devvit/web/server';
import type { Action } from '../../shared/game/types';
import type { DayOutcome } from '../../shared/game/stats';

// Per-player, per-day save: the list of actions, replayed by the server to rebuild the
// case. Versioned so the shape can change later.
// Redis key: cb:v1:u:<reddit user id>:d:<YYYY-MM-DD>
export type SavedDay = {
  v: 1;
  actions: Action[];
  finishedAt?: number; // ms, set once the case is closed
  onTime?: boolean; // closed on its own day (counts toward the streak)
};

const dayKey = (userId: string, dateKey: string) => `cb:v1:u:${userId}:d:${dateKey}`;
const tutorialKey = (userId: string) => `cb:v1:u:${userId}:tut`;
// Index of closed cases, one hash per player: field = date, value = "<onTime 1|0>:<score>".
// Redis key: cb:v1:u:<reddit user id>:days
const daysKey = (userId: string) => `cb:v1:u:${userId}:days`;

export function currentUserId(): string | undefined {
  return context.userId;
}

export async function loadDay(userId: string, dateKey: string): Promise<SavedDay | null> {
  const raw = await redis.get(dayKey(userId, dateKey));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SavedDay;
    return parsed.v === 1 && Array.isArray(parsed.actions) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveDay(userId: string, dateKey: string, saved: SavedDay): Promise<void> {
  await redis.set(dayKey(userId, dateKey), JSON.stringify(saved));
}

// Redis key: cb:v1:u:<reddit user id>:tut, "1" once the player has finished or closed How to play
export async function loadTutorialSeen(userId: string): Promise<boolean> {
  return (await redis.get(tutorialKey(userId))) === '1';
}

export async function saveTutorialSeen(userId: string): Promise<void> {
  await redis.set(tutorialKey(userId), '1');
}

export async function recordFinished(userId: string, dateKey: string, onTime: boolean, score: number): Promise<void> {
  await redis.hSet(daysKey(userId), { [dateKey]: `${onTime ? 1 : 0}:${score}` });
}

export async function loadFinished(userId: string): Promise<DayOutcome[]> {
  const all = await redis.hGetAll(daysKey(userId));
  return Object.entries(all).map(([dateKey, v]) => {
    const [onTime, score] = v.split(':');
    return { dateKey, onTime: onTime === '1', score: Number(score) || 0 };
  });
}

// Opt-in streak flair. Redis key: cb:v1:u:<reddit user id>:flair, "1" when on.
const flairKey = (userId: string) => `cb:v1:u:${userId}:flair`;
// Result comments. Redis key: cb:v1:posted:<YYYY-MM-DD>, hash of user id -> comment id.
const postedKey = (dateKey: string) => `cb:v1:posted:${dateKey}`;

export async function loadFlairPref(userId: string): Promise<boolean> {
  return (await redis.get(flairKey(userId))) === '1';
}

export async function saveFlairPref(userId: string, value: boolean): Promise<void> {
  await redis.set(flairKey(userId), value ? '1' : '0');
}

export async function loadPostedComment(userId: string, dateKey: string): Promise<string | undefined> {
  return redis.hGet(postedKey(dateKey), userId);
}

export async function savePostedComment(userId: string, dateKey: string, commentId: string): Promise<void> {
  await redis.hSet(postedKey(dateKey), { [userId]: commentId });
}
