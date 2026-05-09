import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { translations } from "../db/schema";
import { env } from "./env";

export type { Lang } from "./lang";
export { detectLanguage, runWithConcurrency } from "./lang";

function hashText(
	sourceLang: string,
	targetLang: string,
	text: string,
): string {
	return createHash("sha256")
		.update(`${sourceLang}\n${targetLang}\n${text}`)
		.digest("hex");
}

/**
 * Translate via omlx chat/completions (OpenAI-compatible).
 * Throws on transport / non-2xx / empty response.
 */
async function callOmlxTranslate(text: string): Promise<string> {
	const res = await fetch(`${env.OMLX_BASE_URL}/chat/completions`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${env.OMLX_API_KEY}`,
		},
		body: JSON.stringify({
			model: env.OMLX_TRANSLATE_MODEL,
			messages: [
				{
					role: "system",
					content:
						"You are a precise translator. Translate the user's English text to natural Japanese. Output ONLY the translated Japanese text. Do not add greetings, explanations, quotation marks, or markdown.",
				},
				{ role: "user", content: text },
			],
			temperature: 0.3,
			max_tokens: 800,
			stream: false,
		}),
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(
			`omlx translate failed: ${res.status} ${body.slice(0, 200)}`,
		);
	}
	const json = (await res.json()) as {
		choices?: Array<{ message?: { content?: string } }>;
	};
	const content = json.choices?.[0]?.message?.content?.trim();
	if (!content) throw new Error("empty translation response");
	return content;
}

export interface TranslateOptions {
	sourceLang: "en";
	targetLang: "ja";
}

/** Cached translation. Hits omlx only on first call per (lang-pair, text). */
export async function translate(
	text: string,
	options: TranslateOptions,
): Promise<string> {
	const hash = hashText(options.sourceLang, options.targetLang, text);
	const cached = db
		.select()
		.from(translations)
		.where(eq(translations.textHash, hash))
		.get();
	if (cached) return cached.translatedText;

	const translated = await callOmlxTranslate(text);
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
