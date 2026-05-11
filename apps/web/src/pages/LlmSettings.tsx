import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
	deleteLlmSettings,
	fetchLlmSettings,
	fetchMe,
	LLM_PROVIDERS,
	type LLMProvider,
	type LLMSettingsResponse,
	saveLlmSettings,
	testLlmSettings,
} from "../lib/api";

interface ProviderInfo {
	label: string;
	defaultBaseUrl: string | null;
	needsApiKey: boolean;
	modelHint: string;
	apiKeyHint?: string;
}

const PROVIDER_INFO: Record<LLMProvider, ProviderInfo> = {
	omlx: {
		label: "omlx (ローカル)",
		defaultBaseUrl: "http://localhost:11437/v1",
		needsApiKey: false,
		modelHint: "例: Qwen3.6-35B-A3B-UD-Q8_K_XL-mlx",
	},
	ollama: {
		label: "Ollama (ローカル)",
		defaultBaseUrl: "http://localhost:11434/v1",
		needsApiKey: false,
		modelHint: "例: qwen3:14b, llama3.3:70b",
	},
	lmstudio: {
		label: "LM Studio (ローカル)",
		defaultBaseUrl: "http://localhost:1234/v1",
		needsApiKey: false,
		modelHint: "LM Studio UI に表示されるモデル名",
	},
	openai: {
		label: "OpenAI",
		defaultBaseUrl: null,
		needsApiKey: true,
		modelHint: "例: gpt-4o-mini, gpt-4o",
		apiKeyHint: "https://platform.openai.com/api-keys",
	},
	anthropic: {
		label: "Anthropic (Claude)",
		defaultBaseUrl: null,
		needsApiKey: true,
		modelHint: "例: claude-haiku-4-5, claude-sonnet-4-6",
		apiKeyHint: "https://console.anthropic.com/settings/keys",
	},
	google: {
		label: "Google (Gemini)",
		defaultBaseUrl: null,
		needsApiKey: true,
		modelHint: "例: gemini-2.5-flash, gemini-2.5-pro",
		apiKeyHint: "https://aistudio.google.com/apikey",
	},
	openrouter: {
		label: "OpenRouter",
		defaultBaseUrl: "https://openrouter.ai/api/v1",
		needsApiKey: true,
		modelHint: "例: anthropic/claude-sonnet-4-6, google/gemini-2.5-flash",
		apiKeyHint: "https://openrouter.ai/keys",
	},
};

type Busy = "loading" | "saving" | "testing" | "deleting";

