import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { Router } from "express";
import { google } from "googleapis";
import { db } from "../db/client";
import {
	channels,
	channelWatchStats,
	recentVideos,
	subscriptions,
} from "../db/schema";
import { detectLanguage, runWithConcurrency } from "../lib/lang";
import { sanitizeLlmError } from "../lib/llm";
import { type AuthedRequest, requireAuth } from "../lib/session";
import { translate } from "../lib/translate";
import {
	assertQuotaAvailable,
	getClientForUser,
	isSubscriptionDuplicateError,
	QuotaExceededError,
	recordQuota,
} from "../lib/youtube";

export const subscriptionsRouter = Router();

const CHANNEL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const VIDEOS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const TRANSLATE_CONCURRENCY = 3;
const MAX_BULK = 50;

subscriptionsRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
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
		})
		.from(subscriptions)
		.innerJoin(channels, eq(subscriptions.channelId, channels.id))
		.where(eq(subscriptions.userId, userId))
		.all();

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

	const watchStats =
		channelIds.length > 0
			? db
					.select({
						channelId: channelWatchStats.channelId,
						lastWatchedAt: channelWatchStats.lastWatchedAt,
						watchCountTotal: channelWatchStats.watchCountTotal,
						watchCount30d: channelWatchStats.watchCount30d,
						watchCount90d: channelWatchStats.watchCount90d,
					})
					.from(channelWatchStats)
					.where(
						and(
							eq(channelWatchStats.userId, userId),
							inArray(channelWatchStats.channelId, channelIds),
						),
					)
					.all()
			: [];
	const watchStatsByChannel = new Map(watchStats.map((s) => [s.channelId, s]));

	const result = rows.map((r) => {
		const stat = watchStatsByChannel.get(r.channelId);
		return {
			...r,
			recentVideos: (videosByChannel.get(r.channelId) ?? []).map((v) => ({
				id: v.id,
				title: v.title,
				thumbnailUrl: v.thumbnailUrl,
				publishedAt: v.publishedAt,
			})),
			lastWatchedAt: stat?.lastWatchedAt ?? null,
			watchCountTotal: stat?.watchCountTotal ?? null,
			watchCount30d: stat?.watchCount30d ?? null,
			watchCount90d: stat?.watchCount90d ?? null,
		};
	});
	res.json({ subscriptions: result });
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
					const subscriptionId = item.id ?? null;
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
							subscriptionId,
							subscribedAt,
							lastSyncedAt: now,
						})
						.onConflictDoUpdate({
							target: [subscriptions.userId, subscriptions.channelId],
							set: { subscriptionId, lastSyncedAt: now, subscribedAt },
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

subscriptionsRouter.post(
	"/refresh-channels",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const force = req.query.force === "true";
		const cutoff = Date.now() - CHANNEL_CACHE_TTL_MS;
		try {
			const rows = db
				.select({ id: channels.id, lastSyncedAt: channels.lastSyncedAt })
				.from(subscriptions)
				.innerJoin(channels, eq(subscriptions.channelId, channels.id))
				.where(eq(subscriptions.userId, userId))
				.all();
			const targets = rows.filter((r) =>
				force ? true : r.lastSyncedAt == null || r.lastSyncedAt < cutoff,
			);

			if (targets.length === 0) {
				res.json({
					ok: true,
					updated: 0,
					skipped: rows.length,
					reason: "all_fresh",
				});
				return;
			}

			const client = await getClientForUser(userId);
			const yt = google.youtube({ version: "v3", auth: client });
			const now = Date.now();
			let updated = 0;
			for (let i = 0; i < targets.length; i += 50) {
				const batch = targets.slice(i, i + 50).map((t) => t.id);
				const apiRes = await yt.channels.list({
					part: ["snippet", "statistics", "contentDetails"],
					id: batch,
					maxResults: 50,
				});
				recordQuota(userId, "channels.list", 1);
				for (const ch of apiRes.data.items ?? []) {
					if (!ch.id) continue;
					const description = ch.snippet?.description ?? null;
					const descriptionLang = description
						? detectLanguage(description)
						: null;
					db.update(channels)
						.set({
							title: ch.snippet?.title ?? "(untitled)",
							description,
							descriptionLang,
							thumbnailUrl:
								ch.snippet?.thumbnails?.medium?.url ??
								ch.snippet?.thumbnails?.default?.url ??
								null,
							uploadsPlaylistId:
								ch.contentDetails?.relatedPlaylists?.uploads ?? null,
							videoCount: ch.statistics?.videoCount
								? Number(ch.statistics.videoCount)
								: null,
							subscriberCount: ch.statistics?.subscriberCount
								? Number(ch.statistics.subscriberCount)
								: null,
							lastSyncedAt: now,
						})
						.where(eq(channels.id, ch.id))
						.run();
					updated++;
				}
			}
			res.json({ ok: true, updated, skipped: rows.length - targets.length });
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "refresh_channels_failed", detail: msg });
		}
	},
);

