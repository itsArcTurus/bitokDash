PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_circle_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`circle_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` text NOT NULL,
	`left_at` text,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "circle_members_dates_ck" CHECK("__new_circle_memberships"."left_at" is null or "__new_circle_memberships"."left_at" >= "__new_circle_memberships"."joined_at")
);
--> statement-breakpoint
INSERT INTO `__new_circle_memberships`("id", "circle_id", "user_id", "joined_at", "left_at") SELECT "id", "circle_id", "user_id", "joined_at", "left_at" FROM `circle_memberships`;--> statement-breakpoint
DROP TABLE `circle_memberships`;--> statement-breakpoint
ALTER TABLE `__new_circle_memberships` RENAME TO `circle_memberships`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `circle_members_circle_idx` ON `circle_memberships` (`circle_id`);--> statement-breakpoint
CREATE INDEX `circle_members_user_idx` ON `circle_memberships` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `circle_members_active_uniq` ON `circle_memberships` (`circle_id`,`user_id`) WHERE "circle_memberships"."left_at" is null;--> statement-breakpoint
CREATE TABLE `__new_role_members` (
	`id` text PRIMARY KEY NOT NULL,
	`role_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` text NOT NULL,
	`left_at` text,
	FOREIGN KEY (`role_id`) REFERENCES `circle_roles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "role_members_dates_ck" CHECK("__new_role_members"."left_at" is null or "__new_role_members"."left_at" >= "__new_role_members"."joined_at")
);
--> statement-breakpoint
INSERT INTO `__new_role_members`("id", "role_id", "user_id", "joined_at", "left_at") SELECT "id", "role_id", "user_id", "joined_at", "left_at" FROM `role_members`;--> statement-breakpoint
DROP TABLE `role_members`;--> statement-breakpoint
ALTER TABLE `__new_role_members` RENAME TO `role_members`;--> statement-breakpoint
CREATE INDEX `role_members_role_idx` ON `role_members` (`role_id`);--> statement-breakpoint
CREATE INDEX `role_members_user_idx` ON `role_members` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `role_members_active_uniq` ON `role_members` (`role_id`,`user_id`) WHERE "role_members"."left_at" is null;