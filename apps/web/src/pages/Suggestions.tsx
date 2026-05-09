import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChannelTile } from "../components/ChannelTile";
import {
	dismissSuggestion,
	fetchMe,
	fetchSuggestions,
	type SuggestionsResponse,
} from "../lib/api";

const SHOW_ORIGINAL_KEY = "channel-tidy:show-original";

export default function Suggestions() {
	const navigate = useNavigate();
	const [data, setData] = useState<SuggestionsResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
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
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	if (loading) {
		return (
			<main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
				<p className="text-zinc-400">読み込み中…</p>
			</main>
		);
	}

	const suggestions = data?.suggestions ?? [];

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

			{error && (
				<div className="px-6 py-2 text-xs text-red-400">エラー: {error}</div>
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
						/>
					))
				)}
			</section>
		</main>
	);
}
