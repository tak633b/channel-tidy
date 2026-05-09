// Phase 0: empty schema. Real tables (users, oauth_tokens, subscriptions,
// channels, recent_videos, watch_history, channel_watch_stats, translations,
// suggest_dismissals, quota_log) are added in subsequent phases.

import { sqliteTable, text } from "drizzle-orm/sqlite-core";

// Placeholder so drizzle-kit generate produces a valid (empty) migration.
// Replace with real schema in Phase 1.
export const _phase0Placeholder = sqliteTable("_phase0_placeholder", {
	id: text("id").primaryKey(),
});
