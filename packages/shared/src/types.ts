// Shared types between web and api.

export interface ApiResponse<T> {
	success: boolean;
	data?: T;
	error?: string;
}

export interface HealthResponse {
	ok: boolean;
	service: string;
	version: string;
}

export interface User {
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

export interface SyncResult {
	ok: boolean;
	imported: number;
}

export interface RefreshResult {
	ok: boolean;
	updated: number;
	skipped?: number;
	reason?: string;
}

export interface TranslateResult {
	ok: boolean;
	translated: number;
	failed: number;
	skipped: number;
	reason?: string;
}

export interface TakeoutImportResult {
	ok: boolean;
	imported: number;
	totalRows: number;
	skipped: number;
	resolved: number;
	unresolved: number;
	channelsWithStats?: number;
}

export interface SuggestionItem {
	channel: ChannelWithVideos;
	score: number;
	reasons: string[];
	isCandidate: boolean;
}

export interface SuggestionsResult {
	suggestions: SuggestionItem[];
	hasWatchData: boolean;
	totalSubscribed: number;
	dismissedCount: number;
}
