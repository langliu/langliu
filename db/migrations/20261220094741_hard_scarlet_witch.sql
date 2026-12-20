CREATE TABLE `nav_pin` (
	`owner_id` text NOT NULL,
	`link_id` text NOT NULL,
	`pinned_at` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `link_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`link_id`) REFERENCES `nav_link`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `nav_visit` (
	`owner_id` text NOT NULL,
	`link_id` text NOT NULL,
	`day` integer NOT NULL,
	`clicks` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `day`, `link_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`link_id`) REFERENCES `nav_link`(`id`) ON UPDATE no action ON DELETE cascade
);
