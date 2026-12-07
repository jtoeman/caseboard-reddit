// Server smoke test: the real routes and daily-post code, with Reddit and Redis stubbed.
// npm run test:server
import assert from "node:assert/strict";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: `${root}/tests/vite.preview.config.mjs`,
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  logLevel: "error",
});
const load = (p) => vite.ssrLoadModule(`${root}/${p}`);

try {
  const stub = await load("tests/stubs/devvit-server.ts");
  const { ensurePostFor, PINNED_COMMENT } = await load("src/server/core/dailyPost.ts");
  const { api } = await load("src/server/routes/api.ts");
  const { recordScore, packScore, unpackScore } = await load("src/server/core/leaderboard.ts");
  const { getTodayKey, postTitleFor } = await load("src/shared/game/dates.ts");
  const today = getTodayKey();

  // Daily post: created once, pinned comment added, later runs find it.
  const first = await ensurePostFor(today);
  assert.equal(first.status, "created");
  assert.equal(stub.fake.posts.length, 1);
  assert.equal(stub.fake.posts[0].title, postTitleFor(today));
  assert.deepEqual(stub.fake.posts[0].postData, { dateKey: today });
  assert.equal(stub.fake.comments[0].text, PINNED_COMMENT);
  assert.equal(stub.fake.comments[0].stickied, true);
  const again = await ensurePostFor(today);
  assert.equal(again.status, "exists");
  assert.equal(stub.fake.posts.length, 1);

  // A day with no case gets no post.
  const empty = await ensurePostFor("2026-12-06");
  assert.equal(empty.status, "no-case");
  assert.equal(stub.fake.posts.length, 1);

  // Play today to the end through the API and check the stats.
  const json = async (path, body) => {
    const res = await api.request(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const state = await json(`/state?date=${today}`);
  assert.equal(state.type, "state");
  assert.equal(state.view.over, false);
  assert.ok(!JSON.stringify(state).includes('"targets"'), "state must not carry answers");

  // The leaderboard stays hidden until the case is closed.
  const locked = await json(`/leaderboard?date=${today}`);
  assert.equal(locked.locked, true);
  assert.equal(locked.entries.length, 0);

  // Ranking: lower score first, then fewer misses, then the earlier finish.
  const t0 = Date.parse(`${today}T12:00:00Z`);
  await recordScore("early_bird", today, 5, 1, t0);
  await recordScore("late_bird", today, 5, 1, t0 + 60_000);
  await recordScore("careful", today, 5, 0, t0 + 120_000);
  await recordScore("ace", today, 3, 0, t0 + 180_000);
  await recordScore("ace", today, 9, 9, t0 + 240_000); // a second entry is ignored
  assert.deepEqual(unpackScore(packScore(12, 3, t0)), { score: 12, misses: 3 });

  // Tap every tile in order until the case closes (Proceed when a clue is still open).
  let view = state.view;
  for (let i = 0; i < 25 && !view.over; i++) {
    if (view.revealed[i]) continue;
    const r = await json("/action", { dateKey: today, action: i });
    view = r.view;
    if (r.view.over) {
      assert.ok(r.stats, "stats come back when the case closes");
      assert.equal(r.stats.played, 1);
      assert.equal(r.stats.currentStreak, 1);
      assert.equal(r.stats.bestScore, r.view.tally.score);
    }
  }
  assert.equal(view.over, true);

  const lb = await json(`/leaderboard?date=${today}`);
  assert.equal(lb.locked, false);
  assert.equal(lb.total, 5);
  assert.deepEqual(lb.entries.slice(0, 4).map((e) => e.username), ["ace", "careful", "early_bird", "late_bird"]);
  assert.equal(lb.you.username, "tester");
  assert.equal(lb.you.score, view.tally.score);

  // Post my result: from the player's account, once.
  const posted = await json("/post-result", { dateKey: today });
  assert.equal(posted.status, "posted");
  const resultComment = stub.fake.comments.at(-1);
  assert.match(resultComment.text, new RegExp(`^Caseboard #\\d+ · score ${view.tally.score}`));
  assert.ok(!/https?:/.test(resultComment.text), "no links in the result");
  assert.equal((await json("/post-result", { dateKey: today })).status, "already");
  assert.equal((await json(`/state?date=${today}`)).posted, true);

  // If Reddit would post it as the app, it is removed and the player copies instead.
  // Uses an archive day: it is played to the end, but not ranked.
  const past = "2026-12-05";
  assert.equal((await ensurePostFor(past)).status, "created");
  let pastView = (await json(`/state?date=${past}`)).view;
  for (let i = 0; i < 25 && !pastView.over; i++) {
    if (!pastView.revealed[i]) pastView = (await json("/action", { dateKey: past, action: i })).view;
  }
  assert.equal(pastView.over, true);
  assert.equal((await json(`/leaderboard?date=${past}`)).total, 0, "archive plays are not ranked");
  stub.fake.commentAuthor = "caseboardgame";
  const deletedBefore = stub.fake.deletedComments.length;
  assert.equal((await json("/post-result", { dateKey: past })).status, "fallback");
  assert.equal(stub.fake.deletedComments.length, deletedBefore + 1);
  assert.equal((await json(`/state?date=${past}`)).posted, false);
  stub.fake.commentAuthor = undefined;

  // Flair is opt-in and shows the streak.
  const flairOn = await json("/flair", { enabled: true });
  assert.equal(flairOn.enabled, true);
  assert.equal(stub.fake.flairs.at(-1).text, "🔍 1");
  assert.equal((await json("/stats")).flairOn, true);
  const flairOff = await json("/flair", { enabled: false });
  assert.equal(flairOff.enabled, false);
  assert.equal(stub.fake.flairs.at(-1).text, "");

  // Archive plays count as played and show their score, but never add to the streak.
  const archive = await json("/archive");
  assert.ok(archive.days.some((d) => d.dateKey === today && d.score !== null));
  assert.ok(archive.days.some((d) => d.dateKey === past && d.score !== null));
  assert.equal(archive.stats.played, 2);
  assert.equal(archive.stats.currentStreak, 1);
  assert.ok(!archive.days.some((d) => d.dateKey === "2026-12-06"));

  // The feed view: progress and counts, never words.
  const splash = await json(`/splash?date=${today}`);
  assert.equal(splash.status, "closed");
  assert.equal(splash.closedToday, 5);
  assert.equal(splash.streak, 1);
  assert.ok(!("words" in splash) && !("view" in splash));

  // Future days and days before the first case are refused.
  assert.equal((await api.request("/state?date=2099-01-01")).status, 404);
  assert.equal((await api.request("/state?date=2026-01-01")).status, 404);

  console.log("server smoke test: all checks passed");
} finally {
  await vite.close();
}
