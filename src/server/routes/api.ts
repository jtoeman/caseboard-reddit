import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ActionRequest,
  ActionResponse,
  ArchiveResponse,
  ErrorResponse,
  FlairRequest,
  FlairResponse,
  LeaderboardResponse,
  PostResultRequest,
  PostResultResponse,
  SplashResponse,
  StateResponse,
  StatsResponse,
} from '../../shared/api';
import type { Action } from '../../shared/game/types';
import { applyAction, publicView, replay } from '../../shared/game/engine';
import { caseLabel, caseNumberFor, formatLongDate } from '../../shared/game/dates';
import { BUILD_LABEL } from '../../shared/build';
import { findCase, playableDates, themeFor, todayKey } from '../core/cases';
import { computeStats } from '../../shared/game/stats';
import type { PersonalStats } from '../../shared/game/stats';
import {
  currentUserId,
  loadDay,
  loadFinished,
  loadFlairPref,
  loadPostedComment,
  loadTutorialSeen,
  recordFinished,
  saveDay,
  saveFlairPref,
  savePostedComment,
  saveTutorialSeen,
} from '../core/saved';
import { finishedCount, loadLeaderboard, recordScore } from '../core/leaderboard';
import { setStreakFlair } from '../core/flair';
import { findExisting } from '../core/dailyPost';
import { buildResultText } from '../../shared/game/shareText';
import type { PublicView } from '../../shared/game/types';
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

async function currentUsername(): Promise<string | null> {
  return (await reddit.getCurrentUsername()) ?? null;
}

// Everything that follows a closed case for a signed-in player: the closed-days index,
// the day's leaderboard (on-time closes only) and, if the player opted in, their flair.
async function afterClose(userId: string, dateKey: string, saved: SavedDay, view: PublicView): Promise<PersonalStats> {
  const onTime = saved.onTime === true;
  await recordFinished(userId, dateKey, onTime, view.tally.score);
  const stats = await statsFor(userId);
  if (onTime) {
    const username = await currentUsername();
    if (username) {
      const misses = view.tally.plainMisses + view.tally.doubleMisses;
      await recordScore(username, dateKey, view.tally.score, misses, saved.finishedAt ?? Date.now());
      if (await loadFlairPref(userId)) await setStreakFlair(username, stats);
    }
  }
  return stats;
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
  const [saved, username, tutorialSeen, postedId] = await Promise.all([
    userId ? loadDay(userId, dateKey) : Promise.resolve(null),
    userId ? reddit.getCurrentUsername() : Promise.resolve(undefined),
    userId ? loadTutorialSeen(userId) : Promise.resolve(false),
    userId ? loadPostedComment(userId, dateKey) : Promise.resolve(undefined),
  ]);
  const game = replay(found.data, saved?.actions ?? []);
  const view = publicView(game);

  // Keep the closed-days index and leaderboard in step with the day saves.
  let stats: PersonalStats | null = null;
  if (userId && saved && view.over) {
    await recordFinished(userId, dateKey, saved.onTime === true, view.tally.score);
    stats = await statsFor(userId);
    // Adds a case closed on its day before the leaderboard existed (no-op once entered).
    if (saved.onTime && username) {
      const misses = view.tally.plainMisses + view.tally.doubleMisses;
      await recordScore(username, dateKey, view.tally.score, misses, saved.finishedAt ?? Date.now());
    }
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
    posted: Boolean(postedId),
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
    if (view.over) stats = await afterClose(userId, body.dateKey, next, view);
  }

  return c.json<ActionResponse>({ type: 'result', changed: result.changed, mark: result.mark, view, stats });
});

