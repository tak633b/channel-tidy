import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChannelTile } from "../components/ChannelTile";
import {
	bulkResubscribe,
	bulkUnsubscribe,
	dismissSuggestion,
	fetchMe,
	fetchSuggestions,
	type SuggestionsResponse,
} from "../lib/api";

const SHOW_ORIGINAL_KEY = "channel-tidy:show-original";
const QUOTA_PER_DELETE = 50;

export default function Suggestions() {
	const navigate = useNavigate();
	const [data, setData] = useState<SuggestionsResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [info, setInfo] = useState<string | null>(null);
	const [busy, setBusy] = useState<null | "unsubscribe" | "undo">(null);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [confirming, setConfirming] = useState(false);
	const [lastUndone, setLastUndone] = useState<string[]>([]);
	const [showOriginal] = useState<boolean>(() => {
		try {
			return localStorage.getItem(SHOW_ORIGINAL_KEY) === "true";
		} catch {
			return false;
		}
	});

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
				const r = await fetchSuggestions();
				if (cancelled) return;
				setData(r);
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
		const r = await fetchSuggestions();
		setData(r);
	}

	async function onDismiss(channelId: string): Promise<void> {
		try {
			await dismissSuggestion(channelId);
			setData((prev) =>
				prev
					? {
							...prev,
							suggestions: prev.suggestions.filter(
								(s) => s.channel.channelId !== channelId,
							),
							dismissedCount: prev.dismissedCount + 1,
						}
					: prev,
			);
			setSelected((prev) => {
				if (!prev.has(channelId)) return prev;
				const next = new Set(prev);
				next.delete(channelId);
				return next;
			});
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	function toggleSelect(channelId: string): void {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(channelId)) next.delete(channelId);
			else next.add(channelId);
			return next;
		});
	}

	function selectTopN(n: number): void {
		const ids = (data?.suggestions ?? [])
			.slice(0, n)
			.map((s) => s.channel.channelId);
		setSelected(new Set(ids));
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
		// Clear stale Undo from previous bulk op so a mid-flight Undo press cannot
		// resubscribe an unrelated batch.
		setLastUndone([]);
		try {
			const r = await bulkUnsubscribe(ids);
			await reload();
			clearSelection();
			setLastUndone(r.removed);
			let msg = `${r.removed.length} 件解除`;
			if (r.failed.length > 0) {
				const detail = r.failed
					.slice(0, 3)
					.map((f) => f.channelId)
					.join(", ");
				const more = r.failed.length > 3 ? ` 他 ${r.failed.length - 3} 件` : "";
				msg += `（${r.failed.length} 件失敗: ${detail}${more}）`;
			}
			setInfo(msg);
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

	const suggestions = data?.suggestions ?? [];
	const selectedTitles = useMemo(
		() =>
			suggestions
				.filter((s) => selected.has(s.channel.channelId))
				.map((s) => s.channel.title)
				.slice(0, 20),
		[suggestions, selected],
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
			<header className="border-b border-zinc-800 px-6 py-4 flex items-center gap-4 sticky top-0 bg-zinc-950 z-10">
				<Link
					to="/channels"
					className="text-sm text-zinc-400 hover:text-zinc-200"
				>
					← チャンネル一覧
				</Link>
				<h1 className="text-xl font-bold">解除候補</h1>
				<div className="ml-auto flex items-center gap-3 text-xs text-zinc-500">
					<span>
						候補 {suggestions.length} 件 / 全 {data?.totalSubscribed ?? 0} 件
					</span>
					{data?.dismissedCount ? (
						<span>残し済 {data.dismissedCount} 件</span>
					) : null}
				</div>
			</header>

			{!data?.hasWatchData && (
				<div className="px-6 py-3 bg-amber-950/30 border-b border-amber-900 text-xs text-amber-200">
					視聴履歴未インポート — 「最終更新が古い」基準のみで判定中。{" "}
					<Link to="/import" className="underline hover:text-amber-100">
						Takeout インポート
					</Link>{" "}
					すると精度が上がります。
				</div>
			)}

			{(selected.size > 0 ||
				lastUndone.length > 0 ||
				suggestions.length > 0) && (
				<section className="px-6 py-3 bg-zinc-900/50 border-b border-zinc-800 flex items-center gap-2 flex-wrap text-sm">
					{suggestions.length > 0 && selected.size === 0 && (
						<>
							<span className="text-xs text-zinc-500">クイック選択:</span>
							{[10, 25, 50].map((n) => (
								<button
									key={n}
									type="button"
									onClick={() => selectTopN(n)}
									disabled={busy != null}
									className="px-2 py-1 text-xs bg-zinc-800 hover:bg-zinc-700 rounded"
								>
									上位{Math.min(n, suggestions.length)}件
								</button>
							))}
						</>
					)}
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
				{suggestions.length === 0 ? (
					<p className="text-zinc-500 text-sm col-span-full">
						解除候補はありません（基準: 最終更新180日超 OR
						視聴履歴ゼロ＆登録30日超）。
					</p>
				) : (
					suggestions.map((item) => (
						<ChannelTile
							key={item.channel.channelId}
							channel={item.channel}
							showOriginal={showOriginal}
							score={item.score}
							reasons={item.reasons}
							onDismiss={() => onDismiss(item.channel.channelId)}
							dismissLabel="残す"
							selected={selected.has(item.channel.channelId)}
							onToggleSelect={() => toggleSelect(item.channel.channelId)}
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
