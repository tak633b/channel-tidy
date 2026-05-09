CREATE TABLE `recent_videos` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`title` text NOT NULL,
	`thumbnail_url` text,
	`published_at` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_recent_videos_channel` ON `recent_videos` (`channel_id`,`position`);