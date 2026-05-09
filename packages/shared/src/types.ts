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

export interface Subscription {
	channelId: string;
	subscribedAt: number | null;
	lastSyncedAt: number;
	title: string;
	thumbnailUrl: string | null;
}

export interface SyncResult {
	ok: boolean;
	imported: number;
}
