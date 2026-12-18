CREATE TABLE `system_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`association_id` text NOT NULL,
	`created_by_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`redeemed_at` text,
	`redeemed_by_id` text,
	FOREIGN KEY (`association_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`redeemed_by_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `system_invites_token_hash_unique` ON `system_invites` (`token_hash`);--> statement-breakpoint
CREATE INDEX `system_invites_creator_idx` ON `system_invites` (`association_id`,`created_by_id`,`created_at`);