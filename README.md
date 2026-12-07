# Caseboard

**Follow the clues. Find the 8 hidden words. Dodge the Red Herrings.**

Caseboard is a daily detective word game that lives inside a Reddit post. Every day at midnight Eastern a new case opens: a board of 25 words, 8 of which belong to the case. You get a short list of clues to work out which 8. Everyone in the community plays the same case, then compares scores in the comments and on the leaderboard. Lower scores are better, and a perfect case scores 3.

Built with Devvit Web for the Reddit Game of the Day Hackathon. Demo community: [r/CaseboardGame](https://www.reddit.com/r/CaseboardGame/).

## How to play

1. **Read the clue.** A clue looks like `SHARP · 4`: four words on the board relate to "sharp". The opening round has a few clues that together cover all 8 words.
2. **Tap the words you think fit.** You get as many guesses as the clue's number. A right guess turns the word orange with a check mark. A wrong guess is marked with a cross, and your first miss on a clue gives you one extra guess.
3. **Watch for Red Herrings.** Two words on every board are close to a clue but wrong. They are marked ×2 and cost double.
4. **Move on when you are stuck.** "Proceed to next clue" ends the turn. If words are still hidden after the opening round, you get one follow-up clue for each of them.
5. **Score.** Each clue you use costs 1 point, each miss 1 point, and each Red Herring 2 points. Use only the opening clues with no misses and you score 3.

First-time players get a short walkthrough on a sample 3 by 3 board. It opens by itself once and can be reopened any time from the question mark button.

## Reddit features

- **A new post every day.** A scheduled job checks every hour and posts `Caseboard #N: Weekday, Mon D` once the new case opens, with a pinned comment from the app. Moderators also get a menu item, "Create today's Caseboard post", that runs the same code and never makes a duplicate. A day without a ready case gets no post.
- **Feed preview.** In the feed, the post shows the case number, a small blank board where your found words show as checked cards, your progress or your score and rank, and how many players have closed the case.
- **Your stats follow your Reddit account.** Cases closed, current streak, best streak, average score and best score are saved per Reddit user. A streak counts cases closed on their own day.
- **Community leaderboard.** Each day has its own leaderboard: lowest score first, then fewer misses, then the earlier finish. The end screen shows the top 10 and your own rank, and only after you have closed the case.
- **Post my result.** One tap adds a comment from your account with your score and a grid of colored squares, one row per clue. It never includes a word or a clue.
- **Streak flair (opt in).** Turn it on in Stats to show your streak as user flair in the community, like `🔍 12`.
- **Archive.** Every past case since #1 (September 24, 2026) can be replayed inside the post from a calendar that shows your score on each day you closed. Archive plays never change your streak and are not ranked.
- **Signed-out players can play too.** Nothing is saved for them, and the end screen asks them to log in to keep a streak and join the leaderboard.

## Fair play

- **Everyone gets the same case.** The case for a date is fixed and is the same for every player and every community.
- **The answers stay on the server.** Your device gets the 25 words and the current clue, never which words belong to the case. Every tap is checked on the server, which replays your saved moves through the game rules and sends back only what you are allowed to see.
- **Results can't be faked.** Leaderboard entries and posted results are built on the server from your saved moves, not from anything the app sends.
- **No spoilers.** The leaderboard stays locked until you close the case, and posted results show colors only.

## Ported from the web

Caseboard is a live web game, playable since September 2026. This Reddit version was built during the hackathon submission period (December 7 and 8, 2026). The rules and scoring were ported line for line and checked against the original on 14,200 random games. What changed:

- **Rebuilt on Devvit Web** as an interactive post, sized to fit Reddit's phone frame without scrolling, and also working on desktop.
- **Play moved to the server.** On the web the whole game, answers included, ran in the browser. Here the server holds the cases and checks every move.
- **Cases are bundled with the server** instead of being fetched from a spreadsheet at load time. A script builds them from the same sheet with the web game's own parsing and checks.
- **Stats moved from the browser to the player's Reddit account,** stored in Redis with a versioned shape.
- **New: daily post with a pinned comment,** posted automatically when each case opens.
- **New: per-day community leaderboard.**
- **New: Post my result** as a comment from the player's account, with a copy fallback.
- **New: opt-in streak flair.**
- **New: feed preview** with progress, rank and a closed count.
- **New: Archive calendar** with your score on every closed day, and a Stats dialog.
- **Case numbers follow the calendar** (#1 is September 24, 2026), so a number never changes if a broken day is fixed later.
- **Accessibility pass:** every revealed word and history square carries a mark as well as a color (✓, ✕, ×2, or a dash for a skipped clue), buttons are at least 44 px, and no player-facing text is under 12 px. Long words that do not fit a tile break once with a hyphen at a natural point.
- **Removed for Reddit:** outside links, analytics and the consent banner, web fonts and every outside service, email reminders, and the "Restart this board" button (a closed case stays closed so streaks and the leaderboard stay fair).

## Run and playtest

Needs Node 22 or newer and a Reddit developer account.

```bash
npm install
npx devvit login
```

Try it live in your test community (uploads a playtest build and reloads it on every change):

```bash
npm run dev
```

Or upload a version and install it:

```bash
npm run deploy
npx devvit install r/YOUR_TEST_SUBREDDIT
```

`npm run deploy` bumps the build label (shown at the top of the game), checks types, lints and runs `devvit upload`. Then, in the community, open the moderator menu and choose "Create today's Caseboard post", or wait for the hourly job.

Checks that run without Reddit:

```bash
npm run test:types
npm run lint
npm run test:unit      # the game rules on a real case
npm run test:server    # the real server routes and daily post against an in-memory Redis and Reddit
npm run preview:local  # the real client and server, Reddit stubbed, at http://localhost:5198/game.html
```

`npm run launch` is blocked on purpose: the app is not published until hackathon judging ends.

## Add more cases

Cases are bundled with the server, one JSON file per day in `src/server/data/cases/YYYY-MM-DD.json`. Fill the Puzzles tab of the case sheet, then rebuild and deploy:

```bash
npm run cases
npm run deploy
```

`npm run cases` downloads the sheet, keeps every day that passes the web game's checks, and lists the days that are missing or invalid.

## Project layout

- `src/client`: the game (`game.html`) and the feed preview (`splash.html`), plain JavaScript and CSS
- `src/server`: Hono routes for the game API, the daily post job and the moderator menu
- `src/shared`: the game rules, dates, stats and result text, shared by both sides
- `GAME.md`: design decisions, and exactly what is stored in Redis

## Privacy

Caseboard stores only what the game needs, keyed by Reddit user id: your moves per day, the days you closed and their scores, your flair choice, and whether you have seen the walkthrough. Each day's leaderboard stores the usernames it shows. There are no analytics, no outside services and no links out of Reddit.
