export function formatRelative(timestamp: number | null | undefined): string {
	if (timestamp == null) return "—";
	const diff = Date.now() - timestamp;
	if (diff < 0) return "未来";
	const sec = Math.floor(diff / 1000);
	const min = Math.floor(sec / 60);
	const hr = Math.floor(min / 60);
	const day = Math.floor(hr / 24);
	const month = Math.floor(day / 30);
	const year = Math.floor(day / 365);
	if (year > 0) return `${year}年前`;
	if (month > 0) return `${month}か月前`;
	if (day > 7) return `${Math.floor(day / 7)}週間前`;
	if (day > 0) return `${day}日前`;
	if (hr > 0) return `${hr}時間前`;
	if (min > 0) return `${min}分前`;
	return `${sec}秒前`;
}

export function formatCount(n: number | null | undefined): string {
	if (n == null) return "—";
	if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}億`;
	if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`;
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
	return n.toString();
}
