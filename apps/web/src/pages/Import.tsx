import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { importTakeout, type TakeoutImportResponse } from "../lib/api";

export default function Import() {
	const navigate = useNavigate();
	const inputRef = useRef<HTMLInputElement>(null);
	const [uploading, setUploading] = useState(false);
	const [result, setResult] = useState<TakeoutImportResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [dragOver, setDragOver] = useState(false);

	async function handleFile(file: File): Promise<void> {
		if (!file.name.endsWith(".json")) {
			setError(
				"JSON ファイルを選んでください（Takeout 取得時に JSON 形式を選択。HTML 形式は未対応）",
			);
			return;
		}
		setUploading(true);
		setError(null);
		setResult(null);
		try {
			const r = await importTakeout(file);
			setResult(r);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setUploading(false);
		}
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
				<h1 className="text-xl font-bold">Takeout インポート</h1>
			</header>

			<section className="max-w-2xl mx-auto px-6 py-8 space-y-6">
				<div className="text-sm text-zinc-400 space-y-2">
					<p>
						Google Takeout から YouTube 視聴履歴を取り込みます。
						<a
							href="https://takeout.google.com/"
							target="_blank"
							rel="noopener noreferrer"
							className="text-blue-400 hover:underline"
						>
							takeout.google.com
						</a>{" "}
						で「YouTube and YouTube Music」→「複数の形式」→ 履歴 (JSON)
						でエクスポート。
					</p>
					<p className="text-xs text-zinc-500">
						アップロードする：
						<code className="text-zinc-300">watch-history.json</code>{" "}
						(YouTube/履歴/ 配下)。HTML 形式は未対応です（Takeout で JSON
						再選択してください）。
					</p>
				</div>

				<button
					type="button"
					onClick={() => inputRef.current?.click()}
					onDragOver={(e) => {
						e.preventDefault();
						setDragOver(true);
					}}
					onDragLeave={() => setDragOver(false)}
					onDrop={(e) => {
						e.preventDefault();
						setDragOver(false);
						const file = e.dataTransfer.files?.[0];
						if (file) void handleFile(file);
					}}
					disabled={uploading}
					className={`w-full border-2 border-dashed rounded-lg px-6 py-12 text-center transition-colors cursor-pointer ${
						dragOver
							? "border-blue-500 bg-blue-500/10"
							: "border-zinc-700 hover:border-zinc-600"
					} ${uploading ? "opacity-50 cursor-not-allowed" : ""}`}
				>
					<p className="text-sm">
						{uploading
							? "インポート中…（数秒〜30秒）"
							: "ここに watch-history.json をドラッグ、またはクリックして選択"}
					</p>
				</button>
				<input
					ref={inputRef}
					type="file"
					accept=".json,application/json"
					hidden
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) void handleFile(file);
					}}
				/>

				{error && (
					<div className="text-sm text-red-400 bg-red-950/30 border border-red-900 rounded p-3">
						{error}
					</div>
				)}

				{result && (
					<div className="bg-zinc-900 border border-zinc-800 rounded p-4 text-sm space-y-1">
						<div className="text-emerald-400 font-medium">インポート完了</div>
						<div className="text-zinc-300">
							・取込: <strong>{result.imported}</strong> / {result.totalRows}{" "}
							件（YouTube 以外と videoId 欠損 {result.skipped} 件はスキップ）
						</div>
						<div className="text-zinc-400 text-xs">
							・チャンネル ID 解決: 直接{" "}
							{result.imported - result.unresolved - result.resolved} 件 /
							videos.list 経由 {result.resolved} 件 / 未解決 {result.unresolved}{" "}
							件
						</div>
						{typeof result.channelsWithStats === "number" && (
							<div className="text-zinc-400 text-xs">
								・視聴統計が {result.channelsWithStats} チャンネルで利用可能
							</div>
						)}
						<button
							type="button"
							onClick={() => navigate("/channels")}
							className="mt-3 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded"
						>
							タイル一覧に戻る
						</button>
					</div>
				)}
			</section>
		</main>
	);
}