subscriptionsRouter.post(
	"/refresh-recent-videos",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const force = req.query.force === "true";
		const cutoff = Date.now() - VIDEOS_CACHE_TTL_MS;
		try {
			const rows = db
				.select({
					id: channels.id,
					uploadsPlaylistId: channels.uploadsPlaylistId,
					lastVideoAt: channels.lastVideoAt,
				})
				.from(subscriptions)
				.innerJoin(channels, eq(subscriptions.channelId, channels.id))
				.where(
					and(
						eq(subscriptions.userId, userId),
						isNotNull(channels.uploadsPlaylistId),
					),
				)
				.all();

			const targets = rows.filter((r) => {
				if (!r.uploadsPlaylistId) return false;
				if (force) return true;
				return r.lastVideoAt == null || r.lastVideoAt < cutoff;
			});

			if (targets.length === 0) {
				res.json({
					ok: true,
					updated: 0,
					skipped: rows.length,
					reason: "all_fresh_or_no_uploads_playlist",
				});
				return;
			}

			const client = await getClientForUser(userId);
			const yt = google.youtube({ version: "v3", auth: client });
			let updated = 0;
			const failed: Array<{ channelId: string; error: string }> = [];
			for (const target of targets) {
				if (!target.uploadsPlaylistId) continue;
				const apiRes = await yt.playlistItems
					.list({
						part: ["snippet"],
						playlistId: target.uploadsPlaylistId,
						maxResults: 5,
					})
					.catch((err: unknown) => {
						failed.push({
							channelId: target.id,
							error: err instanceof Error ? err.message : String(err),
						});
						return null;
					});
				if (!apiRes) continue;
				recordQuota(userId, "playlistItems.list", 1);

				db.delete(recentVideos)
					.where(eq(recentVideos.channelId, target.id))
					.run();

				let mostRecentPublishedAt: number | null = null;
				const items = apiRes.data.items ?? [];
				for (let pos = 0; pos < items.length; pos++) {
					const item = items[pos];
					if (!item) continue;
					const videoId = item.snippet?.resourceId?.videoId;
					if (!videoId) continue;
					const publishedAtIso = item.snippet?.publishedAt;
					const publishedAt = publishedAtIso
						? Date.parse(publishedAtIso)
						: null;
					if (
						publishedAt &&
						(mostRecentPublishedAt == null ||
							publishedAt > mostRecentPublishedAt)
					) {
						mostRecentPublishedAt = publishedAt;
					}
					db.insert(recentVideos)
						.values({
							id: videoId,
							channelId: target.id,
							title: item.snippet?.title ?? "(untitled)",
							thumbnailUrl:
								item.snippet?.thumbnails?.medium?.url ??
								item.snippet?.thumbnails?.default?.url ??
								null,
							publishedAt,
							position: pos,
						})
						.onConflictDoUpdate({
							target: recentVideos.id,
							set: {
								channelId: target.id,
								title: item.snippet?.title ?? "(untitled)",
								thumbnailUrl:
									item.snippet?.thumbnails?.medium?.url ??
									item.snippet?.thumbnails?.default?.url ??
									null,
								publishedAt,
								position: pos,
							},
						})
						.run();
				}
				if (mostRecentPublishedAt != null) {
					db.update(channels)
						.set({ lastVideoAt: mostRecentPublishedAt })
						.where(eq(channels.id, target.id))
						.run();
				}
				updated++;
			}
			res.json({
				ok: true,
				updated,
				skipped: rows.length - targets.length,
				failed: failed.length,
				failures: failed.slice(0, 10),
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res
				.status(500)
				.json({ error: "refresh_recent_videos_failed", detail: msg });
		}
	},
);

subscriptionsRouter.post(
	"/translate-descriptions",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const force = req.query.force === "true";
		const controller = new AbortController();
		req.on("close", () => controller.abort());
		try {
			const rows = db
				.select({
					id: channels.id,
					description: channels.description,
					descriptionLang: channels.descriptionLang,
					descriptionJa: channels.descriptionJa,
				})
				.from(subscriptions)
				.innerJoin(channels, eq(subscriptions.channelId, channels.id))
				.where(eq(subscriptions.userId, userId))
				.all();

			const toTranslate = rows.filter((r) => {
				if (!r.description || r.description.trim().length === 0) return false;
				if (r.descriptionLang !== "en") return false;
				if (!force && r.descriptionJa) return false;
				return true;
			});

			if (toTranslate.length === 0) {
				res.json({
					ok: true,
					translated: 0,
					failed: 0,
					skipped: rows.length,
					reason: "nothing_to_translate",
				});
				return;
			}

			const failures: Array<{ channelId: string; error: string }> = [];
			await runWithConcurrency(
				toTranslate,
				TRANSLATE_CONCURRENCY,
				async (ch) => {
					if (!ch.description) return;
					try {
						const ja = await translate(
							ch.description,
							{ sourceLang: "en", targetLang: "ja" },
							userId,
						);
						db.update(channels)
							.set({ descriptionJa: ja })
							.where(eq(channels.id, ch.id))
							.run();
					} catch (err) {
						process.stderr.write(
							`translate failed for ${ch.id}: ${err instanceof Error ? err.message : String(err)}\n`,
						);
						failures.push({
							channelId: ch.id,
							error: sanitizeLlmError(err),
						});
					}
				},
				controller.signal,
			);

			const cancelled = controller.signal.aborted;
			res.json({
				ok: !cancelled,
				cancelled,
				translated: toTranslate.length - failures.length,
				failed: failures.length,
				skipped: rows.length - toTranslate.length,
				failures: failures.slice(0, 10),
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "translate_failed", detail: msg });
		}
	},
);

