// Standalone omlx connectivity check.
// Reads OMLX_BASE_URL / OMLX_API_KEY from env (defaults to local omlx).
// Run: pnpm omlx:check

const baseURL = process.env.OMLX_BASE_URL ?? "http://localhost:11437/v1";
const apiKey = process.env.OMLX_API_KEY ?? "aaaa";

interface OmlxModel {
	id: string;
	object: string;
	owned_by?: string;
}

async function listModels(): Promise<OmlxModel[]> {
	const res = await fetch(`${baseURL}/models`, {
		headers: { Authorization: `Bearer ${apiKey}` },
	});
	if (!res.ok) {
		throw new Error(`omlx /models failed: ${res.status} ${res.statusText}`);
	}
	const json = (await res.json()) as { data: OmlxModel[] };
	return json.data;
}

async function main(): Promise<void> {
	process.stdout.write(`omlx baseURL: ${baseURL}\n`);
	const models = await listModels();
	process.stdout.write(`models (${models.length}):\n`);
	for (const m of models) {
		process.stdout.write(`  - ${m.id}\n`);
	}
	if (models.length === 0) {
		throw new Error("no models returned");
	}
	const first = models[0];
	if (!first) {
		throw new Error("first model unexpectedly undefined");
	}
	process.stdout.write(`\nverifying chat/completions on ${first.id}...\n`);
	const res = await fetch(`${baseURL}/chat/completions`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${apiKey}`,
		},
		body: JSON.stringify({
			model: first.id,
			messages: [{ role: "user", content: "ping" }],
			max_tokens: 8,
			stream: false,
		}),
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(
			`chat/completions failed: ${res.status} ${body.slice(0, 200)}`,
		);
	}
	const json = (await res.json()) as {
		choices?: Array<{ message?: { content?: string } }>;
	};
	const reply = json.choices?.[0]?.message?.content ?? "(empty)";
	process.stdout.write(`reply: ${reply.slice(0, 80)}\n`);
	process.stdout.write("\nomlx check OK\n");
}

main().catch((err: unknown) => {
	process.stderr.write(
		`omlx check FAILED: ${err instanceof Error ? err.message : String(err)}\n`,
	);
	process.exit(1);
});
