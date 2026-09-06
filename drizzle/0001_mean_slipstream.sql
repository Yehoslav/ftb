ALTER TABLE `team` ADD `functii` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `team` DROP COLUMN `rol`;--> statement-breakpoint
ALTER TABLE `team` DROP COLUMN `categorie`;