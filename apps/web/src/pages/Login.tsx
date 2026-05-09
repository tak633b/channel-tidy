export default function Login() {
	return (
		<main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
			<div className="text-center space-y-6 p-8 max-w-md">
				<h1 className="text-3xl font-bold">channel-tidy</h1>
				<p className="text-zinc-400 text-sm">
					YouTube 登録チャンネルを整理するツール。Google
					ログインで登録一覧を取得し、解除候補をサジェストします。
				</p>
				<a
					href="/auth/google"
					className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-md font-medium transition-colors"
				>
					Google でログイン
				</a>
				<p className="text-xs text-zinc-500">
					必要権限: youtube.readonly, youtube.force-ssl, profile, email
				</p>
			</div>
		</main>
	);
}
