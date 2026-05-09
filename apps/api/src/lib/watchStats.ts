import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { channelWatchStats, watchHistory } from "../db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Recompute channel_watch_stats for a single user from watch_history.
 * Synchronous (better-sqlite3). Idempotent: deletes prior rows first.
 */
export function recomputeWatchStats(userId: string): { channels: number } {
	const now = Date.now();
	const cutoff30 = now - 30 * DAY_MS;
	const cutoff90 = now - 90 * DAY_MS;

	const stats = db
		.select({
			channelId: watchHistory.channelId,
			lastWatchedAt: sql<number>`max(${watchHistory.watchedAt})`,
			countTotal: sql<number>`count(*)`,
			count30: sql<number>`sum(case when ${watchHistory.watchedAt} >= ${cutoff30} then 1 else 0 end)`,
			count90: sql<number>`sum(case when ${watchHistory.watchedAt} >= ${cutoff90} then 1 else 0 end)`,
		})
		.from(watchHistory)
		.where(
			and(eq(watchHistory.userId, userId), isNotNull(watchHistory.channelId)),
		)
		.groupBy(watchHistory.channelId)
		.all();

	db.delete(channelWatchStats)
		.where(eq(channelWatchStats.userId, userId))
		.run();

	for (const s of stats) {
		if (!s.channelId) continue;
		db.insert(channelWatchStats)
			.values({
				userId,
				channelId: s.channelId,
				lastWatchedAt: Number(s.lastWatchedAt),
				watchCountTotal: Number(s.countTotal),
				watchCount30d: Number(s.count30),
				watchCount90d: Number(s.count90),
			})
			.run();
	}
	return { channels: stats.length };
}
