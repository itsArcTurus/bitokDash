CREATE TABLE `prerequisites` (
	`task_id` text NOT NULL,
	`requires_id` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requires_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "no_self_dependency" CHECK("prerequisites"."task_id" != "prerequisites"."requires_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unique_dependency` ON `prerequisites` (`task_id`,`requires_id`);--> statement-breakpoint
CREATE TABLE `system_terms` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `system_terms_name_unique` ON `system_terms` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_current_term` ON `system_terms` (`is_active`) WHERE "system_terms"."is_active"=1;--> statement-breakpoint
ALTER TABLE `circles` ADD `term_id` text REFERENCES system_terms(id);--> statement-breakpoint
ALTER TABLE `event_tasks` ADD `duration_days` integer;--> statement-breakpoint
ALTER TABLE `event_tasks` ADD `deleted_at` text;