ALTER TABLE `media` ADD `atlas_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `media_atlas_id_unique` ON `media` (`atlas_id`);