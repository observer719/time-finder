ALTER TABLE `accounts` ADD `is_admin` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `accounts` ADD `keep_forever` integer DEFAULT false NOT NULL;