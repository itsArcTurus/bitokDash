CREATE TABLE `circle_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`circle_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` text NOT NULL,
	`left_at` text,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `circle_members_circle_idx` ON `circle_memberships` (`circle_id`);--> statement-breakpoint
CREATE INDEX `circle_members_user_idx` ON `circle_memberships` (`user_id`);--> statement-breakpoint
CREATE TABLE `circle_roles` (
	`id` text PRIMARY KEY NOT NULL,
	`circle_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`mentor_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mentor_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `circle_roles_circle_idx` ON `circle_roles` (`circle_id`);--> statement-breakpoint
CREATE TABLE `circles` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`slug` text,
	`depth` integer NOT NULL,
	`owner_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text,
	`archived_at` text,
	FOREIGN KEY (`parent_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "circles_depth_ck" CHECK("circles"."depth" between 1 and 3),
	CONSTRAINT "circles_root_shape_ck" CHECK(("circles"."kind" = 'association' and "circles"."parent_id" is null and "circles"."depth" = 1) or ("circles"."kind" != 'association' and "circles"."parent_id" is not null and "circles"."depth" > 1)),
	CONSTRAINT "circles_event_dates_ck" CHECK(("circles"."status" != 'archived' or "circles"."archived_at" is not null)),
	CONSTRAINT "circles_bit_active_ck" CHECK(("circles"."kind" != 'bit' or "circles"."status" = 'active'))
);
--> statement-breakpoint
CREATE INDEX `circles_parent_idx` ON `circles` (`parent_id`);--> statement-breakpoint
CREATE INDEX `circles_owner_idx` ON `circles` (`owner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `circles_parent_slug_uniq` ON `circles` (`parent_id`,`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `circles_one_root_uniq` ON `circles` (`kind`) WHERE "circles"."kind" = 'association';--> statement-breakpoint
CREATE TABLE `collaborations` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`requesting_bit_id` text NOT NULL,
	`providing_bit_id` text NOT NULL,
	`mode` text NOT NULL,
	`representative_id` text,
	`description` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requesting_bit_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`providing_bit_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`representative_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `collaborations_event_idx` ON `collaborations` (`event_id`);--> statement-breakpoint
CREATE TABLE `event_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`parent_task_id` text,
	`role_id` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`assignee_id` text,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`due_at` text,
	`created_by_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`event_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_task_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`role_id`) REFERENCES `circle_roles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "event_tasks_assignee_status_ck" CHECK(("event_tasks"."status" = 'unassigned' and "event_tasks"."assignee_id" is null) or ("event_tasks"."status" != 'unassigned' and "event_tasks"."assignee_id" is not null))
);
--> statement-breakpoint
CREATE INDEX `event_tasks_event_idx` ON `event_tasks` (`event_id`);--> statement-breakpoint
CREATE INDEX `event_tasks_parent_idx` ON `event_tasks` (`parent_task_id`);--> statement-breakpoint
CREATE INDEX `event_tasks_assignee_idx` ON `event_tasks` (`assignee_id`);--> statement-breakpoint
CREATE TABLE `role_members` (
	`id` text PRIMARY KEY NOT NULL,
	`role_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` text NOT NULL,
	`left_at` text,
	FOREIGN KEY (`role_id`) REFERENCES `circle_roles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `role_members_role_idx` ON `role_members` (`role_id`);--> statement-breakpoint
CREATE INDEX `role_members_user_idx` ON `role_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `system_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`circle_id` text,
	`actor_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`before_json` text,
	`after_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `system_audit_circle_idx` ON `system_audit` (`circle_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `system_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient_id` text NOT NULL,
	`circle_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`read_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`recipient_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `system_notifications_recipient_idx` ON `system_notifications` (`recipient_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `system_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `system_users_username_unique` ON `system_users` (`username`);--> statement-breakpoint
CREATE TABLE `task_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`assignee_id` text NOT NULL,
	`assigned_by_id` text NOT NULL,
	`assigned_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`task_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_by_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `task_assignments_task_idx` ON `task_assignments` (`task_id`);--> statement-breakpoint
CREATE TABLE `task_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`requester_id` text NOT NULL,
	`reviewer_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reason` text NOT NULL,
	`decision_note` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`task_id`) REFERENCES `event_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requester_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_id`) REFERENCES `system_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `task_requests_task_idx` ON `task_requests` (`task_id`);--> statement-breakpoint
CREATE INDEX `task_requests_reviewer_idx` ON `task_requests` (`reviewer_id`,`status`);