function parseChannelIdsBody(body: unknown): string[] | null {
	if (body == null || typeof body !== "object") return null;
	const arr = (body as { channelIds?: unknown }).channelIds;
	if (!Array.isArray(arr)) return null;
	if (arr.some((v) => typeof v !== "string" || v.length === 0)) return null;
	// Deduplicate to avoid wasted API calls / spurious "no_subscription_id" failures.
	return [...new Set(arr as string[])];
}

interface BulkOpResult {
	channelId: string;
	error: string;
}

function bulkResponseStatus(succeeded: number, failed: number): number {
	if (failed === 0) return 200;
	if (succeeded === 0) return 502;
	return 207; // Multi-Status: partial success
}

subscriptionsRouter.delete(
	"/",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const ids = parseChannelIdsBody(req.body);
		if (!ids) {
			res.status(400).json({ error: "channel_ids_required" });
			return;
		}
		if (ids.length === 0) {
			res.json({ removed: [], failed: [] });
			return;
		}
		if (ids.length > MAX_BULK) {
			res.status(400).json({
				error: "too_many",
				detail: `max ${MAX_BULK} channels per request`,
			});
			return;
		}
		try {
			assertQuotaAvailable(userId, ids.length * 50);
		} catch (err) {
			if (err instanceof QuotaExceededError) {
				res.status(429).json({ error: "quota_exceeded", detail: err.message });
				return;
			}
			throw err;
		}
		try {
			const client = await getClientForUser(userId);
			const yt = google.youtube({ version: "v3", auth: client });
			const removed: string[] = [];
			const failed: BulkOpResult[] = [];
			for (const channelId of ids) {
				const sub = db
					.select({ subscriptionId: subscriptions.subscriptionId })
					.from(subscriptions)
					.where(
						and(
							eq(subscriptions.userId, userId),
							eq(subscriptions.channelId, channelId),
						),
					)
					.get();
				const subId = sub?.subscriptionId ?? null;
				if (!subId) {
					failed.push({
						channelId,
						error: "no_subscription_id_run_sync_first",
					});
					continue;
				}
				try {
					await yt.subscriptions.delete({ id: subId });
					recordQuota(userId, "subscriptions.delete", 50);
				} catch (err) {
					failed.push({
						channelId,
						error: err instanceof Error ? err.message : String(err),
					});
					continue;
				}
				try {
					db.delete(subscriptions)
						.where(
							and(
								eq(subscriptions.userId, userId),
								eq(subscriptions.channelId, channelId),
							),
						)
						.run();
					removed.push(channelId);
				} catch (err) {
					// YouTube delete succeeded but local DB delete failed.
					// Channel will appear in /api/me/subscriptions until next sync; report so user can retry.
					failed.push({
						channelId,
						error: `youtube_deleted_local_stale: ${
							err instanceof Error ? err.message : String(err)
						}`,
					});
				}
			}
			res
				.status(bulkResponseStatus(removed.length, failed.length))
				.json({ removed, failed });
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "unsubscribe_failed", detail: msg });
		}
	},
);

