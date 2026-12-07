import { addDays } from './dates';

// One closed case. Every case ends with all 8 words found, so there is no win or loss:
// what counts is the score, and whether it was closed on its own day.
export type DayOutcome = {
  dateKey: string;
  onTime: boolean; // closed on its own day (counts toward the streak)
  score: number;
};

export type PersonalStats = {
  v: 1;
  played: number; // cases closed, Archive plays included
  currentStreak: number;
  maxStreak: number;
  averageScore: number | null; // one decimal
  bestScore: number | null;
};

// Streaks count days whose case was closed on that day. Archive plays (a past case,
// or an old post opened later) never count, same as the web game. The current streak
// walks back from today; if today isn't closed yet that is not a break.
export function computeStats(outcomes: DayOutcome[], todayKey: string): PersonalStats {
  const streakDays = new Set(outcomes.filter((o) => o.onTime).map((o) => o.dateKey));

  let cursor = todayKey;
  if (!streakDays.has(cursor)) cursor = addDays(cursor, -1);
  let currentStreak = 0;
  while (streakDays.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  let maxStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const date of [...streakDays].sort()) {
    run = prev && addDays(prev, 1) === date ? run + 1 : 1;
    maxStreak = Math.max(maxStreak, run);
    prev = date;
  }

  const scores = outcomes.map((o) => o.score);
  const averageScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
  const bestScore = scores.length ? Math.min(...scores) : null;
  return { v: 1, played: outcomes.length, currentStreak, maxStreak, averageScore, bestScore };
}
