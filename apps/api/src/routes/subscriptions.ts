import { eq } from "drizzle-orm";
import { Router } from "express";
import { google } from "googleapis";
import { db } from "../db/client";
import { channels, subscriptions } from "../db/schema";
import { type AuthedRequest, requireAuth } from "../lib/session";
import { getClientForUser, recordQuota } from "../lib/youtube";

export const subscriptionsRouter = Router();

subscriptionsRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	const rows = db
		.select({
			channelId: subscriptions.channelId,
			subscribedAt: subscriptions.subscribedAt,
			lastSyncedAt: subscriptions.lastSyncedAt,
			title: channels.title,
			thumbnailUrl: channels.thumbnailUrl,
		})
		.from(subscriptions)
		.innerJoin(channels, eq(subscriptions.channelId, channels.id))
		.where(eq(subscriptions.userId, userId))
		.all();
	res.json({ subscriptions: rows });
});

subscriptionsRouter.post(
	"/sync",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		try {
			const client = await getClientForUser(userId);
			const yt = google.youtube({ version: "v3", auth: client });
			const now = Date.now();
			let pageToken: string | undefined;
			let imported = 0;
			do {
				const apiRes = await yt.subscriptions.list({
					part: ["snippet"],
					mine: true,
					maxResults: 50,
					pageToken,
				});
				recordQuota(userId, "subscriptions.list", 1);
				for (const item of apiRes.data.items ?? []) {
					const channelId = item.snippet?.resourceId?.channelId;
					if (!channelId) continue;
					const title = item.snippet?.title ?? "(untitled)";
					const thumbnailUrl =
						item.snippet?.thumbnails?.medium?.url ??
						item.snippet?.thumbnails?.default?.url ??
						null;
					const subscribedAtIso = item.snippet?.publishedAt;
					const subscribedAt = subscribedAtIso
						? Date.parse(subscribedAtIso)
						: null;

					db.insert(channels)
						.values({ id: channelId, title, thumbnailUrl })
						.onConflictDoUpdate({
							target: channels.id,
							set: { title, thumbnailUrl },
						})
						.run();
					db.insert(subscriptions)
						.values({
							userId,
							channelId,
							subscribedAt,
							lastSyncedAt: now,
						})
						.onConflictDoUpdate({
							target: [subscriptions.userId, subscriptions.channelId],
							set: { lastSyncedAt: now, subscribedAt },
						})
						.run();
					imported++;
				}
				pageToken = apiRes.data.nextPageToken ?? undefined;
			} while (pageToken);
			res.json({ ok: true, imported });
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "sync_failed", detail: msg });
		}
	},
);
