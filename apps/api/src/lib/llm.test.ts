import { describe, expect, it } from "vitest";
import {
	defaultBaseUrl,
	isValidProvider,
	LLM_PROVIDERS,
	providerNeedsApiKey,
} from "./llm";

describe("LLM_PROVIDERS", () => {
	it("contains expected 7 providers", () => {
		expect(LLM_PROVIDERS).toEqual([
			"omlx",
			"ollama",
			"lmstudio",
			"openai",
			"anthropic",
			"google",
			"openrouter",
		]);
	});
});

describe("defaultBaseUrl", () => {
	it("returns localhost ports for local providers", () => {
		expect(defaultBaseUrl("omlx")).toBe("http://localhost:11437/v1");
		expect(defaultBaseUrl("ollama")).toBe("http://localhost:11434/v1");
		expect(defaultBaseUrl("lmstudio")).toBe("http://localhost:1234/v1");
	});

	it("returns null for SDK-default providers", () => {
		expect(defaultBaseUrl("openai")).toBeNull();
		expect(defaultBaseUrl("anthropic")).toBeNull();
		expect(defaultBaseUrl("google")).toBeNull();
	});

	it("returns openrouter URL", () => {
		expect(defaultBaseUrl("openrouter")).toBe("https://openrouter.ai/api/v1");
	});
});

describe("providerNeedsApiKey", () => {
	it("is false for local providers", () => {
		expect(providerNeedsApiKey("omlx")).toBe(false);
		expect(providerNeedsApiKey("ollama")).toBe(false);
		expect(providerNeedsApiKey("lmstudio")).toBe(false);
	});

	it("is true for cloud providers", () => {
		expect(providerNeedsApiKey("openai")).toBe(true);
		expect(providerNeedsApiKey("anthropic")).toBe(true);
		expect(providerNeedsApiKey("google")).toBe(true);
		expect(providerNeedsApiKey("openrouter")).toBe(true);
	});
});

describe("isValidProvider", () => {
	it("accepts known providers", () => {
		for (const p of LLM_PROVIDERS) {
			expect(isValidProvider(p)).toBe(true);
		}
	});

	it("rejects unknown strings", () => {
		expect(isValidProvider("")).toBe(false);
		expect(isValidProvider("cohere")).toBe(false);
		expect(isValidProvider("OPENAI")).toBe(false);
	});
});
