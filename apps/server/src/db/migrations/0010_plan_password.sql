CREATE TABLE `plan_blocks` (
	`plan_id` text NOT NULL,
	`who` text NOT NULL,
	`person` text NOT NULL,
	PRIMARY KEY(`plan_id`, `who`),
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `plans` ADD `password_hash` text;--> statement-breakpoint
ALTER TABLE `plans` ADD `password_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `plans` ADD `password_for_all` integer DEFAULT false NOT NULL;