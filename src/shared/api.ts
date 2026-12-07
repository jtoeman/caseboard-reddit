import type { Action, Mark, PublicView } from './game/types';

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
};

export type ErrorResponse = { type: 'error'; message: string };
