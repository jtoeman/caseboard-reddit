import { context, reddit } from '@devvit/web/server';
import type { PersonalStats } from '../../shared/game/stats';

// Opt-in only. Sets the player's flair in this community to their streak, e.g. "🔍 12".
// An empty text clears it (streak gone, or the player turned flair off).
export async function setStreakFlair(username: string, stats: PersonalStats | null): Promise<boolean> {
  try {
    await reddit.setUserFlair({
      subredditName: context.subredditName,
      username,
      text: stats && stats.currentStreak > 0 ? `🔍 ${stats.currentStreak}` : '',
    });
    return true;
  } catch (error) {
    console.error(`Could not set flair for ${username}: ${error}`);
    return false;
  }
}
