import { describe, expect, it } from "vitest";
import { detectLanguage, runWithConcurrency } from "./lang";

describe("detectLanguage", () => {
	it("detects Japanese (hiragana)", () => {
		expect(detectLanguage("こんにちは、私の名前は太郎です")).toBe("ja");
	});

	it("detects Japanese (mixed kanji + kana)", () => {
		expect(detectLanguage("テクノロジー系の動画を投稿しています")).toBe("ja");
	});

	it("detects English", () => {
		expect(
			detectLanguage("Welcome to the official channel for amazing content."),
		).toBe("en");
	});

	it("detects English with numbers and punctuation", () => {
		expect(
			detectLanguage(
				"Subscribe for daily videos! Check out https://example.com.",
			),
		).toBe("en");
	});

	it("returns unknown for very short text", () => {
		expect(detectLanguage("hi")).toBe("unknown");
		expect(detectLanguage("")).toBe("unknown");
	});

	it("treats sparse-CJK English text as English", () => {
		expect(
			detectLanguage(
				"Channel by 太郎 for daily tech news in English. Subscribe for more!",
			),
		).toBe("en");
	});
});

describe("runWithConcurrency", () => {
	it("preserves output order", async () => {
		const items = [1, 2, 3, 4, 5];
		const out = await runWithConcurrency(items, 2, async (x) => {
			await new Promise((r) => setTimeout(r, x % 3));
			return x * 10;
		});
		expect(out).toEqual([10, 20, 30, 40, 50]);
	});

	it("handles empty input", async () => {
		const out = await runWithConcurrency([], 3, async () => "x");
		expect(out).toEqual([]);
	});

	it("limits in-flight to concurrency", async () => {
		let inFlight = 0;
		let peak = 0;
		const items = Array.from({ length: 10 }, (_, i) => i);
		await runWithConcurrency(items, 3, async () => {
			inFlight++;
			peak = Math.max(peak, inFlight);
			await new Promise((r) => setTimeout(r, 10));
			inFlight--;
			return null;
		});
		expect(peak).toBeLessThanOrEqual(3);
		expect(peak).toBeGreaterThan(0);
	});
});
