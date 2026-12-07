# Submission notes

Working notes for the Reddit Game of the Day Hackathon entry. Do not run `devvit publish` or submit for public review before judging ends.

## Links

- App page: https://developers.reddit.com/apps/caseboardgame
- Repo: https://github.com/jtoeman/caseboard-reddit
- Demo community: https://www.reddit.com/r/CaseboardGame/
- Demo post: today's daily post in r/CaseboardGame (add its link here)

## Before submitting

- [ ] Fill the Puzzles tab for December 8 onward and run `npm run cases`, then `npm run deploy`. Right now the last bundled case is December 7, so no post will appear on December 8 until this is done.
- [ ] Open the demo post in a private browser window, logged out: the feed preview loads, the game opens, a tap works, and the end screen asks you to log in.
- [ ] Open it with an account that has never played: the walkthrough opens by itself, and the question mark button reopens it.
- [ ] Open it in the Reddit app on a phone, light and dark mode.
- [ ] Paste the app listing copy below into the app page.
- [ ] The Devpost "what changed" text can come from the "Ported from the web" section of README.md.

## 60-second demo video shot list

Record on a phone (screen recording in the Reddit app). Play an Archive case you already know for the solving shots, so the video does not spoil today's case.

| Time | Shot | On-screen caption |
|---|---|---|
| 0:00 to 0:05 | r/CaseboardGame feed, scroll to the daily post. The feed preview shows "Case N", the blank board and "N players have closed it". | A new case every day at midnight ET |
| 0:05 to 0:13 | Tap "Open today's case". The walkthrough opens on the sample board: tap Apple (hit), then Onion (Red Herring, ×2). Close it. | Learn it in 10 seconds |
| 0:13 to 0:27 | Open a known Archive case. Read the clue, tap two right words (orange, ✓), then one wrong word (✕) to show the extra guess. | Follow the clues |
| 0:27 to 0:37 | Tap "Proceed to next clue", finish the opening round, close the case. End screen: "Case cleared", the squares, the score breakdown and the countdown. | Lower is better. 3 is perfect. |
| 0:37 to 0:46 | On today's case (already closed earlier), scroll to the leaderboard: top 10 and your highlighted rank. Tap "Post my result", then cut to your comment in the thread: squares only. | Compare with your community, no spoilers |
| 0:46 to 0:54 | Open Stats: streak, average and best score, and the streak flair toggle. Then the Archive calendar with scores on closed days. | Streaks follow your Reddit account |
| 0:54 to 1:00 | Back to the feed. The preview now reads "Case closed with a score of N. You ranked #N today." End card: Caseboard, "Follow the clues. Find the 8 hidden words." | Play today's case in r/CaseboardGame |

## App listing copy

Paste each part into the matching field on the app page.

**Name:** Caseboard

**Tagline (short):** Follow the clues. Find the 8 hidden words. Dodge the Red Herrings.

**Description:**

Caseboard is a daily detective word game that lives in a post. Every day at midnight Eastern a new case opens: 25 words on the board, 8 of them belong to the case, and a few clues tell you which. Tap the words that fit each clue, avoid the Red Herrings that cost double, and close the case with the lowest score you can. A perfect case scores 3. Everyone in the community plays the same case.

- A new post every day, created automatically, with a pinned comment
- A feed preview with your progress, your score and rank, and how many players have closed the case
- A short walkthrough for first-timers on a sample board, so nothing is spoiled
- A daily leaderboard for your community, locked until you close the case
- Post your result as a comment: colored squares and your score, never a word
- Stats and streaks saved to your Reddit account, plus optional streak flair
- An Archive calendar of every past case, with your score on each one you closed

Fair by design: every move is checked on the server, and the answers never reach your device.

**For moderators:** Install the app and the daily post appears when each new case opens at midnight Eastern. To post today's case right away, use the moderator menu item "Create today's Caseboard post". It never makes a duplicate. Streak flair needs user flair turned on in the community.
