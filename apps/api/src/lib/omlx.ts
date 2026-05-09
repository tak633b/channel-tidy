import { env } from "./env";

export interface OmlxModel {
	id: string;
	object: string;
	owned_by?: string;
}

export const omlxConfig = {
	baseURL: env.OMLX_BASE_URL,
	apiKey: env.OMLX_API_KEY,
	translateModel: env.OMLX_TRANSLATE_MODEL,
} as const;

export async function listModels(): Promise<OmlxModel[]> {
	const res = await fetch(`${omlxConfig.baseURL}/models`, {
		headers: { Authorization: `Bearer ${omlxConfig.apiKey}` },
	});
	if (!res.ok) {
		throw new Error(`omlx /models failed: ${res.status} ${res.statusText}`);
	}
	const json = (await res.json()) as { data: OmlxModel[] };
	return json.data;
}
