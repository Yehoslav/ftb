CREATE TABLE `people` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`nume` text NOT NULL,
	`foto` text,
	`descriere` text,
	`oras` text,
	`email` text,
	`socials` text DEFAULT '[]' NOT NULL,
	`ordine` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `people_slug_unique` ON `people` (`slug`);--> statement-breakpoint
CREATE TABLE `people_roles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_id` integer NOT NULL,
	`functie` text NOT NULL,
	`categorie` text NOT NULL,
	`an_start` integer,
	`an_end` integer,
	`ordine` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `people_roles_person_idx` ON `people_roles` (`person_id`);--> statement-breakpoint
CREATE INDEX `people_roles_categorie_idx` ON `people_roles` (`categorie`);--> statement-breakpoint
ALTER TABLE `posts` ADD `author_person_id` integer REFERENCES people(id);--> statement-breakpoint
ALTER TABLE `users` ADD `person_id` integer REFERENCES people(id);