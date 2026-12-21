CREATE TABLE `plan_pictures` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`jpeg` blob NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_pictures_plan_id_unique` ON `plan_pictures` (`plan_id`);--> statement-breakpoint
ALTER TABLE `plans` ADD `preview` text DEFAULT 'sun' NOT NULL;