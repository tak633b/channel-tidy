// Pure language and concurrency utilities. No DB / no env / no fetch.
// Kept separate from translate.ts so unit tests can import without triggering
// db/client.ts module-level side effects (better-sqlite3 init).

export type Lang = "ja" | "en" | "unknown";

/**
 * Detect language by character ratio.
 *  - >10% hiragana/katakana/CJK → 'ja'
 *  - else >70% ASCII → 'en'
 *  - else 'unknown'
 */
export function detectLanguage(text: string): Lang {
	if (!text) return "unknown";
	const trimmed = text.trim();
	if (trimmed.length < 5) return "unknown";

	let ascii = 0;
	let cjk = 0;
	let total = 0;
	for (const ch of trimmed) {
		const code = ch.codePointAt(0);
		if (code == null) continue;
		total++;
		if (code < 128) ascii++;
		if (
			(code >= 0x3040 && code <= 0x30ff) ||
			(code >= 0x4e00 && code <= 0x9fff)
		) {
			cjk++;
		}
	}
	if (total === 0) return "unknown";
	if (cjk / total > 0.1) return "ja";
	if (ascii / total > 0.7) return "en";
	return "unknown";
}

/** Run async fn over items with at most `concurrency` in-flight. Preserves output order.
 *  Optionally accepts an AbortSignal — aborted workers stop picking new items. */
export async function runWithConcurrency<T, R>(
	items: readonly T[],
	concurrency: number,
	fn: (item: T, index: number) => Promise<R>,
	signal?: AbortSignal,
): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let cursor = 0;
	const workers = Array.from(
		{ length: Math.min(concurrency, items.length) },
		async () => {
			while (true) {
				if (signal?.aborted) break;
				const idx = cursor++;
				if (idx >= items.length) break;
				const item = items[idx];
				if (item === undefined) break;
				results[idx] = await fn(item, idx);
			}
		},
	);
	await Promise.all(workers);
	return results;
}
