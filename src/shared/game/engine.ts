// The Caseboard turn engine, ported line for line from the web game's index.html
// (freshState, turnBudget, skipMootClues, endTurn, onTileTap, computeTally, restoreRun_).
// It needs the answers, so on Reddit only the server runs it: the client sends one
// action at a time and gets back a PublicView.
import type { Action, CaseData, DotSegment, Mark, PublicView, Tally, TurnRow } from './types';
import { PROCEED } from './types';

type WordItem = { w: string; type: 'target' | 'double' | 'neutral' };
type Clue = { label: string; count: number; words?: string[]; word?: string };

type State = {
  clueIndex: number;
  guessesThisTurn: number;
  missedThisTurn: boolean; // a miss this turn grants exactly one bonus guess
  foundCount: number;
  revealed: Record<string, Exclude<Mark, 'skip'>>;
  clues: Clue[]; // grows once with the follow-up clues after the opening round
  fallbackAppended: boolean;
  turnLog: TurnRow[];
  currentMarks: Mark[];
  currentTurnWords: string[];
  openMarks: Mark[]; // guesses made after every scripted clue is used
  over: boolean;
};

export type Game = {
  words: WordItem[];
  startingClues: Clue[];
  fallbackClues: Clue[];
  totalTargets: number;
  state: State;
  actions: Action[];
};

export function newGame(p: CaseData): Game {
  const words: WordItem[] = p.words.map((w) => ({
    w,
    type: p.targets.includes(w) ? 'target' : p.doubleCost.includes(w) ? 'double' : 'neutral',
  }));
  const startingClues = p.openingClues.map((c) => ({ label: c.label, count: c.count, words: c.words }));
  const fallbackClues = p.followupClues.map((c) => ({ label: c.label, count: 1, word: c.words[0] ?? '' }));
  return {
    words,
    startingClues,
    fallbackClues,
    totalTargets: words.filter((x) => x.type === 'target').length,
    state: {
      clueIndex: 0,
      guessesThisTurn: 0,
      missedThisTurn: false,
      foundCount: 0,
      revealed: {},
      clues: startingClues.slice(),
      fallbackAppended: false,
      turnLog: [],
      currentMarks: [],
      currentTurnWords: [],
      openMarks: [],
      over: false,
    },
    actions: [],
  };
}

// A turn's guess budget is the clue's count, plus one once a guess has been missed this turn.
function turnBudget(g: Game, clue: Clue): number {
  return clue.count + (g.state.missedThisTurn ? 1 : 0);
}

// Skip any follow-up clue whose word was already found by an earlier lucky guess.
function skipMootClues(g: Game): void {
  const s = g.state;
  while (s.clueIndex < s.clues.length) {
    const c = s.clues[s.clueIndex];
    if (c?.word && s.revealed[c.word] === 'hit') s.clueIndex += 1;
    else break;
  }
}

function endTurn(g: Game): void {
  const s = g.state;
  const clue = s.clues[s.clueIndex];
  if (!clue) return;
  const marksForLog: Mark[] = s.currentMarks.length ? s.currentMarks.slice() : ['skip'];
  s.turnLog.push({ label: clue.label, count: clue.count, marks: marksForLog });
  s.currentMarks = [];
  s.currentTurnWords = [];
  s.guessesThisTurn = 0;
  s.missedThisTurn = false;
  s.clueIndex += 1;

  if (!s.fallbackAppended && s.clueIndex >= g.startingClues.length) {
    s.fallbackAppended = true;
    const remaining = g.fallbackClues.filter((c) => c.word === undefined || s.revealed[c.word] !== 'hit');
    s.clues = s.clues.concat(remaining);
  }
  skipMootClues(g);

  if (s.foundCount >= g.totalTargets) s.over = true;
}

// Returns the mark for the tapped word, or null if the tap changed nothing.
function onTileTap(g: Game, i: number): Exclude<Mark, 'skip'> | null {
  const s = g.state;
  if (s.over) return null;
  const item = g.words[i];
  if (!item || s.revealed[item.w]) return null;
  g.actions.push(i);
  const outOfClues = s.clueIndex >= s.clues.length;
  const clue = outOfClues ? null : (s.clues[s.clueIndex] ?? null);

  if (item.type === 'target') {
    s.revealed[item.w] = 'hit';
    s.foundCount += 1;
    if (!clue) {
      s.openMarks.push('hit');
      if (s.foundCount >= g.totalTargets) s.over = true;
    } else {
      s.currentMarks.push('hit');
      s.currentTurnWords.push(item.w);
      s.guessesThisTurn += 1;
      if (s.foundCount >= g.totalTargets) endTurn(g);
      else if (s.guessesThisTurn >= turnBudget(g, clue)) endTurn(g);
    }
    return 'hit';
  }

  const mark = item.type === 'double' ? 'double' : 'miss';
  s.revealed[item.w] = mark;
  if (!clue) {
    s.openMarks.push(mark);
  } else {
    s.currentMarks.push(mark);
    s.currentTurnWords.push(item.w);
    s.guessesThisTurn += 1;
    s.missedThisTurn = true;
    if (s.guessesThisTurn >= turnBudget(g, clue)) endTurn(g);
  }
  return mark;
}

