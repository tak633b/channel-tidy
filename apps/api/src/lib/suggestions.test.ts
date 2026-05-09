import { describe, expect, it } from "vitest";
import { isCandidate, normalizeStaleDays, reasons, score } from "./suggestions";

describe("normalizeStaleDays", () => {
	it("zero for fresh", () => {
		expect(normalizeStaleDays(0)).toBe(0);
		expect(normalizeStaleDays(-100)).toBe(0);
	});
	it("max at >= 720 days", () => {
		expect(normalizeStaleDays(720)).toBe(1);
		expect(normalizeStaleDays(2000)).toBe(1);
	});
	it("linear in between", () => {
		expect(normalizeStaleDays(360)).toBeCloseTo(0.5, 5);
		expect(normalizeStaleDays(180)).toBeCloseTo(0.25, 5);
	});
});

describe("score", () => {
	it("max for never-watched, very stale", () => {
		const s = score(
			{
				staleDays: 1000,
				neverWatched: true,
				watchCount30d: 0,
				watchCount90d: 0,
			},
			true,
		);
		// 0.4*1 + 0.3*1 + 0.2*1 + 0.1*1 = 1
		expect(s).toBeCloseTo(1, 5);
	});

	it("near zero for fresh, frequently watched", () => {
		const s = score(
			{
				staleDays: 0,
				neverWatched: false,
				watchCount30d: 50,
				watchCount90d: 200,
			},
			true,
		);
		expect(s).toBeLessThan(0.01);
	});

	it("falls back to staleness when no watch data", () => {
		const s = score(
			{
				staleDays: 360,
				neverWatched: false,
				watchCount30d: 0,
				watchCount90d: 0,
			},
			false,
		);
		expect(s).toBeCloseTo(0.5, 5);
	});

	it("watch frequency reduces score", () => {
		const stale360 = { staleDays: 360, neverWatched: false };
		const sLow = score(
			{ ...stale360, watchCount30d: 0, watchCount90d: 0 },
			true,
		);
		const sHigh = score(
			{ ...stale360, watchCount30d: 30, watchCount90d: 90 },
			true,
		);
		expect(sHigh).toBeLessThan(sLow);
	});
});

describe("reasons", () => {
	const lastVideo = Date.now() - 400 * 24 * 60 * 60 * 1000;

	it("emits 年前 for >365 days", () => {
		const r = reasons(
			{
				staleDays: 400,
				neverWatched: false,
				watchCount30d: 5,
				watchCount90d: 20,
			},
			lastVideo,
			true,
		);
		expect(r).toContain("最終更新 1年前");
	});

	it("emits か月前 for >180 days but <=365", () => {
		const r = reasons(
			{
				staleDays: 220,
				neverWatched: false,
				watchCount30d: 0,
				watchCount90d: 0,
			},
			Date.now() - 220 * 24 * 60 * 60 * 1000,
			true,
		);
		expect(r.some((s) => s.includes("か月前"))).toBe(true);
	});

	it("notes 視聴履歴なし when neverWatched", () => {
		const r = reasons(
			{
				staleDays: 100,
				neverWatched: true,
				watchCount30d: 0,
				watchCount90d: 0,
			},
			Date.now(),
			true,
		);
		expect(r).toContain("視聴履歴なし");
	});

	it("does not emit watch reasons when no watch data", () => {
		const r = reasons(
			{
				staleDays: 100,
				neverWatched: false,
				watchCount30d: 0,
				watchCount90d: 0,
			},
			Date.now(),
			false,
		);
		expect(r.every((s) => !s.includes("視聴"))).toBe(true);
	});
});

describe("isCandidate", () => {
	const now = Date.now();
	it("yes when stale > 180", () => {
		expect(
			isCandidate({
				staleDays: 200,
				neverWatched: false,
				subscribedAt: now,
				now,
				hasWatchData: true,
			}),
		).toBe(true);
	});

	it("no when stale <= 180 and watched recently", () => {
		expect(
			isCandidate({
				staleDays: 50,
				neverWatched: false,
				subscribedAt: null,
				now,
				hasWatchData: true,
			}),
		).toBe(false);
	});

	it("yes when neverWatched and subscribed > 30 days", () => {
		expect(
			isCandidate({
				staleDays: 0,
				neverWatched: true,
				subscribedAt: now - 60 * 24 * 60 * 60 * 1000,
				now,
				hasWatchData: true,
			}),
		).toBe(true);
	});

	it("no when neverWatched but newly subscribed", () => {
		expect(
			isCandidate({
				staleDays: 0,
				neverWatched: true,
				subscribedAt: now - 5 * 24 * 60 * 60 * 1000,
				now,
				hasWatchData: true,
			}),
		).toBe(false);
	});

	it("ignores neverWatched when no watch data, falls back to staleness only", () => {
		expect(
			isCandidate({
				staleDays: 30,
				neverWatched: true,
				subscribedAt: now - 365 * 24 * 60 * 60 * 1000,
				now,
				hasWatchData: false,
			}),
		).toBe(false);
	});
});