api.get('/stats', async (c) => {
  const userId = currentUserId();
  const outcomes = userId ? await loadFinished(userId) : [];
  return c.json<StatsResponse>({
    type: 'stats',
    signedIn: Boolean(userId),
    stats: computeStats(outcomes, todayKey()),
    flairOn: userId ? await loadFlairPref(userId) : false,
  });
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

// Top 10 and the player's own rank. Only players who have closed the case can see it:
// the scores would otherwise hint at how hard it is [Owner, prompt].
api.get('/leaderboard', async (c) => {
  const dateKey = requestedDate(c.req.query('date'));
  const found = findCase(dateKey);
  if (!found.ok) return c.json(fail(found.message), 404);

  const userId = currentUserId();
  const saved = userId ? await loadDay(userId, dateKey) : null;
  if (!userId || !saved || !replay(found.data, saved.actions).state.over) {
    return c.json<LeaderboardResponse>({ type: 'leaderboard', dateKey, locked: true, total: 0, entries: [], you: null });
  }
  return c.json<LeaderboardResponse>(await loadLeaderboard(dateKey, await currentUsername()));
});

// Posts the player's spoiler-free result as a comment on that day's post, from their own
// account. If Reddit would post it as the app instead, it is removed and the client copies.
api.post('/post-result', async (c) => {
  const body = await c.req.json<PostResultRequest>().catch(() => null);
  if (!body || typeof body.dateKey !== 'string') return c.json(fail('Bad request.'), 400);
  const found = findCase(body.dateKey);
  if (!found.ok) return c.json(fail(found.message), 404);

  const userId = currentUserId();
  const username = await currentUsername();
  const saved = userId ? await loadDay(userId, body.dateKey) : null;
  const view = saved ? publicView(replay(found.data, saved.actions)) : null;
  if (!userId || !username || !view?.over) return c.json(fail('Close the case first.'), 409);

  const reply = (status: PostResultResponse['status'], message: string) =>
    c.json<PostResultResponse>({ type: 'post-result', status, message });

  if (await loadPostedComment(userId, body.dateKey)) return reply('already', 'You already posted your result for this case.');

  const postId = await findExisting(body.dateKey);
  if (!postId) return reply('no-post', 'There is no post for this case to comment on. Copy it instead.');

  // Two trailing spaces keep Reddit's markdown from joining the grid rows.
  const text = buildResultText(caseNumberFor(body.dateKey), view.tally.score, view.turnLog, view.openMarks)
    .split('\n')
    .map((line) => (line ? `${line}  ` : line))
    .join('\n');

  try {
    const comment = await reddit.submitComment({ id: postId as `t3_${string}`, text, runAs: 'USER' });
    if (comment.authorName.toLowerCase() !== username.toLowerCase()) {
      await comment.delete().catch(() => undefined);
      return reply('fallback', 'Reddit would not post it from your account yet. Copy it instead.');
    }
    await savePostedComment(userId, body.dateKey, comment.id);
    return reply('posted', 'Posted to the comments.');
  } catch (error) {
    console.error(`Could not post a result comment: ${error}`);
    return reply('fallback', 'Could not post it from your account. Copy it instead.');
  }
});

// Opt-in: show the player's streak as their flair in this community.
api.post('/flair', async (c) => {
  const body = await c.req.json<FlairRequest>().catch(() => null);
  const userId = currentUserId();
  const username = await currentUsername();
  if (!body || !userId || !username) return c.json(fail('Log in to Reddit first.'), 409);

  const reply = (enabled: boolean, ok: boolean, message: string) =>
    c.json<FlairResponse>({ type: 'flair', enabled, ok, message });

  if (!body.enabled) {
    await saveFlairPref(userId, false);
    await setStreakFlair(username, null);
    return reply(false, true, 'Flair is off.');
  }
  if (await setStreakFlair(username, await statsFor(userId))) {
    await saveFlairPref(userId, true);
    return reply(true, true, 'Your streak is now your flair here.');
  }
  return reply(false, false, 'This community does not allow the app to set flair.');
});

// The inline feed view: the day, this player's progress, and how many have closed it.
api.get('/splash', async (c) => {
  const dateKey = requestedDate(c.req.query('date'));
  const found = findCase(dateKey);
  if (!found.ok) return c.json(fail(found.message), 404);

  const userId = currentUserId();
  const saved = userId ? await loadDay(userId, dateKey) : null;
  const view = publicView(replay(found.data, saved?.actions ?? []));
  const [closedToday, outcomes, username] = await Promise.all([
    finishedCount(dateKey),
    userId ? loadFinished(userId) : Promise.resolve([]),
    userId && view.over ? currentUsername() : Promise.resolve(null),
  ]);
  const board = username ? await loadLeaderboard(dateKey, username) : null;

  return c.json<SplashResponse>({
    type: 'splash',
    dateKey,
    isToday: dateKey === todayKey(),
    caseNumber: caseNumberFor(dateKey),
    caseLabel: caseLabel(dateKey, found.data.theme),
    longDate: formatLongDate(dateKey),
    signedIn: Boolean(userId),
    status: view.over ? 'closed' : view.actionCount > 0 ? 'playing' : 'new',
    found: view.foundCount,
    totalTargets: view.totalTargets,
    score: view.over ? view.tally.score : null,
    rank: board?.you?.rank ?? null,
    closedToday,
    streak: computeStats(outcomes, todayKey()).currentStreak,
    build: BUILD_LABEL,
  });
});
