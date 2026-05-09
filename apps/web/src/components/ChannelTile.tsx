import type { ChannelWithVideos } from "../lib/api";
import { formatCount, formatRelative } from "../lib/format";

interface ChannelTileProps {
	channel: ChannelWithVideos;
}

export function ChannelTile({ channel }: ChannelTileProps) {
	const description = channel.descriptionJa ?? channel.description ?? "";
	const channelUrl = `https://www.youtube.com/channel/${channel.channelId}`;
	const videos = channel.recentVideos.slice(0, 4);

	return (
		<article className="bg-zinc-900 rounded-lg p-4 border border-zinc-800 hover:border-zinc-700 transition-colors">
			<header className="flex items-center gap-3 mb-3">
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
				</div>
			</header>

			{description && (
				<p className="text-sm text-zinc-400 line-clamp-2 mb-3 min-h-[2.5em]">
					{description}
				</p>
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
		</article>
	);
}