function proceed(g: Game): boolean {
  const s = g.state;
  if (s.over || s.clueIndex >= s.clues.length) return false;
  g.actions.push(PROCEED);
  endTurn(g);
  return true;
}

export type ApplyResult = { changed: boolean; mark: Exclude<Mark, 'skip'> | null };

// Applies one action. Actions that cannot apply (a revealed tile, Proceed with no
// clue left, anything after the case is closed) change nothing and are not recorded.
export function applyAction(g: Game, a: Action): ApplyResult {
  if (a === PROCEED) return { changed: proceed(g), mark: null };
  if (!Number.isInteger(a) || a < 0 || a >= g.words.length) return { changed: false, mark: null };
  const mark = onTileTap(g, a);
  return { changed: mark !== null, mark };
}

// Rebuilds a game from a saved action list, the same way the web game restored a run.
export function replay(p: CaseData, actions: readonly Action[]): Game {
  const g = newGame(p);
  for (const a of actions) {
    if (g.state.over) break;
    applyAction(g, a);
  }
  return g;
}

export function computeTally(turnLog: TurnRow[], openMarks: Mark[]): Tally {
  const all = turnLog.flatMap((t) => t.marks).concat(openMarks);
  const cluesUsed = turnLog.length;
  const plainMisses = all.filter((m) => m === 'miss').length;
  const doubleMisses = all.filter((m) => m === 'double').length;
  return { cluesUsed, plainMisses, doubleMisses, score: cluesUsed + plainMisses + doubleMisses * 2 };
}

function shortfallOf(marks: Mark[] | undefined): DotSegment['shortfall'] {
  if (!marks) return '';
  if (marks.includes('double')) return 'double';
  if (marks.includes('miss')) return 'miss';
  if (marks.includes('skip')) return 'skip';
  return '';
}

export function publicView(g: Game): PublicView {
  const s = g.state;
  const outOfClues = s.clueIndex >= s.clues.length;
  const inFollowup = s.clueIndex >= g.startingClues.length;
  const clue = !s.over && !outOfClues ? (s.clues[s.clueIndex] ?? null) : null;
  const inOpening = s.clueIndex < g.startingClues.length && !s.over;

  let roundLabel = 'open';
  if (s.over) roundLabel = 'done';
  else if (clue && inFollowup) {
    roundLabel = `Follow-up Round ${s.clueIndex - g.startingClues.length + 1} of ${s.clues.length - g.startingClues.length}`;
  } else if (clue) {
    roundLabel = `Opening Round ${s.clueIndex + 1} of ${g.startingClues.length}`;
  }

  const dots: DotSegment[] = g.startingClues.map((c, ci) => ({
    count: c.count,
    found: (c.words ?? []).filter((w) => s.revealed[w] === 'hit').length,
    shortfall: shortfallOf(s.turnLog[ci]?.marks),
    current: inOpening && ci === s.clueIndex,
  }));

  return {
    words: g.words.map((x) => x.w),
    revealed: g.words.map((x) => s.revealed[x.w] ?? null),
    currentTurn: g.words.map((x) => Boolean(s.revealed[x.w]) && s.currentTurnWords.includes(x.w)),
    over: s.over,
    phase: s.over ? 'over' : clue ? (inFollowup ? 'followup' : 'opening') : 'open',
    clueIndex: s.clueIndex,
    clue: clue ? { label: clue.label, count: clue.count } : null,
    roundLabel,
    guessesThisTurn: s.guessesThisTurn,
    budget: clue ? turnBudget(g, clue) : 0,
    foundCount: s.foundCount,
    totalTargets: g.totalTargets,
    dots,
    turnLog: s.turnLog.map((t) => ({ ...t, marks: t.marks.slice() })),
    openMarks: s.openMarks.slice(),
    tally: computeTally(s.turnLog, s.openMarks),
    actionCount: g.actions.length,
  };
}
