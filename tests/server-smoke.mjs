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

  // An archive day counts as played but does not start a streak by itself.
  const archive = await json("/archive");
  assert.ok(archive.days.some((d) => d.dateKey === today && d.score !== null));
  assert.ok(!archive.days.some((d) => d.dateKey === "2026-12-06"));

  // Future days and days before the first case are refused.
  assert.equal((await api.request("/state?date=2099-01-01")).status, 404);
  assert.equal((await api.request("/state?date=2026-01-01")).status, 404);

  console.log("server smoke test: all checks passed");
} finally {
  await vite.close();
}
