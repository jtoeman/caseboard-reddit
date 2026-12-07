import type { Action, Mark, PublicView } from './game/types';
import type { PersonalStats } from './game/stats';

// What the client may know about a case. Never the answers: only what the player
// has already revealed.
export type StateResponse = {
  type: 'state';
  dateKey: string;
  todayKey: string;
  isToday: boolean;
  caseNumber: number;
  caseLabel: string;
  longDate: string;
  username: string | null;
  signedIn: boolean;
  build: string;
  view: PublicView;
  // Signed in and this player already posted their result comment for this day.
  posted: boolean;
  // Signed-in players, once this case is closed. Null otherwise.
  stats: PersonalStats | null;
  // Signed-in players: stored in Redis. Signed out: always false (the client also checks local storage).
  tutorialSeen: boolean;
};

export type ActionRequest = {
  dateKey: string;
  // A board index (0 to 24) for a tap, -1 for "Proceed to next clue".
  action: Action;
  // Only used when signed out (nothing is saved on the server): the actions so far.
  prior?: Action[];
};

export type ActionResponse = {
  type: 'result';
  changed: boolean;
  mark: Exclude<Mark, 'skip'> | null;
  view: PublicView;
  stats: PersonalStats | null;
};

export type StatsResponse = {
  type: 'stats';
  signedIn: boolean;
  stats: PersonalStats;
  flairOn: boolean;
};

export type ArchiveDay = {
  dateKey: string;
  caseNumber: number;
  theme: string;
  // This player's score once the case is closed, null if not closed (or signed out).
  score: number | null;
};

export type ArchiveResponse = {
  type: 'archive';
  todayKey: string;
  signedIn: boolean;
  days: ArchiveDay[]; // every playable day, newest first
  stats: PersonalStats;
};

export type ErrorResponse = { type: 'error'; message: string };

export type LeaderboardEntry = { rank: number; username: string; score: number; misses: number };

export type LeaderboardResponse = {
  type: 'leaderboard';
  dateKey: string;
  locked: boolean; // true until this player has closed the case
  total: number; // players who closed it on the day
  entries: LeaderboardEntry[]; // top 10
  you: LeaderboardEntry | null;
};

export type PostResultRequest = { dateKey: string };

export type PostResultResponse = {
  type: 'post-result';
  status: 'posted' | 'already' | 'no-post' | 'fallback';
  message: string;
};

export type FlairRequest = { enabled: boolean };

export type FlairResponse = { type: 'flair'; enabled: boolean; ok: boolean; message: string };

// What the inline feed view shows: no words, no clues.
export type SplashResponse = {
  type: 'splash';
  dateKey: string;
  isToday: boolean;
  caseNumber: number;
  caseLabel: string;
  longDate: string;
  signedIn: boolean;
  status: 'new' | 'playing' | 'closed';
  found: number;
  totalTargets: number;
  score: number | null;
  rank: number | null;
  closedToday: number; // players who closed this case on its day
  streak: number;
  build: string;
};
