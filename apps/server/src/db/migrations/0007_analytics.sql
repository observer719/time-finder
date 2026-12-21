CREATE TABLE `daily_geo` (
	`day` text NOT NULL,
	`country` text NOT NULL,
	`region` text NOT NULL,
	`kind` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`day`, `country`, `region`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `hourly_load` (
	`hour` text NOT NULL,
	`metric` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`hour`, `metric`)
);
