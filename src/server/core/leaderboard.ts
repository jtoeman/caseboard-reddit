import { redis } from '@devvit/web/server';
import { FIRST_CASE_DATE } from '../../shared/game/dates';
import type { LeaderboardEntry, LeaderboardResponse } from '../../shared/api';

// One sorted set per day, member = Reddit username, lower packed number = better rank.
// Redis key: cb:v1:lb:<YYYY-MM-DD>
// Only cases closed on their own day are entered, once per player.
//
// The packed number holds three things so Redis sorts them for us [Owner, prompt]:
//   score        (lower is better)
//   misses       (fewer is better: plain misses plus Red Herring misses)
//   finish time  (earlier is better, seconds since the first case)
// packed = score * 1e12 + misses * 1e10 + finishSeconds
const lbKey = (dateKey: string) => `cb:v1:lb:${dateKey}`;
const SCORE_STEP = 1e12;
const MISS_STEP = 1e10;
const EPOCH_MS = new Date(`${FIRST_CASE_DATE}T00:00:00Z`).getTime();

export function packScore(score: number, misses: number, finishedAtMs: number): number {
  const finishSec = Math.max(0, Math.min(MISS_STEP - 1, Math.floor((finishedAtMs - EPOCH_MS) / 1000)));
  return score * SCORE_STEP + Math.min(misses, 99) * MISS_STEP + finishSec;
}

export function unpackScore(packed: number): { score: number; misses: number } {
  const score = Math.floor(packed / SCORE_STEP);
  const misses = Math.floor((packed - score * SCORE_STEP) / MISS_STEP);
  return { score, misses };
}

export async function recordScore(username: string, dateKey: string, score: number, misses: number, finishedAtMs: number): Promise<void> {
  const key = lbKey(dateKey);
  if ((await redis.zScore(key, username)) !== undefined) return;
  await redis.zAdd(key, { member: username, score: packScore(score, misses, finishedAtMs) });
}

export async function loadLeaderboard(dateKey: string, username: string | null): Promise<LeaderboardResponse> {
  const key = lbKey(dateKey);
  const total = await redis.zCard(key);
  const top = await redis.zRange(key, 0, 9, { by: 'rank' });
  const entries: LeaderboardEntry[] = top.map((row, i) => ({ rank: i + 1, username: row.member, ...unpackScore(row.score) }));

  let you: LeaderboardEntry | null = null;
  if (username) {
    const mine = await redis.zScore(key, username);
    const rank = await redis.zRank(key, username);
    if (mine !== undefined && rank !== undefined) you = { rank: rank + 1, username, ...unpackScore(mine) };
  }
  return { type: 'leaderboard', dateKey, locked: false, total, entries, you };
}

// How many players closed this case on its day.
export async function finishedCount(dateKey: string): Promise<number> {
  return redis.zCard(lbKey(dateKey));
}
