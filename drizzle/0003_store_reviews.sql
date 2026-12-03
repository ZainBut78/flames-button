CREATE TABLE `store_reviews` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`author_name` varchar(60) NOT NULL,
	`rating` tinyint unsigned NOT NULL,
	`comment` varchar(1000) NOT NULL,
	`source` enum('website','google','foodhub') NOT NULL DEFAULT 'website',
	`status` enum('pending','published','hidden') NOT NULL DEFAULT 'pending',
	`ip_hash` char(64),
	`is_demo` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `store_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `store_reviews_status_idx` ON `store_reviews` (`status`,`id`);--> statement-breakpoint
CREATE INDEX `store_reviews_ip_idx` ON `store_reviews` (`ip_hash`,`created_at`);