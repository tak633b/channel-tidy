import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client";
import { userLlmSettings } from "../db/schema";
import { encrypt } from "../lib/crypto";
import {
	createModelFromSettings,
	defaultBaseUrl,
	getLLMSettingsForUser,
	isValidProvider,
	type LLMProvider,
	providerNeedsApiKey,
	type ResolvedLLMSettings,
	sanitizeLlmError,
} from "../lib/llm";
import { type AuthedRequest, requireAuth } from "../lib/session";

export const llmSettingsRouter = Router();

const TEST_PROMPT = "Hello, world.";
const TEST_SYSTEM =
	"You are a precise translator. Translate the user's English text to natural Japanese. Output ONLY the translated Japanese text. Do not add greetings, explanations, quotation marks, or markdown.";

// Conservative model id charset: alphanumerics + . _ - : / @
// Rejects newlines and control chars that could collide cache hashes
// or smuggle headers into the model field.
const MODEL_ID_PATTERN = /^[A-Za-z0-9._:\-/@]+$/;

interface PublicLLMSettings {
	provider: LLMProvider;
	model: string;
	baseUrl: string | null;
	hasApiKey: boolean;
	defaultBaseUrl: string | null;
	needsApiKey: boolean;
}

interface NotConfigured {
	configured: false;
}

interface ConfiguredResponse extends PublicLLMSettings {
	configured: true;
}

type LLMSettingsResponse = NotConfigured | ConfiguredResponse;

function toPublic(
	row: typeof userLlmSettings.$inferSelect,
): LLMSettingsResponse {
	if (!isValidProvider(row.provider)) {
		return { configured: false };
	}
	const provider = row.provider;
	return {
		configured: true,
		provider,
		model: row.model,
		baseUrl: row.baseUrl ?? null,
		hasApiKey: row.encryptedApiKey != null,
		defaultBaseUrl: defaultBaseUrl(provider),
		needsApiKey: providerNeedsApiKey(provider),
	};
}

llmSettingsRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	const row = db
		.select()
		.from(userLlmSettings)
		.where(eq(userLlmSettings.userId, userId))
		.get();
	if (!row) {
		const notConfigured: NotConfigured = { configured: false };
		res.json(notConfigured);
		return;
	}
	res.json(toPublic(row));
});

interface PutBody {
	provider?: unknown;
	model?: unknown;
	baseUrl?: unknown;
	apiKey?: unknown;
}

function parsePutBody(body: unknown): {
	provider: LLMProvider;
	model: string;
	baseUrl: string | null;
	apiKey: string | null | undefined;
} | null {
	if (body == null || typeof body !== "object") return null;
	const b = body as PutBody;
	if (typeof b.provider !== "string" || !isValidProvider(b.provider))
		return null;
	if (typeof b.model !== "string") return null;
	const trimmedModel = b.model.trim();
	if (trimmedModel.length === 0) return null;
	if (!MODEL_ID_PATTERN.test(trimmedModel)) return null;
	const baseUrl =
		typeof b.baseUrl === "string" && b.baseUrl.trim().length > 0
			? b.baseUrl.trim()
			: null;
	// apiKey semantics:
	// - undefined / empty string: keep existing (no change)
	// - explicit null: clear stored key
	// - non-empty string: replace
	let apiKey: string | null | undefined;
	if (b.apiKey === undefined) apiKey = undefined;
	else if (b.apiKey === null) apiKey = null;
	else if (typeof b.apiKey === "string") {
		apiKey = b.apiKey.length === 0 ? undefined : b.apiKey;
	} else apiKey = undefined;
	return { provider: b.provider, model: trimmedModel, baseUrl, apiKey };
}

llmSettingsRouter.put("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	const parsed = parsePutBody(req.body);
	if (!parsed) {
		res.status(400).json({ error: "invalid_body" });
		return;
	}
	const { provider, model, baseUrl, apiKey } = parsed;

	const existing = db
		.select()
		.from(userLlmSettings)
		.where(eq(userLlmSettings.userId, userId))
		.get();

	let encryptedApiKey: string | null;
	if (apiKey === undefined) {
		encryptedApiKey = existing?.encryptedApiKey ?? null;
	} else if (apiKey === null) {
		encryptedApiKey = null;
	} else {
		try {
			encryptedApiKey = encrypt(apiKey);
		} catch (err) {
			res.status(500).json({
				error: "encryption_failed",
				detail: err instanceof Error ? err.message : String(err),
			});
			return;
		}
	}

	const now = Date.now();
	if (existing) {
		db.update(userLlmSettings)
			.set({ provider, model, baseUrl, encryptedApiKey, updatedAt: now })
			.where(eq(userLlmSettings.userId, userId))
			.run();
	} else {
		db.insert(userLlmSettings)
			.values({
				userId,
				provider,
				model,
				baseUrl,
				encryptedApiKey,
				updatedAt: now,
			})
			.run();
	}
	const refreshed = db
		.select()
		.from(userLlmSettings)
		.where(eq(userLlmSettings.userId, userId))
		.get();
	if (!refreshed) {
		res.status(500).json({ error: "save_failed" });
		return;
	}
	res.json(toPublic(refreshed));
});

llmSettingsRouter.delete("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	db.delete(userLlmSettings).where(eq(userLlmSettings.userId, userId)).run();
	res.json({ ok: true });
});

llmSettingsRouter.post(
	"/test",
	requireAuth,
	async (req: AuthedRequest, res) => {
		const userId = req.userId;
		if (!userId) {
			res.status(401).json({ error: "unauthorized" });
			return;
		}

		const body = (req.body ?? {}) as PutBody;
		const hasBodyOverride =
			body && typeof body === "object" && Object.keys(body).length > 0;

		let settings: ResolvedLLMSettings;
		if (hasBodyOverride) {
			const parsed = parsePutBody(body);
			if (!parsed) {
				res.status(400).json({ error: "invalid_body" });
				return;
			}
			let apiKey: string | null = null;
			if (parsed.apiKey === undefined || parsed.apiKey === null) {
				const saved = getLLMSettingsForUser(userId);
				// Only reuse saved apiKey if the provider hasn't changed.
				// Cross-provider key reuse would leak a key intended for one
				// vendor to another and is almost certainly a UI bug.
				if (saved && saved.provider === parsed.provider) {
					apiKey = saved.apiKey ?? null;
				}
			} else {
				apiKey = parsed.apiKey;
			}
			if (providerNeedsApiKey(parsed.provider) && !apiKey) {
				res.status(400).json({ error: "api_key_required" });
				return;
			}
			settings = {
				provider: parsed.provider,
				model: parsed.model,
				baseUrl: parsed.baseUrl,
				apiKey,
			};
		} else {
			const saved = getLLMSettingsForUser(userId);
			if (!saved) {
				res.status(400).json({ error: "not_configured" });
				return;
			}
			settings = saved;
		}

		try {
			const model = createModelFromSettings(settings);
			const result = await generateText({
				model,
				system: TEST_SYSTEM,
				prompt: TEST_PROMPT,
				temperature: 0.3,
			});
			const sample = result.text.trim();
			res.json({
				ok: true,
				sample,
				provider: settings.provider,
				model: settings.model,
			});
		} catch (err) {
			process.stderr.write(
				`llm-settings/test failed: ${err instanceof Error ? err.message : String(err)}\n`,
			);
			res.status(500).json({ ok: false, error: sanitizeLlmError(err) });
		}
	},
);
