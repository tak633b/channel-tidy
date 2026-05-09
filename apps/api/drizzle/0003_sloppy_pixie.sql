CREATE TABLE `channel_watch_stats` (
	`user_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`last_watched_at` integer,
	`watch_count_total` integer NOT NULL,
	`watch_count_30d` integer NOT NULL,
	`watch_count_90d` integer NOT NULL,
	PRIMARY KEY(`user_id`, `channel_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `watch_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`video_id` text NOT NULL,
	`channel_id` text,
	`watched_at` integer NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_watch_history_user_time` ON `watch_history` (`user_id`,`watched_at`);--> statement-breakpoint
CREATE INDEX `idx_watch_history_user_channel` ON `watch_history` (`user_id`,`channel_id`);