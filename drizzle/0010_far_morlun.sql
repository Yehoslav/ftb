CREATE TABLE `media_tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`media_id` integer NOT NULL,
	`tag` text NOT NULL,
	`kind` text DEFAULT 'user' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_tags_media_tag_unique` ON `media_tags` (`media_id`,`tag`);--> statement-breakpoint
CREATE INDEX `media_tags_tag_idx` ON `media_tags` (`tag`);--> statement-breakpoint
CREATE INDEX `media_tags_kind_idx` ON `media_tags` (`kind`);--> statement-breakpoint
CREATE TABLE `media_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`media_id` integer NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`field` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_usage_unique` ON `media_usage` (`media_id`,`entity_type`,`entity_id`,`field`);--> statement-breakpoint
CREATE INDEX `media_usage_entity_idx` ON `media_usage` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `media_usage_media_idx` ON `media_usage` (`media_id`);