import type { ChannelWithVideos } from "../lib/api";
import { formatCount, formatRelative } from "../lib/format";

interface ChannelTileProps {
	channel: ChannelWithVideos;
	showOriginal: boolean;
	score?: number;
	reasons?: string[];
	onDismiss?: () => void;
	dismissLabel?: string;
	selected?: boolean;
	onToggleSelect?: () => void;
}

export function ChannelTile({
	channel,
	showOriginal,
	score,
	reasons,
	onDismiss,
	dismissLabel,
	selected,
	onToggleSelect,
}: ChannelTileProps) {
	const useTranslation =
		!showOriginal &&
		channel.descriptionLang === "en" &&
		typeof channel.descriptionJa === "string" &&
		channel.descriptionJa.length > 0;
	const description = useTranslation
		? channel.descriptionJa
		: (channel.description ?? "");
	const channelUrl = `https://www.youtube.com/channel/${channel.channelId}`;
	const videos = channel.recentVideos.slice(0, 4);
	const langBadge =
		channel.descriptionLang === "en"
			? channel.descriptionJa
				? useTranslation
					? "訳"
					: "EN"
				: "EN(未訳)"
			: null;

	const watchInfo =
		channel.watchCountTotal != null && channel.watchCountTotal > 0
			? `${channel.watchCountTotal}回視聴・最終 ${formatRelative(channel.lastWatchedAt)}`
			: null;

	const selectable = typeof onToggleSelect === "function";

	return (
		<article
			className={`bg-zinc-900 rounded-lg p-4 border transition-colors ${
				selected
					? "border-blue-500 ring-1 ring-blue-500/40"
					: "border-zinc-800 hover:border-zinc-700"
			}`}
		>
			<header className="flex items-center gap-3 mb-3">
				{selectable && (
					<input
						type="checkbox"
						checked={!!selected}
						onChange={onToggleSelect}
						aria-label={`${channel.title} を選択`}
						className="w-4 h-4 accent-blue-500 cursor-pointer"
					/>
				)}
				{channel.thumbnailUrl ? (
					<img
						src={channel.thumbnailUrl}
						alt=""
						className="w-12 h-12 rounded-full bg-zinc-800"
					/>
				) : (
					<div className="w-12 h-12 rounded-full bg-zinc-800" />
				)}
				<div className="flex-1 min-w-0">
					<h3 className="font-medium truncate">
						<a
							href={channelUrl}
							target="_blank"
							rel="noopener noreferrer"
							className="hover:underline"
						>
							{channel.title}
						</a>
					</h3>
					<p className="text-xs text-zinc-500">
						{formatCount(channel.subscriberCount)} subs ・ 最終更新{" "}
						{formatRelative(channel.lastVideoAt)}
					</p>
					{watchInfo && (
						<p className="text-xs text-emerald-500/80">{watchInfo}</p>
					)}
				</div>
				{typeof score === "number" && (
					<span
						className="text-[10px] px-2 py-1 rounded bg-amber-900/40 text-amber-300"
						title="score: 1.0 = 解除推奨度最大"
					>
						{score.toFixed(2)}
					</span>
				)}
			</header>

			{description && (
				<div className="mb-3 min-h-[2.5em]">
					<p className="text-sm text-zinc-400 line-clamp-2">{description}</p>
					{langBadge && (
						<span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-500">
							{langBadge}
						</span>
					)}
				</div>
			)}

			{videos.length > 0 && (
				<div className="grid grid-cols-4 gap-1">
					{videos.map((v) => (
						<a
							key={v.id}
							href={`https://www.youtube.com/watch?v=${v.id}`}
							target="_blank"
							rel="noopener noreferrer"
							title={v.title}
							className="block aspect-video bg-zinc-800 rounded overflow-hidden hover:opacity-80 transition-opacity"
						>
							{v.thumbnailUrl && (
								<img
									src={v.thumbnailUrl}
									alt=""
									className="w-full h-full object-cover"
								/>
							)}
						</a>
					))}
					{["a", "b", "c", "d"].slice(0, 4 - videos.length).map((slot) => (
						<div
							key={`${channel.channelId}-empty-${slot}`}
							className="aspect-video bg-zinc-800/40 rounded"
						/>
					))}
				</div>
			)}

			{(reasons?.length || onDismiss) && (
				<footer className="mt-3 pt-3 border-t border-zinc-800 flex items-center justify-between gap-2">
					<div className="flex flex-wrap gap-1">
						{reasons?.map((r) => (
							<span
								key={r}
								className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300"
							>
								{r}
							</span>
						))}
					</div>
					{onDismiss && (
						<button
							type="button"
							onClick={onDismiss}
							className="px-2 py-1 text-xs bg-zinc-800 hover:bg-zinc-700 rounded text-zinc-300"
						>
							{dismissLabel ?? "残す"}
						</button>
					)}
				</footer>
			)}
		</article>
	);
}
