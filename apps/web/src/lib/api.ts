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
	cancelled?: boolean;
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

export interface BulkOpFailure {
	channelId: string;
	error: string;
}

export interface BulkUnsubscribeResponse {
	removed: string[];
	failed: BulkOpFailure[];
}

export interface BulkResubscribeResponse {
	restored: string[];
	failed: BulkOpFailure[];
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
	if (!res.ok) {
		const text = await res.text();
		throw new Error(`${res.status} ${text.slice(0, 200)}`);
	}
	return (await res.json()) as T;
}

/** Like jsonOrThrow but accepts 207 Multi-Status as a partial-success result. */
async function jsonAcceptingMultiStatus<T>(res: Response): Promise<T> {
	if (res.status === 207 || res.ok) {
		try {
			return (await res.json()) as T;
		} catch (err) {
			throw new Error(
				`${res.status} response body parse failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}
	const text = await res.text();
	throw new Error(`${res.status} ${text.slice(0, 200)}`);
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
	signal?: AbortSignal,
): Promise<TranslateResponse> {
	const url = `/api/me/subscriptions/translate-descriptions${force ? "?force=true" : ""}`;
	const res = await fetch(url, {
		method: "POST",
		credentials: "include",
		signal,
	});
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

export async function bulkUnsubscribe(
	channelIds: string[],
): Promise<BulkUnsubscribeResponse> {
	const res = await fetch("/api/me/subscriptions", {
		method: "DELETE",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ channelIds }),
	});
	return jsonAcceptingMultiStatus<BulkUnsubscribeResponse>(res);
}

export async function bulkResubscribe(
	channelIds: string[],
): Promise<BulkResubscribeResponse> {
	const res = await fetch("/api/me/subscriptions/resubscribe", {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ channelIds }),
	});
	return jsonAcceptingMultiStatus<BulkResubscribeResponse>(res);
}

// --- LLM settings ---

export type LLMProvider =
	| "omlx"
	| "ollama"
	| "lmstudio"
	| "openai"
	| "anthropic"
	| "google"
	| "openrouter";

export const LLM_PROVIDERS: readonly LLMProvider[] = [
	"omlx",
	"ollama",
	"lmstudio",
	"openai",
	"anthropic",
	"google",
	"openrouter",
] as const;

export interface LLMSettingsConfigured {
	configured: true;
	provider: LLMProvider;
	model: string;
	baseUrl: string | null;
	hasApiKey: boolean;
	defaultBaseUrl: string | null;
	needsApiKey: boolean;
}

export interface LLMSettingsNotConfigured {
	configured: false;
}

export type LLMSettingsResponse =
	| LLMSettingsConfigured
	| LLMSettingsNotConfigured;

export interface LLMSettingsPutBody {
	provider: LLMProvider;
	model: string;
	baseUrl?: string | null;
	apiKey?: string | null;
}

export interface LLMTestResponse {
	ok: true;
	sample: string;
	provider: LLMProvider;
	model: string;
}

export async function fetchLlmSettings(): Promise<LLMSettingsResponse> {
	const res = await fetch("/api/me/llm-settings", { credentials: "include" });
	return jsonOrThrow<LLMSettingsResponse>(res);
}

export async function saveLlmSettings(
	body: LLMSettingsPutBody,
): Promise<LLMSettingsResponse> {
	const res = await fetch("/api/me/llm-settings", {
		method: "PUT",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	return jsonOrThrow<LLMSettingsResponse>(res);
}

export async function deleteLlmSettings(): Promise<void> {
	const res = await fetch("/api/me/llm-settings", {
		method: "DELETE",
		credentials: "include",
	});
	await jsonOrThrow(res);
}

export async function testLlmSettings(
	body?: LLMSettingsPutBody,
): Promise<LLMTestResponse> {
	const res = await fetch("/api/me/llm-settings/test", {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: body ? JSON.stringify(body) : "{}",
	});
	return jsonOrThrow<LLMTestResponse>(res);
}

export async function logout(): Promise<void> {
	await fetch("/auth/logout", { method: "POST", credentials: "include" });
}
