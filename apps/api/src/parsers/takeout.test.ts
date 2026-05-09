import { describe, expect, it } from "vitest";
import {
	extractChannelId,
	extractVideoId,
	parseWatchHistoryJson,
} from "./takeout";

describe("extractVideoId", () => {
	it("extracts from standard watch URL", () => {
		expect(extractVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
			"dQw4w9WgXcQ",
		);
	});
	it("extracts when other params present", () => {
		expect(
			extractVideoId(
				"https://www.youtube.com/watch?t=42&v=dQw4w9WgXcQ&list=PL",
			),
		).toBe("dQw4w9WgXcQ");
	});
	it("returns null when no v param", () => {
		expect(extractVideoId("https://www.youtube.com/watch")).toBeNull();
		expect(extractVideoId("https://example.com")).toBeNull();
	});
});

describe("extractChannelId", () => {
	it("extracts from /channel/ URL", () => {
		expect(
			extractChannelId(
				"https://www.youtube.com/channel/UCBR8-60-B28hp2BmDPdntcQ",
			),
		).toBe("UCBR8-60-B28hp2BmDPdntcQ");
	});
	it("returns null for /@handle URL", () => {
		expect(extractChannelId("https://www.youtube.com/@SomeChannel")).toBeNull();
	});
});

describe("parseWatchHistoryJson", () => {
	it("parses a typical entry", () => {
		const fixture = [
			{
				header: "YouTube",
				title: "Watched Sample Video",
				titleUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
				subtitles: [
					{
						name: "Sample Channel",
						url: "https://www.youtube.com/channel/UCBR8-60-B28hp2BmDPdntcQ",
					},
				],
				time: "2024-03-15T12:34:56.789Z",
				products: ["YouTube"],
			},
		];
		const result = parseWatchHistoryJson(fixture);
		expect(result.entries).toHaveLength(1);
		expect(result.entries[0]?.videoId).toBe("dQw4w9WgXcQ");
		expect(result.entries[0]?.channelId).toBe("UCBR8-60-B28hp2BmDPdntcQ");
		expect(result.entries[0]?.watchedAt).toBe(
			Date.parse("2024-03-15T12:34:56.789Z"),
		);
		expect(result.skipped).toBe(0);
	});

	it("skips entries missing videoId", () => {
		const fixture = [
			{ header: "YouTube", time: "2024-01-01T00:00:00Z", titleUrl: "" },
			{
				header: "YouTube",
				time: "2024-01-02T00:00:00Z",
				titleUrl: "https://www.youtube.com/watch?v=abcdefghijk",
			},
		];
		const result = parseWatchHistoryJson(fixture);
		expect(result.entries).toHaveLength(1);
		expect(result.entries[0]?.videoId).toBe("abcdefghijk");
		expect(result.skipped).toBe(1);
	});

	it("skips non-YouTube items", () => {
		const fixture = [
			{
				header: "Google Search",
				title: "Searched for X",
				time: "2024-01-01T00:00:00Z",
			},
			{
				header: "YouTube",
				titleUrl: "https://www.youtube.com/watch?v=abcdefghijk",
				time: "2024-01-02T00:00:00Z",
			},
		];
		const result = parseWatchHistoryJson(fixture);
		expect(result.entries).toHaveLength(1);
		expect(result.skipped).toBe(1);
	});

	it("handles missing subtitles (channel)", () => {
		const fixture = [
			{
				header: "YouTube",
				titleUrl: "https://www.youtube.com/watch?v=abcdefghijk",
				time: "2024-01-01T00:00:00Z",
			},
		];
		const result = parseWatchHistoryJson(fixture);
		expect(result.entries[0]?.channelId).toBeNull();
	});

	it("throws when input is not an array", () => {
		expect(() => parseWatchHistoryJson({})).toThrow();
		expect(() => parseWatchHistoryJson(null)).toThrow();
	});

	it("totalRows reflects raw input length", () => {
		const fixture = Array.from({ length: 50 }, (_, i) => ({
			header: i % 2 === 0 ? "YouTube" : "Google Search",
			titleUrl: `https://www.youtube.com/watch?v=video${i.toString().padStart(7, "0")}`,
			time: "2024-01-01T00:00:00Z",
		}));
		const result = parseWatchHistoryJson(fixture);
		expect(result.totalRows).toBe(50);
		expect(result.entries).toHaveLength(25);
		expect(result.skipped).toBe(25);
	});
});
