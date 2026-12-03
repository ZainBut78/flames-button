CREATE TABLE `product_reviews` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`rating` tinyint unsigned NOT NULL,
	`comment` varchar(500),
	`author_name` varchar(60) NOT NULL,
	`user_id` varchar(36),
	`ip_hash` char(64),
	`is_demo` boolean NOT NULL DEFAULT false,
	`is_hidden` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `product_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `product_reviews` ADD CONSTRAINT `product_reviews_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_reviews` ADD CONSTRAINT `product_reviews_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `reviews_product_idx` ON `product_reviews` (`product_id`,`is_hidden`,`id`);--> statement-breakpoint
CREATE INDEX `reviews_ip_idx` ON `product_reviews` (`ip_hash`,`created_at`);