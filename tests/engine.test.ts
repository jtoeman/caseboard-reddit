import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicView, replay } from '../src/shared/game/engine';
import type { CaseData } from '../src/shared/game/types';
import dec7 from '../src/server/data/cases/2026-12-07.json';

const c = dec7 as CaseData;
const at = (w: string) => c.words.indexOf(w);

test('a perfect game scores 3', () => {
  const actions = c.openingClues.flatMap((clue) => clue.words.map(at));
  const v = publicView(replay(c, actions));
  assert.equal(v.over, true);
  assert.equal(v.tally.score, 3);
});

test('misses, a Red Herring, a skip and follow-ups add up like the web game', () => {
  // Sharp: hit, Red Herring, hit, hit, miss (5 guesses after a miss). Bale: skipped.
  // Picket: both. Then the follow-ups for the three words still hidden.
  const actions = ['CHEDDAR', 'LATCH', 'RAZOR', 'WIT', 'MOSS'].map(at)
    .concat([-1])
    .concat(['PROTEST', 'FENCE', 'CHRISTIAN', 'HAY', 'DAGGER'].map(at));
  const v = publicView(replay(c, actions));
  assert.equal(v.over, true);
  assert.deepEqual(v.tally, { cluesUsed: 6, plainMisses: 1, doubleMisses: 1, score: 9 });
});

test('the public view never names an unrevealed answer', () => {
  const v = publicView(replay(c, [at('CHEDDAR')]));
  const text = JSON.stringify({ ...v, words: [] });
  for (const w of c.targets.filter((t) => t !== 'CHEDDAR')) assert.ok(!text.includes(`"${w}"`), w);
  for (const f of c.followupClues) assert.ok(!text.includes(f.label), f.label);
});
