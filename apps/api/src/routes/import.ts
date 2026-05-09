import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { google } from "googleapis";
import multer from "multer";
import { db } from "../db/client";
import { watchHistory } from "../db/schema";
import { type AuthedRequest, requireAuth } from "../lib/session";
import { recomputeWatchStats } from "../lib/watchStats";
import { getClientForUser, recordQuota } from "../lib/youtube";
import { parseWatchHistoryJson } from "../parsers/takeout";

export const importRouter = Router();

const uploadDir = path.resolve(process.cwd(), "data/uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
	storage: multer.diskStorage({
		destination: (_req, _file, cb) => cb(null, uploadDir),
		filename: (_req, file, cb) => {
			const safe = file.originalname.replace(/[^A-Za-z0-9._-]/g, "_");
			cb(null, `${Date.now()}-${safe}`);
		},
	}),
	limits: { fileSize: 500 * 1024 * 1024 },
});

const INSERT_CHUNK = 500;
const RESOLVE_BATCH = 50;

importRouter.post(
	"/takeout",
	requireAuth,
	upload.single("file"),
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}
		const filePath = req.file?.path;
		if (!filePath) {
			res.status(400).json({ error: "file_required" });
			return;
		}

		const cleanup = (): void => {
			try {
				fs.unlinkSync(filePath);
			} catch {
				// ignore
			}
		};

		try {
			const text = fs.readFileSync(filePath, "utf8");
			let json: unknown;
			try {
				json = JSON.parse(text);
			} catch (err) {
				cleanup();
				res.status(400).json({
					error: "invalid_json",
					detail:
						err instanceof Error
							? err.message
							: "JSON parse failed (HTML format not supported — re-export Takeout as JSON)",
				});
				return;
			}

			const parsed = parseWatchHistoryJson(json);
			if (parsed.entries.length === 0) {
				cleanup();
				res.json({
					ok: true,
					imported: 0,
					totalRows: parsed.totalRows,
					skipped: parsed.skipped,
					resolved: 0,
					unresolved: 0,
					reason: "no_entries",
				});
				return;
			}

			const rows = parsed.entries.map((e) => ({
				userId,
				videoId: e.videoId,
				channelId: e.channelId,
				watchedAt: e.watchedAt,
				source: "takeout-json",
			}));
			for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
				db.insert(watchHistory)
					.values(rows.slice(i, i + INSERT_CHUNK))
					.run();
			}

			const unresolvedVideoIds = Array.from(
				new Set(
					parsed.entries.filter((e) => !e.channelId).map((e) => e.videoId),
				),
			);
			let resolved = 0;
			if (unresolvedVideoIds.length > 0) {
				try {
					const client = await getClientForUser(userId);
					const yt = google.youtube({ version: "v3", auth: client });
					for (let i = 0; i < unresolvedVideoIds.length; i += RESOLVE_BATCH) {
						const batch = unresolvedVideoIds.slice(i, i + RESOLVE_BATCH);
						const apiRes = await yt.videos.list({
							part: ["snippet"],
							id: batch,
						});
						recordQuota(userId, "videos.list", 1);
						for (const v of apiRes.data.items ?? []) {
							const vid = v.id;
							const cid = v.snippet?.channelId;
							if (!vid || !cid) continue;
							db.update(watchHistory)
								.set({ channelId: cid })
								.where(
									and(
										eq(watchHistory.userId, userId),
										eq(watchHistory.videoId, vid),
									),
								)
								.run();
							resolved++;
						}
					}
				} catch (err) {
					process.stderr.write(
						`takeout import: resolve failed: ${err instanceof Error ? err.message : String(err)}\n`,
					);
				}
			}

			const stats = recomputeWatchStats(userId);
			cleanup();

			res.json({
				ok: true,
				imported: parsed.entries.length,
				totalRows: parsed.totalRows,
				skipped: parsed.skipped,
				resolved,
				unresolved: unresolvedVideoIds.length - resolved,
				channelsWithStats: stats.channels,
			});
		} catch (err) {
			cleanup();
			const msg = err instanceof Error ? err.message : String(err);
			res.status(500).json({ error: "import_failed", detail: msg });
		}
	},
);
