import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
	fetchMe,
	fetchSubscriptions,
	logout,
	type MeResponse,
	type SubscriptionRow,
	syncSubscriptions,
} from "../lib/api";

export default function Channels() {
	const navigate = useNavigate();
	const [me, setMe] = useState<MeResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [subs, setSubs] = useState<SubscriptionRow[]>([]);
	const [syncing, setSyncing] = useState(false);
	const [error, setError] = useState<string | null>(null);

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

	async function onSync(): Promise<void> {
		setSyncing(true);
		setError(null);
		try {
			const result = await syncSubscriptions();
			const list = await fetchSubscriptions();
			setSubs(list.subscriptions);
			void result;
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setSyncing(false);
		}
	}

	async function onLogout(): Promise<void> {
		await logout();
		navigate("/login", { replace: true });
	}

	if (loading) {
		return (
			<main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
				<p className="text-zinc-400">読み込み中…</p>
			</main>
		);
	}

	return (
		<main className="min-h-screen bg-zinc-950 text-zinc-100">
			<header className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between">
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

			<section className="px-6 py-4 flex items-center gap-4 border-b border-zinc-800">
				<button
					type="button"
					onClick={onSync}
					disabled={syncing}
					className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 text-white text-sm rounded"
				>
					{syncing ? "同期中…" : "登録チャンネルを同期"}
				</button>
				<span className="text-xs text-zinc-500">{subs.length} 件</span>
				{error && <span className="text-xs text-red-400">エラー: {error}</span>}
			</section>

			<ul className="px-6 py-4 space-y-2">
				{subs.length === 0 ? (
					<li className="text-zinc-500 text-sm">
						まだ同期していません。「登録チャンネルを同期」を押してください。
					</li>
				) : (
					subs.map((sub) => (
						<li
							key={sub.channelId}
							className="flex items-center gap-3 py-2 border-b border-zinc-900"
						>
							{sub.thumbnailUrl && (
								<img
									src={sub.thumbnailUrl}
									alt=""
									className="w-10 h-10 rounded-full"
								/>
							)}
							<span className="text-sm">{sub.title}</span>
							<code className="ml-auto text-[10px] text-zinc-600">
								{sub.channelId}
							</code>
						</li>
					))
				)}
			</ul>
		</main>
	);
}
