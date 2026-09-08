CREATE TABLE `project_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_slug` text NOT NULL,
	`content_type` text NOT NULL,
	`content_slug` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_links_unique_idx` ON `project_links` (`project_slug`,`content_type`,`content_slug`);--> statement-breakpoint
CREATE INDEX `project_links_content_idx` ON `project_links` (`content_type`,`content_slug`);