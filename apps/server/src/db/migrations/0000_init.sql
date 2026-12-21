CREATE TABLE `api_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`prefix` text NOT NULL,
	`label` text NOT NULL,
	`scopes` text NOT NULL,
	`plan_id` text,
	`last_used_at` text,
	`expires_at` text,
	`revoked_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_tokens_token_hash_unique` ON `api_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` text,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_plan` ON `audit_log` (`plan_id`);--> statement-breakpoint
CREATE TABLE `carpool_seats` (
	`rider_id` text PRIMARY KEY NOT NULL,
	`driver_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`rider_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`driver_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `item_pledges` (
	`item_id` text NOT NULL,
	`participant_id` text NOT NULL,
	`qty` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`item_id`, `participant_id`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`list` text NOT NULL,
	`title` text NOT NULL,
	`qty_needed` integer,
	`added_by` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "items_title_len" CHECK(length("items"."title") <= 60)
);
--> statement-breakpoint
CREATE INDEX `items_plan` ON `items` (`plan_id`);--> statement-breakpoint
CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`participant_id` text,
	`date` text,
	`text` text NOT NULL,
	`colour` text DEFAULT 'yellow' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notes_text_len" CHECK(length("notes"."text") <= 140)
);
--> statement-breakpoint
CREATE INDEX `notes_plan` ON `notes` (`plan_id`);--> statement-breakpoint
CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`name` text NOT NULL,
	`sticker_kind` text DEFAULT 'initials' NOT NULL,
	`sticker_value` text NOT NULL,
	`sticker_colour` text NOT NULL,
	`ride` text,
	`seats` integer,
	`postcode` text,
	`device_token_hashes` text DEFAULT '[]' NOT NULL,
	`edit_token_hash` text NOT NULL,
	`added_by` text,
	`must_come` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "participants_name_len" CHECK(length("participants"."name") <= 80),
	CONSTRAINT "participants_seats" CHECK("participants"."seats" IS NULL OR ("participants"."seats" BETWEEN 1 AND 7)),
	CONSTRAINT "participants_postcode" CHECK("participants"."postcode" IS NULL OR (length("participants"."postcode") = 4 AND "participants"."postcode" GLOB '[0-9][0-9][0-9][0-9]'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participants_plan_name` ON `participants` (`plan_id`,lower("name"));--> statement-breakpoint
CREATE TABLE `plan_dates` (
	`plan_id` text NOT NULL,
	`date` text NOT NULL,
	PRIMARY KEY(`plan_id`, `date`),
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`admin_secret_hash` text NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`location_name` text,
	`location_address` text,
	`tz` text DEFAULT 'Australia/Sydney' NOT NULL,
	`granularity` text DEFAULT 'day' NOT NULL,
	`w_free` real DEFAULT 1 NOT NULL,
	`w_maybe` real DEFAULT 0.5 NOT NULL,
	`min_people` integer DEFAULT 0 NOT NULL,
	`show_results` integer DEFAULT true NOT NULL,
	`close_at` text,
	`chosen_date` text,
	`lock_joins` integer DEFAULT false NOT NULL,
	`lock_edits` integer DEFAULT false NOT NULL,
	`guests` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	CONSTRAINT "plans_title_len" CHECK(length("plans"."title") <= 80),
	CONSTRAINT "plans_note_len" CHECK("plans"."note" IS NULL OR length("plans"."note") <= 500),
	CONSTRAINT "plans_loc_len" CHECK(("plans"."location_name" IS NULL OR length("plans"."location_name") <= 120) AND ("plans"."location_address" IS NULL OR length("plans"."location_address") <= 120))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_slug_unique` ON `plans` (`slug`);--> statement-breakpoint
CREATE TABLE `postcode_centroids` (
	`postcode` text PRIMARY KEY NOT NULL,
	`locality` text NOT NULL,
	`state` text NOT NULL,
	`lat` real NOT NULL,
	`lon` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `responses` (
	`participant_id` text NOT NULL,
	`date` text NOT NULL,
	`slot` text,
	`state` text NOT NULL,
	`note` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`participant_id`, `date`, `slot`),
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "responses_state" CHECK("responses"."state" IN ('free','maybe','busy')),
	CONSTRAINT "responses_note_len" CHECK("responses"."note" IS NULL OR length("responses"."note") <= 80)
);
