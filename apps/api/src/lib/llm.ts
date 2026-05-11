import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { userLlmSettings } from "../db/schema";
import { decrypt } from "./crypto";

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

interface ProviderDefault {
	baseUrl: string | null;
	needsApiKey: boolean;
}

const DEFAULTS: Record<LLMProvider, ProviderDefault> = {
	omlx: { baseUrl: "http://localhost:11437/v1", needsApiKey: false },
	ollama: { baseUrl: "http://localhost:11434/v1", needsApiKey: false },
	lmstudio: { baseUrl: "http://localhost:1234/v1", needsApiKey: false },
	openai: { baseUrl: null, needsApiKey: true },
	anthropic: { baseUrl: null, needsApiKey: true },
	google: { baseUrl: null, needsApiKey: true },
	openrouter: {
		baseUrl: "https://openrouter.ai/api/v1",
		needsApiKey: true,
	},
};

export function defaultBaseUrl(provider: LLMProvider): string | null {
	return DEFAULTS[provider].baseUrl;
}

export function providerNeedsApiKey(provider: LLMProvider): boolean {
	return DEFAULTS[provider].needsApiKey;
}

export function isValidProvider(s: string): s is LLMProvider {
	return (LLM_PROVIDERS as readonly string[]).includes(s);
}

export interface ResolvedLLMSettings {
	provider: LLMProvider;
	model: string;
	baseUrl: string | null;
	apiKey: string | null;
}

export function getLLMSettingsForUser(
	userId: string,
): ResolvedLLMSettings | null {
	const row = db
		.select()
		.from(userLlmSettings)
		.where(eq(userLlmSettings.userId, userId))
		.get();
	if (!row) return null;
	if (!isValidProvider(row.provider)) return null;
	return {
		provider: row.provider,
		model: row.model,
		baseUrl: row.baseUrl ?? null,
		apiKey: row.encryptedApiKey ? decrypt(row.encryptedApiKey) : null,
	};
}

/**
 * Build a Vercel AI SDK LanguageModel from resolved settings.
 * Throws if required API key is missing or provider invalid.
 */
export function createModelFromSettings(
	settings: ResolvedLLMSettings,
): LanguageModel {
	const { provider, model, baseUrl, apiKey } = settings;
	switch (provider) {
		case "omlx":
		case "ollama":
		case "lmstudio":
		case "openrouter": {
			const resolved = baseUrl ?? DEFAULTS[provider].baseUrl;
			if (!resolved) {
				throw new Error(`no baseURL configured for ${provider}`);
			}
			if (providerNeedsApiKey(provider) && !apiKey) {
				throw new Error(`API key required for ${provider}`);
			}
			const p = createOpenAI({
				baseURL: resolved,
				apiKey: apiKey ?? "noop",
			});
			return p(model);
		}
		case "openai": {
			if (!apiKey) throw new Error("API key required for openai");
			return createOpenAI({ apiKey })(model);
		}
		case "anthropic": {
			if (!apiKey) throw new Error("API key required for anthropic");
			return createAnthropic({ apiKey })(model);
		}
		case "google": {
			if (!apiKey) throw new Error("API key required for google");
			return createGoogleGenerativeAI({ apiKey })(model);
		}
	}
}

export function createModelForUser(userId: string): LanguageModel {
	const settings = getLLMSettingsForUser(userId);
	if (!settings) {
		throw new Error("LLM not configured. Visit /settings/llm");
	}
	return createModelFromSettings(settings);
}

/**
 * Convert an LLM call exception into a generic message safe for HTTP responses.
 * Provider SDKs may include request body / Authorization headers / api keys in
 * error messages — we map known patterns to fixed strings and fall through to
 * a generic upstream-error message. The original error should be `console.error`'d
 * by the caller for ops visibility.
 */
export function sanitizeLlmError(err: unknown): string {
	const raw = err instanceof Error ? err.message : String(err);
	const lower = raw.toLowerCase();
	if (lower.includes("api key") || lower.includes("api_key")) {
		return "API key invalid or missing";
	}
	if (lower.includes("401") || lower.includes("unauthorized")) {
		return "Unauthorized (check API key)";
	}
	if (lower.includes("403") || lower.includes("forbidden")) {
		return "Forbidden (check API key / quotas)";
	}
	if (lower.includes("404") || lower.includes("not found")) {
		return "Model or endpoint not found";
	}
	if (lower.includes("429") || lower.includes("rate")) {
		return "Rate limited";
	}
	if (lower.includes("timeout")) {
		return "Upstream LLM timeout";
	}
	if (lower.includes("fetch failed") || lower.includes("econnrefused")) {
		return "Cannot reach LLM endpoint (check base URL / network)";
	}
	if (
		lower.includes("model") &&
		(lower.includes("not exist") || lower.includes("invalid"))
	) {
		return "Model invalid for selected provider";
	}
	return "Upstream LLM error";
}
