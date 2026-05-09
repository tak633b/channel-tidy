// Pure parsers for Google Takeout YouTube watch-history.json.
// HTML format support TBD — instruct users to re-export as JSON for now.

export interface TakeoutWatchEntry {
	videoId: string;
	channelId: string | null;
	watchedAt: number;
}

export interface TakeoutParseResult {
	entries: TakeoutWatchEntry[];
	totalRows: number;
	skipped: number;
}

export function extractVideoId(url: string): string | null {
	const m = url.match(/[?&]v=([A-Za-z0-9_-]{6,})/);
	return m?.[1] ?? null;
}

export function extractChannelId(url: string): string | null {
	const m = url.match(/\/channel\/([A-Za-z0-9_-]{6,})/);
	return m?.[1] ?? null;
}

interface TakeoutJsonItem {
	header?: unknown;
	title?: unknown;
	titleUrl?: unknown;
	subtitles?: unknown;
	time?: unknown;
	products?: unknown;
}

function isYouTubeItem(item: TakeoutJsonItem): boolean {
	if (item.header === "YouTube") return true;
	if (Array.isArray(item.products) && item.products.includes("YouTube"))
		return true;
	return false;
}

/**
 * Parse Google Takeout YouTube watch-history.json.
 * Tolerant: skips entries missing videoId or time.
 */
export function parseWatchHistoryJson(json: unknown): TakeoutParseResult {
	if (!Array.isArray(json)) {
		throw new Error("expected JSON array (Takeout watch-history.json format)");
	}
	const entries: TakeoutWatchEntry[] = [];
	let skipped = 0;
	for (const raw of json) {
		if (raw == null || typeof raw !== "object") {
			skipped++;
			continue;
		}
		const item = raw as TakeoutJsonItem;
		if (!isYouTubeItem(item)) {
			skipped++;
			continue;
		}
		const titleUrl = typeof item.titleUrl === "string" ? item.titleUrl : null;
		const videoId = titleUrl ? extractVideoId(titleUrl) : null;
		if (!videoId) {
			skipped++;
			continue;
		}
		const timeStr = typeof item.time === "string" ? item.time : null;
		const time = timeStr ? Date.parse(timeStr) : Number.NaN;
		if (Number.isNaN(time)) {
			skipped++;
			continue;
		}
		let channelId: string | null = null;
		if (Array.isArray(item.subtitles) && item.subtitles.length > 0) {
			const sub = item.subtitles[0] as { url?: unknown };
			const subUrl = typeof sub?.url === "string" ? sub.url : null;
			if (subUrl) channelId = extractChannelId(subUrl);
		}
		entries.push({ videoId, channelId, watchedAt: time });
	}
	return { entries, totalRows: json.length, skipped };
}
