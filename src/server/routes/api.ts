import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ActionRequest, ActionResponse, ArchiveResponse, ErrorResponse, StateResponse, StatsResponse } from '../../shared/api';
import type { Action } from '../../shared/game/types';
import { applyAction, publicView, replay } from '../../shared/game/engine';
import { caseLabel, caseNumberFor, formatLongDate } from '../../shared/game/dates';
import { BUILD_LABEL } from '../../shared/build';
import { findCase, playableDates, themeFor, todayKey } from '../core/cases';
import { computeStats } from '../../shared/game/stats';
import type { PersonalStats } from '../../shared/game/stats';
import { currentUserId, loadDay, loadFinished, loadTutorialSeen, recordFinished, saveDay, saveTutorialSeen } from '../core/saved';
import type { SavedDay } from '../core/saved';

// 25 taps plus a Proceed for every clue is well under this.
const MAX_ACTIONS = 80;

export const api = new Hono();

const fail = (message: string) => ({ type: 'error', message }) satisfies ErrorResponse;

// Which day this request is about: an explicit date (Archive), else the day stored on
// the post, else today.
function requestedDate(query: string | undefined): string {
  if (query) return query;
  const fromPost = context.postData?.dateKey;
  return typeof fromPost === 'string' ? fromPost : todayKey();
}

async function statsFor(userId: string): Promise<PersonalStats> {
  return computeStats(await loadFinished(userId), todayKey());
}

function cleanActions(raw: unknown): Action[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ACTIONS) return null;
  const out: Action[] = [];
  for (const a of raw) {
    if (!Number.isInteger(a) || (a as number) < -1 || (a as number) > 24) return null;
    out.push(a as number);
  }
  return out;
}

api.get('/state', async (c) => {
  const dateKey = requestedDate(c.req.query('date'));
  const found = findCase(dateKey);
  if (!found.ok) return c.json(fail(found.message), 404);

  const userId = currentUserId();
  const [saved, username, tutorialSeen] = await Promise.all([
    userId ? loadDay(userId, dateKey) : Promise.resolve(null),
    userId ? reddit.getCurrentUsername() : Promise.resolve(undefined),
    userId ? loadTutorialSeen(userId) : Promise.resolve(false),
  ]);
  const game = replay(found.data, saved?.actions ?? []);
  const view = publicView(game);

  // Keep the closed-days index in step with the day saves.
  let stats: PersonalStats | null = null;
  if (userId && saved && view.over) {
    await recordFinished(userId, dateKey, saved.onTime === true, view.tally.score);
    stats = await statsFor(userId);
  }

  return c.json<StateResponse>({
    type: 'state',
    dateKey,
    todayKey: todayKey(),
    isToday: dateKey === todayKey(),
    caseNumber: caseNumberFor(dateKey),
    caseLabel: caseLabel(dateKey, found.data.theme),
    longDate: formatLongDate(dateKey),
    username: username ?? null,
    signedIn: Boolean(userId),
    build: BUILD_LABEL,
    view,
    stats,
    tutorialSeen,
  });
});

api.post('/tutorial-seen', async (c) => {
  const userId = currentUserId();
  if (userId) await saveTutorialSeen(userId);
  return c.json({ type: 'ok' });
});

// One tap or one "Proceed". The server replays the saved actions, applies this one, and
// answers with what the player may now see.
api.post('/action', async (c) => {
  const body = await c.req.json<ActionRequest>().catch(() => null);
  if (!body || typeof body.dateKey !== 'string') return c.json(fail('Bad request.'), 400);
  const found = findCase(body.dateKey);
  if (!found.ok) return c.json(fail(found.message), 404);

  const action = cleanActions([body.action]);
  if (!action) return c.json(fail('That move is not valid.'), 400);

  const userId = currentUserId();
  const saved = userId ? await loadDay(userId, body.dateKey) : null;
  const prior = userId ? (saved?.actions ?? []) : cleanActions(body.prior ?? []);
  if (!prior) return c.json(fail('That move is not valid.'), 400);

  const game = replay(found.data, prior);
  if (game.state.over) return c.json<ActionResponse>({ type: 'result', changed: false, mark: null, view: publicView(game), stats: null });

  const result = applyAction(game, action[0] ?? -2);
  const view = publicView(game);

  let stats: PersonalStats | null = null;
  if (userId && result.changed) {
    const next: SavedDay = { v: 1, actions: game.actions };
    if (view.over) {
      next.finishedAt = Date.now();
      next.onTime = body.dateKey === todayKey();
    }
    await saveDay(userId, body.dateKey, next);
    if (view.over) {
      await recordFinished(userId, body.dateKey, next.onTime === true, view.tally.score);
      stats = await statsFor(userId);
    }
  }

  return c.json<ActionResponse>({ type: 'result', changed: result.changed, mark: result.mark, view, stats });
});

api.get('/stats', async (c) => {
  const userId = currentUserId();
  const outcomes = userId ? await loadFinished(userId) : [];
  return c.json<StatsResponse>({ type: 'stats', signedIn: Boolean(userId), stats: computeStats(outcomes, todayKey()) });
});

// Every playable day (first case through today), with this player's score where closed.
api.get('/archive', async (c) => {
  const userId = currentUserId();
  const outcomes = userId ? await loadFinished(userId) : [];
  const scores = new Map(outcomes.map((o) => [o.dateKey, o.score]));
  return c.json<ArchiveResponse>({
    type: 'archive',
    todayKey: todayKey(),
    signedIn: Boolean(userId),
    days: playableDates().map((dateKey) => ({
      dateKey,
      caseNumber: caseNumberFor(dateKey),
      theme: themeFor(dateKey),
      score: scores.get(dateKey) ?? null,
    })),
    stats: computeStats(outcomes, todayKey()),
  });
});
