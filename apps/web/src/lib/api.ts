export interface MeResponse {
	id: string;
	email: string;
	displayName: string | null;
	pictureUrl: string | null;
}

export interface SubscriptionRow {
	channelId: string;
	subscribedAt: number | null;
	lastSyncedAt: number;
	title: string;
	thumbnailUrl: string | null;
}

export interface SubscriptionsResponse {
	subscriptions: SubscriptionRow[];
}

export interface SyncResponse {
	ok: boolean;
	imported: number;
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

export async function logout(): Promise<void> {
	await fetch("/auth/logout", { method: "POST", credentials: "include" });
}