export default function LlmSettings() {
	const navigate = useNavigate();
	const [settings, setSettings] = useState<LLMSettingsResponse | null>(null);
	const [busy, setBusy] = useState<Busy | null>("loading");
	const [error, setError] = useState<string | null>(null);
	const [info, setInfo] = useState<string | null>(null);
	const [testSample, setTestSample] = useState<string | null>(null);

	const [provider, setProvider] = useState<LLMProvider>("omlx");
	const [model, setModel] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [apiKey, setApiKey] = useState("");

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const me = await fetchMe();
				if (cancelled) return;
				if (!me) {
					navigate("/login", { replace: true });
					return;
				}
				const s = await fetchLlmSettings();
				if (cancelled) return;
				setSettings(s);
				if (s.configured) {
					setProvider(s.provider);
					setModel(s.model);
					setBaseUrl(s.baseUrl ?? "");
				}
			} catch (err) {
				if (!cancelled)
					setError(err instanceof Error ? err.message : String(err));
			} finally {
				if (!cancelled) setBusy(null);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [navigate]);

	const info_ = PROVIDER_INFO[provider];
	const hasApiKey = settings?.configured && settings.hasApiKey;

	function changeProvider(p: LLMProvider): void {
		setProvider(p);
		if (settings?.configured && settings.provider === p) {
			setModel(settings.model);
			setBaseUrl(settings.baseUrl ?? "");
		} else {
			setModel("");
			setBaseUrl("");
		}
		setApiKey("");
		setTestSample(null);
		setError(null);
		setInfo(null);
	}

	function buildPutBody(): {
		provider: LLMProvider;
		model: string;
		baseUrl?: string | null;
		apiKey?: string | null;
	} | null {
		const trimmedModel = model.trim();
		if (trimmedModel.length === 0) {
			setError("モデル名を入力してください");
			return null;
		}
		const trimmedBase = baseUrl.trim();
		const trimmedKey = apiKey.trim();
		const ak = trimmedKey.length > 0 ? trimmedKey : undefined;
		return {
			provider,
			model: trimmedModel,
			baseUrl: trimmedBase.length > 0 ? trimmedBase : null,
			apiKey: ak,
		};
	}

	async function onTest(): Promise<void> {
		const body = buildPutBody();
		if (!body) return;
		setBusy("testing");
		setError(null);
		setInfo(null);
		setTestSample(null);
		try {
			const r = await testLlmSettings(body);
			setTestSample(r.sample);
			setInfo(`接続 OK (${r.provider} / ${r.model})`);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	async function onSave(): Promise<void> {
		const body = buildPutBody();
		if (!body) return;
		setBusy("saving");
		setError(null);
		setInfo(null);
		try {
			const s = await saveLlmSettings(body);
			setSettings(s);
			setApiKey("");
			setInfo("保存しました");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	async function onDelete(): Promise<void> {
		if (!confirm("LLM 設定を削除しますか？")) return;
		setBusy("deleting");
		setError(null);
		setInfo(null);
		try {
			await deleteLlmSettings();
			setSettings({ configured: false });
			setModel("");
			setBaseUrl("");
			setApiKey("");
			setTestSample(null);
			setInfo("削除しました");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	const baseUrlPlaceholder = useMemo(
		() => info_.defaultBaseUrl ?? "(SDK デフォルト)",
		[info_],
	);
	const apiKeyPlaceholder = useMemo(() => {
		if (!info_.needsApiKey) return "(不要)";
		if (hasApiKey && settings?.configured && settings.provider === provider) {
			return "（設定済み — 変更時のみ入力）";
		}
		return "API キー";
	}, [info_, hasApiKey, settings, provider]);

	if (busy === "loading") {
		return (
			<main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
				<p className="text-zinc-400">読み込み中…</p>
			</main>
		);
	}

	return (
		<main className="min-h-screen bg-zinc-950 text-zinc-100">
			<header className="border-b border-zinc-800 px-6 py-4 flex items-center gap-4">
				<Link
					to="/channels"
					className="text-sm text-zinc-400 hover:text-zinc-200"
				>
					← チャンネル一覧
				</Link>
				<h1 className="text-xl font-bold">LLM 設定</h1>
			</header>

			<section className="max-w-2xl mx-auto px-6 py-8 space-y-6">
				<div className="text-sm text-zinc-400 space-y-2">
					<p>
						チャンネル概要の英語→日本語翻訳に使う LLM プロバイダを設定します。
						ローカル (omlx/ollama/LM&nbsp;Studio) は API キー不要、
						クラウド系は各プロバイダで API キーを発行してください。
					</p>
					{settings?.configured && (
						<p className="text-zinc-500 text-xs">
							現在: {settings.provider} / {settings.model}
							{settings.hasApiKey ? " (API キー設定済み)" : ""}
						</p>
					)}
				</div>

				<div className="space-y-4 bg-zinc-900 border border-zinc-800 rounded-lg p-4">
					<label className="block">
						<span className="block text-sm text-zinc-300 mb-1">プロバイダ</span>
						<select
							value={provider}
							onChange={(e) => changeProvider(e.target.value as LLMProvider)}
							disabled={busy != null}
							className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded text-sm focus:outline-none focus:border-zinc-600"
						>
							{LLM_PROVIDERS.map((p) => (
								<option key={p} value={p}>
									{PROVIDER_INFO[p].label}
								</option>
							))}
						</select>
					</label>

					<label className="block">
						<span className="block text-sm text-zinc-300 mb-1">モデル</span>
						<input
							type="text"
							value={model}
							onChange={(e) => setModel(e.target.value)}
							placeholder={info_.modelHint}
							disabled={busy != null}
							className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded text-sm font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
						/>
						<span className="block text-[10px] text-zinc-500 mt-1">
							{info_.modelHint}
						</span>
					</label>

					{(info_.defaultBaseUrl !== null || !info_.needsApiKey) && (
						<label className="block">
							<span className="block text-sm text-zinc-300 mb-1">
								Base URL <span className="text-xs text-zinc-500">(任意)</span>
							</span>
							<input
								type="text"
								value={baseUrl}
								onChange={(e) => setBaseUrl(e.target.value)}
								placeholder={baseUrlPlaceholder}
								disabled={busy != null}
								className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded text-sm font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
							/>
						</label>
					)}

					{info_.needsApiKey && (
						<label className="block">
							<span className="block text-sm text-zinc-300 mb-1">API キー</span>
							<input
								type="password"
								value={apiKey}
								onChange={(e) => setApiKey(e.target.value)}
								placeholder={apiKeyPlaceholder}
								autoComplete="off"
								disabled={busy != null}
								className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded text-sm font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
							/>
							{info_.apiKeyHint && (
								<span className="block text-[10px] text-zinc-500 mt-1">
									API キー取得:{" "}
									<a
										href={info_.apiKeyHint}
										target="_blank"
										rel="noopener noreferrer"
										className="text-blue-400 hover:underline"
									>
										{info_.apiKeyHint}
									</a>
								</span>
							)}
						</label>
					)}

					<div className="flex items-center gap-2 pt-2">
						<button
							type="button"
							onClick={onTest}
							disabled={busy != null}
							className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-sm rounded"
						>
							{busy === "testing" ? "テスト中…" : "接続テスト"}
						</button>
						<button
							type="button"
							onClick={onSave}
							disabled={busy != null}
							className="px-3 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 text-white text-sm rounded"
						>
							{busy === "saving" ? "保存中…" : "保存"}
						</button>
						{settings?.configured && (
							<button
								type="button"
								onClick={onDelete}
								disabled={busy != null}
								className="ml-auto px-3 py-2 bg-red-900/50 hover:bg-red-800/60 disabled:opacity-50 text-sm rounded text-red-200"
							>
								{busy === "deleting" ? "削除中…" : "削除"}
							</button>
						)}
					</div>
				</div>

				{error && (
					<div className="text-sm text-red-400 bg-red-950/30 border border-red-900 rounded p-3">
						エラー: {error}
					</div>
				)}
				{info && !error && (
					<div className="text-sm text-emerald-400 bg-emerald-950/30 border border-emerald-900 rounded p-3">
						{info}
					</div>
				)}
				{testSample && (
					<div className="text-sm bg-zinc-900 border border-zinc-800 rounded p-3 space-y-1">
						<div className="text-xs text-zinc-500">
							テスト翻訳 (Hello, world.):
						</div>
						<div className="text-zinc-200">{testSample}</div>
					</div>
				)}
			</section>
		</main>
	);
}
