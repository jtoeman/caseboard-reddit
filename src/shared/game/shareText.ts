import type { Mark, TurnRow } from './types';

// The rows of the spoiler-free result grid: one per clue turn, then the no-clue guesses.
export function resultRows(turnLog: TurnRow[], openMarks: Mark[]): Mark[][] {
  const rows = turnLog.map((t) => t.marks);
  if (openMarks.length) rows.push(openMarks);
  return rows;
}

export function squareFor(mark: Mark): string {
  return mark === 'hit' ? '🟩' : mark === 'double' ? '🟧' : mark === 'skip' ? '⬛' : '🟥';
}

// "Caseboard #75 · score 7" then one row of squares per clue. No answers, no link.
export function buildResultText(caseNumber: number, score: number, turnLog: TurnRow[], openMarks: Mark[]): string {
  const lines = resultRows(turnLog, openMarks).map((marks) => marks.map(squareFor).join('') || '·');
  return [`Caseboard #${caseNumber} · score ${score}`, ...lines].join('\n');
}