subscriptionsRouter.post(
	"/resubscribe",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const ids = parseChannelIdsBody(req.body);
		if (!ids) {
			res.status(400).json({ error: "channel_ids_required" });
			return;
		}
		if (ids.length === 0) {
			res.json({ restored: [], failed: [] });
			return;
		}
		if (ids.length > MAX_BULK) {
			res.status(400).json({
				error: "too_many",
				detail: `max ${MAX_BULK} channels per request`,
			});
			return;
		}
		try {
			assertQuotaAvailable(userId, ids.length * 50);
		} catch (err) {
			if (err instanceof QuotaExceededError) {
				res.status(429).json({ error: "quota_exceeded", detail: err.message });
				return;
			}
			throw err;
		}
		try {
			const client = await getClientForUser(userId);
			const yt = google.youtube({ version: "v3", auth: client });
			const restored: string[] = [];
			const failed: BulkOpResult[] = [];
			const now = Date.now();
			for (const channelId of ids) {
				try {
					const apiRes = await yt.subscriptions.insert({
						part: ["snippet"],
						requestBody: {
							snippet: {
								resourceId: { kind: "youtube#channel", channelId },
							},
						},
					});
					recordQuota(userId, "subscriptions.insert", 50);
					const newSubId = apiRes.data.id ?? null;
					if (!newSubId) {
						failed.push({
							channelId,
							error: "no_subscription_id_in_response",
						});
						continue;
					}
					db.insert(subscriptions)
						.values({
							userId,
							channelId,
							subscriptionId: newSubId,
							subscribedAt: now,
							lastSyncedAt: now,
						})
						.onConflictDoUpdate({
							target: [subscriptions.userId, subscriptions.channelId],
							set: {
								subscriptionId: newSubId,
								subscribedAt: now,
								lastSyncedAt: now,
							},
						})
						.run();
					restored.push(channelId);
				} catch (err) {
					if (isSubscriptionDuplicateError(err)) {
						// Already subscribed — treat Undo as idempotent success.
						// Local subscription_id may be stale; user can run sync to refresh.
						db.insert(subscriptions)
							.values({
								userId,
								channelId,
								subscriptionId: null,
								subscribedAt: now,
								lastSyncedAt: now,
							})
							.onConflictDoNothing()
							.run();
						restored.push(channelId);
						continue;
					}
					failed.push({
						channelId,
						error: err instanceof Error ? err.message : String(err),
					});
				}
			}
			res
				.status(bulkResponseStatus(restored.length, failed.length))
				.json({ restored, failed });
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "resubscribe_failed", detail: msg });
		}
	},
);
