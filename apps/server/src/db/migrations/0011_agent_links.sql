CREATE TABLE `agent_access` (
	`account_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`can_write` integer DEFAULT false NOT NULL,
	`unlocked_version` integer,
	PRIMARY KEY(`account_id`, `plan_id`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `api_tokens` ADD `account_id` text REFERENCES accounts(id) ON DELETE cascade;