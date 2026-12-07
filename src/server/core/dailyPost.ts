import { context, reddit, redis } from "@devvit/web/server";
import { postTitleFor } from "../../shared/game/dates";
import { createPost } from "./post";
import { findCase } from "./cases";

export const PINNED_COMMENT =
  "Today's case is open. When you close it, post your result with the button on the result screen. Please keep answers in spoiler tags so others can still play.";

// Redis keys (per installation):
//   cb:v1:post:<date>      id of the post for that day
//   cb:v1:postlock:<date>  counter so two overlapping runs never both create the post
const postKey = (dateKey: string) => `cb:v1:post:${dateKey}`;
const lockKey = (dateKey: string) => `cb:v1:postlock:${dateKey}`;

export type EnsureResult = { status: "created" | "exists" | "no-case"; postId: string | null };

// Looks for a post this app already made for the day: first in Redis, then by title in
// the newest posts (which also finds posts made before this index existed).
export async function findExisting(dateKey: string): Promise<string | null> {
  const known = await redis.get(postKey(dateKey));
  if (known) return known;

  const title = postTitleFor(dateKey);
  const recent = await reddit.getNewPosts({ subredditName: context.subredditName, limit: 50 }).all();
  const match = recent.find((p) => p.title === title);
  if (match) {
    await redis.set(postKey(dateKey), match.id);
    return match.id;
  }
  return null;
}

// Creates the day's post unless it already exists. Safe to call many times.
export async function ensurePostFor(dateKey: string): Promise<EnsureResult> {
  // A day with no valid case gets no post [Owner, this session].
  if (!findCase(dateKey).ok) return { status: "no-case", postId: null };

  const existing = await findExisting(dateKey);
  if (existing) return { status: "exists", postId: existing };

  // Only the first caller gets 1 and may create the post.
  const ticket = await redis.incrBy(lockKey(dateKey), 1);
  if (ticket !== 1) return { status: "exists", postId: null };

  try {
    const post = await createPost(dateKey);
    await redis.set(postKey(dateKey), post.id);

    // A pinned comment from the app. The post is already up if this fails.
    try {
      const comment = await reddit.submitComment({ id: post.id, text: PINNED_COMMENT });
      await comment.distinguish(true);
    } catch (error) {
      console.error(`Could not add the pinned comment on ${post.id}: ${error}`);
    }
    return { status: "created", postId: post.id };
  } catch (error) {
    await redis.del(lockKey(dateKey)); // let the next run try again
    throw error;
  }
}
