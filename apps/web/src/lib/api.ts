export interface MeResponse {
	id: string;
	email: string;
	displayName: string | null;
	pictureUrl: string | null;
}

export interface RecentVideo {
	id: string;
	title: string;
	thumbnailUrl: string | null;
	publishedAt: number | null;
}

export interface ChannelWithVideos {
	channelId: string;
	title: string;
	description: string | null;
	descriptionLang: string | null;
	descriptionJa: string | null;
	thumbnailUrl: string | null;
	lastVideoAt: number | null;
	videoCount: number | null;
	subscriberCount: number | null;
	lastSyncedAt: number | null;
	subscribedAt: number | null;
	recentVideos: RecentVideo[];
	lastWatchedAt: number | null;
	watchCountTotal: number | null;
	watchCount30d: number | null;
	watchCount90d: number | null;
}

export interface SubscriptionsResponse {
	subscriptions: ChannelWithVideos[];
}

export interface SyncResponse {
	ok: boolean;
	imported: number;
}

export interface RefreshResponse {
	ok: boolean;
	updated: number;
	skipped?: number;
	reason?: string;
}

export interface TranslateResponse {
	ok: boolean;
	translated: number;
	failed: number;
	skipped: number;
	reason?: string;
	failures?: Array<{ channelId: string; error: string }>;
}

export interface TakeoutImportResponse {
	ok: boolean;
	imported: number;
	totalRows: number;
	skipped: number;
	resolved: number;
	unresolved: number;
	channelsWithStats?: number;
	reason?: string;
}

export interface SuggestionItem {
	channel: ChannelWithVideos;
	score: number;
	reasons: string[];
	isCandidate: boolean;
}

export interface SuggestionsResponse {
	suggestions: SuggestionItem[];
	hasWatchData: boolean;
	totalSubscribed: number;
	dismissedCount: number;
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
	if (!res.ok) {
		const text = await res.text();
		throw new Error(`${res.status} ${text.slice(0, 200)}`);
	}
	return (await res.json()) as T;
}

export async function fetchMe(): Promise<MeResponse | null> {
	const res = await fetch("/api/me", { credentials: "include" });
	if (res.status === 401) return null;
	return jsonOrThrow<MeResponse>(res);
}

export async function fetchSubscriptions(): Promise<SubscriptionsResponse> {
	const res = await fetch("/api/me/subscriptions", { credentials: "include" });
	return jsonOrThrow<SubscriptionsResponse>(res);
}

export async function syncSubscriptions(): Promise<SyncResponse> {
	const res = await fetch("/api/me/subscriptions/sync", {
		method: "POST",
		credentials: "include",
	});
	return jsonOrThrow<SyncResponse>(res);
}

export async function refreshChannels(force = false): Promise<RefreshResponse> {
	const url = `/api/me/subscriptions/refresh-channels${force ? "?force=true" : ""}`;
	const res = await fetch(url, { method: "POST", credentials: "include" });
	return jsonOrThrow<RefreshResponse>(res);
}

export async function refreshRecentVideos(
	force = false,
): Promise<RefreshResponse> {
	const url = `/api/me/subscriptions/refresh-recent-videos${force ? "?force=true" : ""}`;
	const res = await fetch(url, { method: "POST", credentials: "include" });
	return jsonOrThrow<RefreshResponse>(res);
}

export async function translateDescriptions(
	force = false,
): Promise<TranslateResponse> {
	const url = `/api/me/subscriptions/translate-descriptions${force ? "?force=true" : ""}`;
	const res = await fetch(url, { method: "POST", credentials: "include" });
	return jsonOrThrow<TranslateResponse>(res);
}

export async function importTakeout(
	file: File,
): Promise<TakeoutImportResponse> {
	const form = new FormData();
	form.append("file", file);
	const res = await fetch("/api/import/takeout", {
		method: "POST",
		credentials: "include",
		body: form,
	});
	return jsonOrThrow<TakeoutImportResponse>(res);
}

export async function fetchSuggestions(): Promise<SuggestionsResponse> {
	const res = await fetch("/api/me/suggestions", { credentials: "include" });
	return jsonOrThrow<SuggestionsResponse>(res);
}

export async function dismissSuggestion(channelId: string): Promise<void> {
	const res = await fetch(
		`/api/me/suggestions/dismiss/${encodeURIComponent(channelId)}`,
		{ method: "POST", credentials: "include" },
	);
	await jsonOrThrow(res);
}

export async function undismissSuggestion(channelId: string): Promise<void> {
	const res = await fetch(
		`/api/me/suggestions/undismiss/${encodeURIComponent(channelId)}`,
		{ method: "POST", credentials: "include" },
	);
	await jsonOrThrow(res);
}

export async function logout(): Promise<void> {
	await fetch("/auth/logout", { method: "POST", credentials: "include" });
}
