import { context, redis } from '@devvit/web/server';
import type { Action } from '../../shared/game/types';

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
