// Pure scoring + reasoning for unsubscribe suggestions. No DB / no env / no I/O.

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_NORMALIZE_CAP_DAYS = 720;

export const SUGGEST_STALE_DAYS_THRESHOLD = 180;
export const SUGGEST_SUBSCRIBED_GUARD_DAYS = 30;

export interface ScoreInput {
	staleDays: number;
	neverWatched: boolean;
	watchCount30d: number;
	watchCount90d: number;
}

export function normalizeStaleDays(days: number): number {
	if (days <= 0) return 0;
	if (days >= STALE_NORMALIZE_CAP_DAYS) return 1;
	return days / STALE_NORMALIZE_CAP_DAYS;
}

/**
 * Score a channel for unsubscribe candidacy. Higher = more likely to drop.
 * Range [0, 1]. Falls back to staleness-only when the user has no watch history.
 */
export function score(input: ScoreInput, hasWatchData: boolean): number {
	if (!hasWatchData) {
		return normalizeStaleDays(input.staleDays);
	}
	return (
		0.4 * normalizeStaleDays(input.staleDays) +
		0.3 * (input.neverWatched ? 1 : 0) +
		0.2 * (1 / (1 + input.watchCount30d)) +
		0.1 * (1 / (1 + input.watchCount90d))
	);
}

/** Generate human-readable reasons (Japanese) for why a channel is a candidate. */
export function reasons(
	input: ScoreInput,
	lastVideoAt: number | null,
	hasWatchData: boolean,
): string[] {
	const r: string[] = [];
	if (lastVideoAt && input.staleDays > 365) {
		const years = Math.floor(input.staleDays / 365);
		r.push(`最終更新 ${years}年前`);
	} else if (lastVideoAt && input.staleDays > 180) {
		const months = Math.floor(input.staleDays / 30);
		r.push(`最終更新 ${months}か月前`);
	}
	if (hasWatchData) {
		if (input.neverWatched) {
			r.push("視聴履歴なし");
		} else if (input.watchCount30d === 0 && input.watchCount90d === 0) {
			r.push("90日間視聴なし");
		} else if (input.watchCount30d === 0) {
			r.push("30日間視聴なし");
		}
	}
	return r;
}

/**
 * Default candidate filter: stale > 180 days OR (neverWatched AND subscribed > 30 days ago).
 * The 30-day subscription guard avoids dumping fresh subscriptions before they accumulate any history.
 */
export function isCandidate(args: {
	staleDays: number;
	neverWatched: boolean;
	subscribedAt: number | null;
	now: number;
	hasWatchData: boolean;
}): boolean {
	if (args.staleDays > SUGGEST_STALE_DAYS_THRESHOLD) return true;
	if (!args.hasWatchData) return false;
	if (!args.neverWatched) return false;
	if (args.subscribedAt == null) return true;
	const subscribedDays = Math.floor((args.now - args.subscribedAt) / DAY_MS);
	return subscribedDays > SUGGEST_SUBSCRIBED_GUARD_DAYS;
}
