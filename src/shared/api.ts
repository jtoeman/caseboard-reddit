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
