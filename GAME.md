# GAME.md

Short record of the decisions for the Reddit build of Caseboard and what is stored where.

## Exceptions to the Froobaloo convention (Reddit build only)

All approved by the owner for this build [Owner, this session]:

1. No outside links: no Froobaloo header or footer, no Ko-fi, no cross-links to other games, no next-game prompt.
2. No analytics and no consent banner.
3. No outside services: no Google Sheets fetch, no Apps Script, no OneSignal, no email signup, no CDN or Google Fonts. Fonts are the device's system fonts.
4. Stats move from localStorage to Redis, keyed by Reddit user id, with a versioned shape.
5. Cases live on the server. The client only ever gets a view of today's case or a past case from `/api/`, never the answers. The turn engine runs on the server.
6. No trademarked game names anywhere in the app, README, or listing.

Also decided during the build [Owner, this session]:

- Day numbering: `Caseboard #1` is 2026-09-24 (the first valid case in the sheet), then one number per calendar day. Today's number never changes if a broken day is fixed later. (The web game numbers only valid days, so its numbers differ.)
- A day with no valid case gets no post.
- The "Restart this board" button is cut: a closed case stays closed (streaks and the leaderboard depend on it).
- The `?testdate` preview and the Reminders dialog are cut.

## What stays from the web version

The rules and scoring, ported line for line into `src/shared/game/engine.ts` (checked against the original on 14,200 random games over every case). "Today" changes at midnight America/New_York. The interactive How to play on its fixed 3x3 sample board. The word "Archive". A visible build label (`0.1.0-bN`, bumped by `scripts/bump-build.mjs`).

Convention fixes in the Reddit build: no text under 12px (long tile words split with one hyphen), tap targets at least 44px, and color is never the only signal (revealed tiles and history squares carry a check, a cross, ×2, or a dash). The clue separator is a middle dot instead of an em dash.

## How a move works

The client sends one action to `POST /api/action`: a board index (0 to 24) for a tap, or -1 for "Proceed to next clue". The server loads the player's saved action list, replays it through the engine, applies the new action, saves the list, and returns a `PublicView`: the words, which ones are revealed and how, the current clue's label and count, the round label, guesses left, the opening-round dots as counts only, the history rows, and the tally. Signed-out players send their earlier actions with each move, since nothing is saved for them.

## What is stored in Redis

Redis is per installation (per subreddit). No personal data beyond the Reddit user id Devvit gives the server.

| Key | Value | Added |
|---|---|---|
| `cb:v1:u:<userId>:d:<YYYY-MM-DD>` | JSON `{ v: 1, actions, finishedAt?, onTime? }` for one player and one day. `finishedAt` and `onTime` (closed on its own day) are set when the case is closed. | Step 1 |
| `cb:v1:u:<userId>:tut` | `"1"` once the player has closed How to play | Step 1 |
| `cb:v1:u:<userId>:days` | Hash of closed days: field `YYYY-MM-DD`, value `<onTime 1 or 0>:<score>`. Stats, streaks and the Archive marks are worked out from it. | Step 2 |
| `cb:v1:u:<userId>:flair` | `"1"` when the player turned on streak flair, `"0"` when off | Step 3 |
| `cb:v1:lb:<YYYY-MM-DD>` | Sorted set, one entry per player who closed the case on its day. Member is the Reddit username (shown on the board); the number packs score, misses and finish time so lower ranks higher. | Step 3 |
| `cb:v1:posted:<YYYY-MM-DD>` | Hash of user id to the id of the result comment they posted | Step 3 |
| `cb:v1:post:<YYYY-MM-DD>` | Id of the app's post for that day | Step 1 |
| `cb:v1:postlock:<YYYY-MM-DD>` | Counter so two overlapping runs never both create a day's post | Step 1 |

## Stats, streaks and the Archive (Step 2)

- A streak counts days closed on their own day (`onTime`). Archive plays count as cases closed and show their score in the Archive, but never touch a streak. The current streak runs back from today, or from yesterday if today is not closed yet.
- Stats shown: cases closed, current streak, best streak, average score, best score (lower is better).
- `GET /api/stats` and `GET /api/archive` (every day from #1 through today that has a case, with the player's score where closed). `GET /api/state?date=YYYY-MM-DD` opens a past case; future days and days before #1 are refused.
- Signed-out players can play; nothing is saved and the result screen says so.

## Daily post (Step 2)

The scheduler runs `daily-post` every hour. It makes today's post (`Caseboard #75: Monday, Dec 7`) if it does not exist yet, with `postData { dateKey }` and a pinned comment from the app. The Redis lock means two overlapping runs make one post. A day with no valid case is skipped. Moderators also have a subreddit menu item, "Create today's Caseboard post", for the same thing.

## Reddit features (Step 3)

- Leaderboard [Owner, prompt]: one per day, shown on the result screen only after the player has closed the case. Top 10 plus the player's own rank. Lower score ranks higher; ties go to fewer misses (plain plus Red Herring), then the earlier finish. Only cases closed on their own day are ranked; Archive plays are not. Usernames are stored in the day's sorted set because the board shows them; nothing else about the player is kept.
- Post my result: comments the spoiler-free result (`Caseboard #75 · score 7` plus the squares, no link) on the day's post from the player's own account (`runAs: USER`). If Reddit would post it as the app, the comment is deleted and the result is copied instead. One result comment per player per day.
- Streak flair: opt-in from the Stats dialog. Sets the player's flair in this community to `🔍 <streak>`, updated when they close a case on its day, and cleared when turned off. Needs user flair enabled in the subreddit.

## Feed view (Step 4)

The inline post shows the case number and date, a small blank 5x5 board where the player's found words show as checked cards, their progress (not started, words found, or closed with score and rank), how many players have closed it, and their streak. `GET /api/splash` sends only those numbers, never words or clues. The button opens the full game.

## Fitting Reddit's frame

Reddit's mobile frame on desktop is about 375x595. The board sizes its rows from the height that is left after the header, clue panel and button, so the whole case fits without scrolling. Tile words use a condensed system font (12px at the smallest, up to 16px on larger tiles); a word that still does not fit is split once with a hyphen at a natural break (THANK-FUL, GATHER-ING).

## Testing locally

- `npm run test:unit`: engine checks against the Dec 7 case.
- `npm run test:server`: the real routes and daily-post code with Reddit and Redis stubbed.
- `npm run preview:local`: the real client and API at http://localhost:5198/game.html with the same stubs.

## Where the puzzle data lives

`src/server/data/cases/YYYY-MM-DD.json`, one valid case per day, bundled into the server code only. `npm run cases` downloads the Puzzles tab of the sheet, rebuilds these files with the web game's own parsing and validation, and reports missing or invalid days.
