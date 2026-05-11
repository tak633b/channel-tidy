// Phase 1: real schema. users / oauth_tokens / sessions / channels /
// subscriptions / quota_log. Phase 2+ will add recent_videos, watch_history,
// channel_watch_stats, translations, suggest_dismissals.

import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
	id: text("id").primaryKey(),
	googleId: text("google_id").notNull().unique(),
	email: text("email").notNull().unique(),
	displayName: text("display_name"),
	pictureUrl: text("picture_url"),
	createdAt: integer("created_at").notNull(),
	lastLoginAt: integer("last_login_at"),
});

export const oauthTokens = sqliteTable("oauth_tokens", {
	userId: text("user_id")
		.primaryKey()
		.references(() => users.id, { onDelete: "cascade" }),
	encryptedAccessToken: text("encrypted_access_token").notNull(),
	encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
	accessTokenExpiresAt: integer("access_token_expires_at").notNull(),
	scope: text("scope").notNull(),
	updatedAt: integer("updated_at").notNull(),
});

export const sessions = sqliteTable(
	"sessions",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		expiresAt: integer("expires_at").notNull(),
		createdAt: integer("created_at").notNull(),
	},
	(t) => [
		index("idx_sessions_user").on(t.userId),
		index("idx_sessions_expires").on(t.expiresAt),
	],
);

export const channels = sqliteTable("channels", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	description: text("description"),
	descriptionLang: text("description_lang"),
	descriptionJa: text("description_ja"),
	thumbnailUrl: text("thumbnail_url"),
	uploadsPlaylistId: text("uploads_playlist_id"),
	lastVideoAt: integer("last_video_at"),
	videoCount: integer("video_count"),
	subscriberCount: integer("subscriber_count"),
	lastSyncedAt: integer("last_synced_at"),
});

export const subscriptions = sqliteTable(
	"subscriptions",
	{
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		channelId: text("channel_id")
			.notNull()
			.references(() => channels.id),
		// YouTube subscription resource id (item.id from subscriptions.list).
		// Required by subscriptions.delete; nullable so the migration is
		// backwards-compatible — populated on next sync.
		subscriptionId: text("subscription_id"),
		subscribedAt: integer("subscribed_at"),
		lastSyncedAt: integer("last_synced_at").notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.channelId] }),
		index("idx_subscriptions_user").on(t.userId),
	],
);

export const recentVideos = sqliteTable(
	"recent_videos",
	{
		id: text("id").primaryKey(),
		channelId: text("channel_id")
			.notNull()
			.references(() => channels.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		thumbnailUrl: text("thumbnail_url"),
		publishedAt: integer("published_at"),
		position: integer("position").notNull(),
	},
	(t) => [index("idx_recent_videos_channel").on(t.channelId, t.position)],
);

export const watchHistory = sqliteTable(
	"watch_history",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		videoId: text("video_id").notNull(),
		channelId: text("channel_id"),
		watchedAt: integer("watched_at").notNull(),
		source: text("source").notNull(),
	},
	(t) => [
		index("idx_watch_history_user_time").on(t.userId, t.watchedAt),
		index("idx_watch_history_user_channel").on(t.userId, t.channelId),
	],
);

export const channelWatchStats = sqliteTable(
	"channel_watch_stats",
	{
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		channelId: text("channel_id").notNull(),
		lastWatchedAt: integer("last_watched_at"),
		watchCountTotal: integer("watch_count_total").notNull(),
		watchCount30d: integer("watch_count_30d").notNull(),
		watchCount90d: integer("watch_count_90d").notNull(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.channelId] })],
);

export const suggestDismissals = sqliteTable(
	"suggest_dismissals",
	{
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		channelId: text("channel_id").notNull(),
		dismissedAt: integer("dismissed_at").notNull(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.channelId] })],
);

export const userLlmSettings = sqliteTable("user_llm_settings", {
	userId: text("user_id")
		.primaryKey()
		.references(() => users.id, { onDelete: "cascade" }),
	provider: text("provider").notNull(),
	model: text("model").notNull(),
	baseUrl: text("base_url"),
	encryptedApiKey: text("encrypted_api_key"),
	updatedAt: integer("updated_at").notNull(),
});

export const translations = sqliteTable("translations", {
	textHash: text("text_hash").primaryKey(),
	sourceLang: text("source_lang").notNull(),
	targetLang: text("target_lang").notNull(),
	sourceText: text("source_text").notNull(),
	translatedText: text("translated_text").notNull(),
	createdAt: integer("created_at").notNull(),
});

export const quotaLog = sqliteTable(
	"quota_log",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
		endpoint: text("endpoint").notNull(),
		units: integer("units").notNull(),
		occurredAt: integer("occurred_at").notNull(),
	},
	(t) => [index("idx_quota_user_time").on(t.userId, t.occurredAt)],
);

// Re-exported for convenience in code that needs the entire schema map.
export const schema = {
	users,
	oauthTokens,
	sessions,
	channels,
	subscriptions,
	recentVideos,
	watchHistory,
	channelWatchStats,
	suggestDismissals,
	translations,
	quotaLog,
	userLlmSettings,
} as const;

// Silence "unused" warning for sql import (kept for future raw-SQL needs).
void sql;
