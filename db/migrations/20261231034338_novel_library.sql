CREATE TABLE `novel_collection` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `novel_collection_user_idx` ON `novel_collection` (`user_id`);--> statement-breakpoint
CREATE TABLE `novel_collection_book` (
	`collection_id` text NOT NULL,
	`novel_id` text NOT NULL,
	PRIMARY KEY(`collection_id`, `novel_id`),
	FOREIGN KEY (`collection_id`) REFERENCES `novel_collection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`novel_id`) REFERENCES `novel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `novel_reading_state` (
	`user_id` text NOT NULL,
	`novel_id` text NOT NULL,
	`state` text NOT NULL,
	PRIMARY KEY(`user_id`, `novel_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`novel_id`) REFERENCES `novel`(`id`) ON UPDATE no action ON DELETE cascade
);
