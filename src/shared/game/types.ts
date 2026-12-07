// One day's case, exactly as scripts/build-cases.mjs writes it. Only the server ever
// holds one of these: it contains the answers.
export type CaseData = {
  date: string;
  words: string[]; // 25, in board order
  targets: string[]; // 8
  doubleCost: string[]; // 2 Red Herrings
  openingClues: { label: string; count: number; words: string[] }[];
  followupClues: { label: string; words: string[] }[];
  theme: string;
};

// What a guess turned out to be. "skip" is a turn ended with no guesses.
export type Mark = 'hit' | 'miss' | 'double' | 'skip';

// A saved play is a list of actions: a board index (0 to 24) for a tap, -1 for "Proceed".
export type Action = number;
export const PROCEED: Action = -1;

export type Tally = {
  cluesUsed: number;
  plainMisses: number;
  doubleMisses: number;
  score: number;
};

export type TurnRow = { label: string; count: number; marks: Mark[] };

// One segment of dots under the opening clues: counts only, never which words.
export type DotSegment = {
  count: number;
  found: number;
  shortfall: '' | 'double' | 'miss' | 'skip';
  current: boolean;
};

// Everything the client may know about a case in progress. No answers: only the
// words already revealed carry a mark.
export type PublicView = {
  words: string[];
  revealed: (Exclude<Mark, 'skip'> | null)[];
  currentTurn: boolean[];
  over: boolean;
  phase: 'opening' | 'followup' | 'open' | 'over';
  clueIndex: number;
  clue: { label: string; count: number } | null;
  roundLabel: string;
  guessesThisTurn: number;
  budget: number;
  foundCount: number;
  totalTargets: number;
  dots: DotSegment[];
  turnLog: TurnRow[];
  openMarks: Mark[];
  tally: Tally;
  actionCount: number;
};
