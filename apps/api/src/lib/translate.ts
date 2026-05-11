import { createHash } from "node:crypto";
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { translations } from "../db/schema";
import { createModelFromSettings, getLLMSettingsForUser } from "./llm";

export type { Lang } from "./lang";
export { detectLanguage, runWithConcurrency } from "./lang";

const TRANSLATE_SYSTEM_PROMPT =
	"You are a precise translator. Translate the user's English text to natural Japanese. Output ONLY the translated Japanese text. Do not add greetings, explanations, quotation marks, or markdown.";

function hashText(
	provider: string,
	model: string,
	sourceLang: string,
	targetLang: string,
	text: string,
): string {
	return createHash("sha256")
		.update(`${provider}\n${model}\n${sourceLang}\n${targetLang}\n${text}`)
		.digest("hex");
}

export interface TranslateOptions {
	sourceLang: "en";
	targetLang: "ja";
}

/**
 * Cached translation. Cache key includes provider+model so changing providers
 * forces a fresh translation (avoids stale cross-provider output).
 *
 * Throws if the user has no LLM settings configured.
 */
export async function translate(
	text: string,
	options: TranslateOptions,
	userId: string,
): Promise<string> {
	const settings = getLLMSettingsForUser(userId);
	if (!settings) {
		throw new Error("LLM not configured. Visit /settings/llm");
	}

	const hash = hashText(
		settings.provider,
		settings.model,
		options.sourceLang,
		options.targetLang,
		text,
	);
	const cached = db
		.select()
		.from(translations)
		.where(eq(translations.textHash, hash))
		.get();
	if (cached) return cached.translatedText;

	const model = createModelFromSettings(settings);
	const result = await generateText({
		model,
		system: TRANSLATE_SYSTEM_PROMPT,
		prompt: text,
		temperature: 0.3,
	});
	const translated = result.text.trim();
	if (!translated) throw new Error("empty translation response");

	db.insert(translations)
		.values({
			textHash: hash,
			sourceLang: options.sourceLang,
			targetLang: options.targetLang,
			sourceText: text,
			translatedText: translated,
			createdAt: Date.now(),
		})
		.onConflictDoNothing()
		.run();
	return translated;
}
