import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChannelTile } from "../components/ChannelTile";
import {
	bulkResubscribe,
	bulkUnsubscribe,
	type ChannelWithVideos,
	fetchMe,
	fetchSubscriptions,
	logout,
	type MeResponse,
	refreshChannels,
	refreshRecentVideos,
	syncSubscriptions,
	translateDescriptions,
} from "../lib/api";

type SortBy = "oldest" | "newest" | "title" | "subscribed";
type BusyKey =
	| "sync"
	| "refresh-channels"
	| "refresh-videos"
	| "translate"
	| "unsubscribe"
	| "undo";
const SHOW_ORIGINAL_KEY = "channel-tidy:show-original";
const QUOTA_PER_DELETE = 50;

export default function Channels() {
	const navigate = useNavigate();
	const [me, setMe] = useState<MeResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [subs, setSubs] = useState<ChannelWithVideos[]>([]);
	const [busy, setBusy] = useState<null | BusyKey>(null);
	const [error, setError] = useState<string | null>(null);
	const [info, setInfo] = useState<string | null>(null);
	const [sortBy, setSortBy] = useState<SortBy>("oldest");
	const [search, setSearch] = useState("");
	const [showOriginal, setShowOriginal] = useState<boolean>(() => {
		try {
			return localStorage.getItem(SHOW_ORIGINAL_KEY) === "true";
		} catch {
			return false;
		}
	});
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [confirming, setConfirming] = useState(false);
	const [lastUndone, setLastUndone] = useState<string[]>([]);
	const [translateController, setTranslateController] =
		useState<AbortController | null>(null);

	useEffect(() => {
		try {
			localStorage.setItem(SHOW_ORIGINAL_KEY, showOriginal ? "true" : "false");
		} catch {
			// ignore
		}
	}, [showOriginal]);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const meRes = await fetchMe();
				if (cancelled) return;
				if (!meRes) {
					navigate("/login", { replace: true });
					return;
				}
				setMe(meRes);
				const list = await fetchSubscriptions();
				if (cancelled) return;
				setSubs(list.subscriptions);
			} catch (err) {
				if (!cancelled)
					setError(err instanceof Error ? err.message : String(err));
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [navigate]);

	async function reload(): Promise<void> {
		const list = await fetchSubscriptions();
		setSubs(list.subscriptions);
	}

	async function run<T>(
		key: BusyKey,
		fn: () => Promise<T>,
		describe: (result: T) => string,
	): Promise<void> {
		setBusy(key);
		setError(null);
		setInfo(null);
		try {
			const result = await fn();
			await reload();
			setInfo(describe(result));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	async function onLogout(): Promise<void> {
		await logout();
		navigate("/login", { replace: true });
	}

	function toggleSelect(channelId: string): void {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(channelId)) next.delete(channelId);
			else next.add(channelId);
			return next;
		});
	}

	function clearSelection(): void {
		setSelected(new Set());
	}

	async function confirmUnsubscribe(): Promise<void> {
		const ids = Array.from(selected);
		setConfirming(false);
		setBusy("unsubscribe");
		setError(null);
		setInfo(null);
		try {
			const r = await bulkUnsubscribe(ids);
			await reload();
			clearSelection();
			setLastUndone(r.removed);
			const failedNote = r.failed.length ? `（${r.failed.length} 件失敗）` : "";
			setInfo(`${r.removed.length} 件解除${failedNote}`);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	async function onUndo(): Promise<void> {
		if (lastUndone.length === 0) return;
		setBusy("undo");
		setError(null);
		setInfo(null);
		try {
			const r = await bulkResubscribe(lastUndone);
			await reload();
			setLastUndone([]);
			const failedNote = r.failed.length ? `（${r.failed.length} 件失敗）` : "";
			setInfo(`${r.restored.length} 件復元${failedNote}`);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(null);
		}
	}

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (!q) return subs;
		return subs.filter((s) => s.title.toLowerCase().includes(q));
	}, [subs, search]);

	const sorted = useMemo(() => {
		const copy = [...filtered];
		copy.sort((a, b) => {
			switch (sortBy) {
				case "oldest":
					return (a.lastVideoAt ?? 0) - (b.lastVideoAt ?? 0);
				case "newest":
					return (b.lastVideoAt ?? 0) - (a.lastVideoAt ?? 0);
				case "title":
					return a.title.localeCompare(b.title);
				case "subscribed":
					return (a.subscribedAt ?? 0) - (b.subscribedAt ?? 0);
				default:
					return 0;
			}
		});
		return copy;
	}, [filtered, sortBy]);

	const enUntranslatedCount = useMemo(
		() =>
			subs.filter(
				(s) =>
					s.descriptionLang === "en" &&
					(s.description ?? "").trim().length > 0 &&
					!s.descriptionJa,
			).length,
		[subs],
	);

	const selectedTitles = useMemo(
		() =>
			subs
				.filter((s) => selected.has(s.channelId))
				.map((s) => s.title)
				.slice(0, 20),
		[subs, selected],
	);
	const estimatedQuota = selected.size * QUOTA_PER_DELETE;

	if (loading) {
		return (
			<main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
				<p className="text-zinc-400">読み込み中…</p>
			</main>
		);
	}

	return (
		<main className="min-h-screen bg-zinc-950 text-zinc-100">
			<header className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-zinc-950 z-10">
				<h1 className="text-xl font-bold">channel-tidy</h1>
				<div className="flex items-center gap-3 text-sm">
					{me?.pictureUrl && (
						<img src={me.pictureUrl} alt="" className="w-7 h-7 rounded-full" />
					)}
					<span className="text-zinc-300">{me?.email}</span>
					<button
						type="button"
						onClick={onLogout}
						className="px-3 py-1 text-xs bg-zinc-800 hover:bg-zinc-700 rounded"
					>
						ログアウト
					</button>
				</div>
			</header>

			<section className="px-6 py-4 flex flex-wrap items-center gap-3 border-b border-zinc-800">
				<button
					type="button"
					onClick={() =>
						run("sync", syncSubscriptions, (r) => `登録 ${r.imported} 件取得`)
					}
					disabled={busy != null}
					className="px-3 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 text-white text-sm rounded"
				>
					{busy === "sync" ? "同期中…" : "登録同期"}
				</button>
				<button
					type="button"
					onClick={() =>
						run(
							"refresh-channels",
							() => refreshChannels(false),
							(r) =>
								`チャンネル詳細 ${r.updated} 件更新${r.skipped ? `（${r.skipped} 件はキャッシュ）` : ""}`,
						)
					}
					disabled={busy != null || subs.length === 0}
					className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-sm rounded"
				>
					{busy === "refresh-channels" ? "取得中…" : "チャンネル詳細"}
				</button>
				<button
					type="button"
					onClick={() =>
						run(
							"refresh-videos",
							() => refreshRecentVideos(false),
							(r) =>
								`最新動画 ${r.updated} チャンネル更新${r.skipped ? `（${r.skipped} 件はキャッシュ）` : ""}`,
						)
					}
					disabled={busy != null || subs.length === 0}
					className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-sm rounded"
				>
					{busy === "refresh-videos" ? "取得中…" : "最新動画"}
				</button>
				{busy === "translate" && translateController ? (
					<button
						type="button"
						onClick={() => translateController.abort()}
						className="px-3 py-2 bg-amber-700 hover:bg-amber-600 text-sm rounded text-white"
					>
						翻訳キャンセル
					</button>
				) : (
					<button
						type="button"
						onClick={async () => {
							if (busy != null || enUntranslatedCount === 0) return;
							const ctrl = new AbortController();
							setTranslateController(ctrl);
							setBusy("translate");
							setError(null);
							setInfo(null);
							try {
								const r = await translateDescriptions(false, ctrl.signal);
								await reload();
								if (r.cancelled) {
									setInfo("翻訳をキャンセルしました");
								} else {
									setInfo(
										`翻訳 ${r.translated} 件${r.failed ? `（${r.failed} 件失敗）` : ""}`,
									);
								}
							} catch (err) {
								if (err instanceof Error && err.name === "AbortError") {
									setInfo("翻訳をキャンセルしました");
								} else {
									setError(err instanceof Error ? err.message : String(err));
								}
							} finally {
								setBusy(null);
								setTranslateController(null);
							}
						}}
						disabled={busy != null || enUntranslatedCount === 0}
						title={
							enUntranslatedCount === 0
								? "翻訳対象なし"
								: `${enUntranslatedCount} 件の英語チャンネルを翻訳`
						}
						className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-sm rounded"
					>
						{`概要を翻訳${enUntranslatedCount > 0 ? `（${enUntranslatedCount}）` : ""}`}
					</button>
				)}
				<label className="ml-2 flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
					<input
						type="checkbox"
						checked={showOriginal}
						onChange={(e) => setShowOriginal(e.target.checked)}
						className="accent-blue-500"
					/>
					原文表示
				</label>
				<Link
					to="/suggestions"
					className="px-3 py-2 bg-amber-900/40 hover:bg-amber-900/60 text-sm rounded text-amber-200"
				>
					解除候補
				</Link>
				<Link
					to="/import"
					className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-sm rounded text-zinc-200"
				>
					視聴履歴インポート
				</Link>
				<Link
					to="/settings/llm"
					className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-sm rounded text-zinc-200"
				>
					LLM 設定
				</Link>

				<div className="ml-auto flex items-center gap-2">
					<input
						type="search"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="検索…"
						className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded text-sm placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
					/>
					<select
						value={sortBy}
						onChange={(e) => setSortBy(e.target.value as SortBy)}
						className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded text-sm focus:outline-none focus:border-zinc-600"
					>
						<option value="oldest">最終更新が古い順</option>
						<option value="newest">最終更新が新しい順</option>
						<option value="title">名前順</option>
						<option value="subscribed">登録日順</option>
					</select>
					<span className="text-xs text-zinc-500">
						{sorted.length} / {subs.length}
					</span>
				</div>
			</section>

			{(selected.size > 0 || lastUndone.length > 0) && (
				<section className="px-6 py-3 bg-zinc-900/50 border-b border-zinc-800 flex items-center gap-3 text-sm">
					{selected.size > 0 && (
						<>
							<span className="font-medium">{selected.size} 件選択中</span>
							<span className="text-xs text-zinc-500">
								推定 quota: {estimatedQuota} units
							</span>
							<button
								type="button"
								onClick={clearSelection}
								disabled={busy != null}
								className="px-3 py-1 text-xs bg-zinc-800 hover:bg-zinc-700 rounded"
							>
								選択解除
							</button>
							<button
								type="button"
								onClick={() => setConfirming(true)}
								disabled={busy != null || selected.size > 50}
								className="px-3 py-1 text-xs bg-red-600 hover:bg-red-500 disabled:bg-zinc-700 text-white rounded"
								title={selected.size > 50 ? "1回あたり最大50件まで" : undefined}
							>
								{busy === "unsubscribe" ? "解除中…" : "一括解除"}
							</button>
						</>
					)}
					{lastUndone.length > 0 && (
						<button
							type="button"
							onClick={onUndo}
							disabled={busy != null}
							className="ml-auto px-3 py-1 text-xs bg-emerald-700 hover:bg-emerald-600 disabled:bg-zinc-700 text-white rounded"
						>
							{busy === "undo"
								? "復元中…"
								: `Undo (${lastUndone.length} 件復元)`}
						</button>
					)}
				</section>
			)}

			{(error || info) && (
				<section className="px-6 py-2 text-xs">
					{error && <span className="text-red-400">エラー: {error}</span>}
					{info && !error && <span className="text-zinc-400">{info}</span>}
				</section>
			)}

			<section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 p-6">
				{sorted.length === 0 ? (
					<p className="text-zinc-500 text-sm col-span-full">
						{subs.length === 0
							? "まだ同期していません。「登録同期」を押してください。"
							: "該当するチャンネルがありません"}
					</p>
				) : (
					sorted.map((ch) => (
						<ChannelTile
							key={ch.channelId}
							channel={ch}
							showOriginal={showOriginal}
							selected={selected.has(ch.channelId)}
							onToggleSelect={() => toggleSelect(ch.channelId)}
						/>
					))
				)}
			</section>

			{confirming && (
				<div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-20">
					<div className="bg-zinc-900 border border-zinc-700 rounded-lg max-w-lg w-full p-6 space-y-4">
						<h2 className="text-lg font-bold">
							{selected.size} 件のチャンネルを解除しますか？
						</h2>
						<div className="text-xs text-zinc-400 space-y-1">
							<p>
								YouTube API quota: 約 <strong>{estimatedQuota}</strong> units
								を消費（1日上限 10,000）
							</p>
							<p>解除後、Undo ボタンで復元可能（この画面内のみ）</p>
						</div>
						<ul className="max-h-48 overflow-y-auto text-sm space-y-0.5 text-zinc-300 bg-zinc-950 rounded p-3">
							{selectedTitles.map((title) => (
								<li key={title} className="truncate">
									・{title}
								</li>
							))}
							{selected.size > selectedTitles.length && (
								<li className="text-xs text-zinc-500">
									… 他 {selected.size - selectedTitles.length} 件
								</li>
							)}
						</ul>
						<div className="flex justify-end gap-2">
							<button
								type="button"
								onClick={() => setConfirming(false)}
								className="px-4 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 rounded"
							>
								キャンセル
							</button>
							<button
								type="button"
								onClick={confirmUnsubscribe}
								className="px-4 py-2 text-sm bg-red-600 hover:bg-red-500 text-white rounded"
							>
								解除する
							</button>
						</div>
					</div>
				</div>
			)}
		</main>
	);
}
