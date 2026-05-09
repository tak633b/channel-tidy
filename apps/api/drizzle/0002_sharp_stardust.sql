CREATE TABLE `translations` (
	`text_hash` text PRIMARY KEY NOT NULL,
	`source_lang` text NOT NULL,
	`target_lang` text NOT NULL,
	`source_text` text NOT NULL,
	`translated_text` text NOT NULL,
	`created_at` integer NOT NULL
);
