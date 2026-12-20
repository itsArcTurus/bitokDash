CREATE TABLE `standalone_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`bit_id` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`assignee_id` text,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`due_at` text,
	`created_by_id` text NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`bit_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "standalone_tasks_assignee_status_ck" CHECK(("standalone_tasks"."status" = 'unassigned' and "standalone_tasks"."assignee_id" is null) or ("standalone_tasks"."status" != 'unassigned' and "standalone_tasks"."assignee_id" is not null))
);
--> statement-breakpoint
CREATE INDEX `standalone_tasks_bit_idx` ON `standalone_tasks` (`bit_id`);--> statement-breakpoint
CREATE INDEX `standalone_tasks_assignee_idx` ON `standalone_tasks` (`assignee_id`);