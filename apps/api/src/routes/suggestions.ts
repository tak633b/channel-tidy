import { and, eq, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client";
import {
	channels,
	channelWatchStats,
	recentVideos,
	subscriptions,
	suggestDismissals,
	watchHistory,
} from "../db/schema";
import { type AuthedRequest, requireAuth } from "../lib/session";
import { isCandidate, reasons, score } from "../lib/suggestions";

export const suggestionsRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RESULTS = 100;

suggestionsRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}

	const watchHistoryCount = db
		.select({ c: sql<number>`count(*)` })
		.from(watchHistory)
		.where(eq(watchHistory.userId, userId))
		.get();
	const hasWatchData = (watchHistoryCount?.c ?? 0) > 0;

	const rows = db
		.select({
			channelId: channels.id,
			title: channels.title,
			description: channels.description,
			descriptionLang: channels.descriptionLang,
			descriptionJa: channels.descriptionJa,
			thumbnailUrl: channels.thumbnailUrl,
			lastVideoAt: channels.lastVideoAt,
			videoCount: channels.videoCount,
			subscriberCount: channels.subscriberCount,
			lastSyncedAt: channels.lastSyncedAt,
			subscribedAt: subscriptions.subscribedAt,
			lastWatchedAt: channelWatchStats.lastWatchedAt,
			watchCountTotal: channelWatchStats.watchCountTotal,
			watchCount30d: channelWatchStats.watchCount30d,
			watchCount90d: channelWatchStats.watchCount90d,
		})
		.from(subscriptions)
		.innerJoin(channels, eq(subscriptions.channelId, channels.id))
		.leftJoin(
			channelWatchStats,
			and(
				eq(channelWatchStats.userId, userId),
				eq(channelWatchStats.channelId, channels.id),
			),
		)
		.where(eq(subscriptions.userId, userId))
		.all();

	const dismissedRows = db
		.select({ channelId: suggestDismissals.channelId })
		.from(suggestDismissals)
		.where(eq(suggestDismissals.userId, userId))
		.all();
	const dismissed = new Set(dismissedRows.map((d) => d.channelId));

	const channelIds = rows.map((r) => r.channelId);
	const videos =
		channelIds.length > 0
			? db
					.select()
					.from(recentVideos)
					.where(inArray(recentVideos.channelId, channelIds))
					.all()
			: [];
	const videosByChannel = new Map<string, typeof videos>();
	for (const v of videos) {
		const list = videosByChannel.get(v.channelId) ?? [];
		list.push(v);
		videosByChannel.set(v.channelId, list);
	}
	for (const list of videosByChannel.values()) {
		list.sort((a, b) => a.position - b.position);
	}

	const now = Date.now();
	const items = rows
		.filter((r) => !dismissed.has(r.channelId))
		.map((r) => {
			const staleDays = r.lastVideoAt
				? Math.floor((now - r.lastVideoAt) / DAY_MS)
				: 0;
			const neverWatched =
				hasWatchData && (r.watchCountTotal == null || r.watchCountTotal === 0);
			const input = {
				staleDays,
				neverWatched,
				watchCount30d: r.watchCount30d ?? 0,
				watchCount90d: r.watchCount90d ?? 0,
			};
			const candidate = isCandidate({
				staleDays,
				neverWatched,
				subscribedAt: r.subscribedAt,
				now,
				hasWatchData,
			});
			const s = score(input, hasWatchData);
			const reasonList = reasons(input, r.lastVideoAt, hasWatchData);
			return {
				channel: {
					...r,
					recentVideos: (videosByChannel.get(r.channelId) ?? []).map((v) => ({
						id: v.id,
						title: v.title,
						thumbnailUrl: v.thumbnailUrl,
						publishedAt: v.publishedAt,
					})),
				},
				score: s,
				reasons: reasonList,
				isCandidate: candidate,
			};
		})
		.filter((item) => item.isCandidate)
		.sort((a, b) => b.score - a.score)
		.slice(0, MAX_RESULTS);

	res.json({
		suggestions: items,
		hasWatchData,
		totalSubscribed: rows.length,
		dismissedCount: dismissed.size,
	});
});

suggestionsRouter.post(
	"/dismiss/:channelId",
	requireAuth,
	(req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const channelId = req.params.channelId;
		if (typeof channelId !== "string" || channelId.length === 0) {
			res.status(400).json({ error: "channel_id_required" });
			return;
		}
		const now = Date.now();
		db.insert(suggestDismissals)
			.values({ userId, channelId, dismissedAt: now })
			.onConflictDoUpdate({
				target: [suggestDismissals.userId, suggestDismissals.channelId],
				set: { dismissedAt: now },
			})
			.run();
		res.json({ ok: true });
	},
);

suggestionsRouter.post(
	"/undismiss/:channelId",
	requireAuth,
	(req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const channelId = req.params.channelId;
		if (typeof channelId !== "string" || channelId.length === 0) {
			res.status(400).json({ error: "channel_id_required" });
			return;
		}
		db.delete(suggestDismissals)
			.where(
				and(
					eq(suggestDismissals.userId, userId),
					eq(suggestDismissals.channelId, channelId),
				),
			)
			.run();
		res.json({ ok: true });
	},
);
