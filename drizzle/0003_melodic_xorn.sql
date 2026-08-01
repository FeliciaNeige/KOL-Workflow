CREATE UNIQUE INDEX `creator_project_status_creator_project_unique` ON `creator_project_status` (`creator_id`,`project`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_creator_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`email` text,
	`country` text,
	`platform` text,
	`creator_type` text,
	`profile_url` text,
	`source` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_creator_profiles`("id", "name", "email", "country", "platform", "creator_type", "profile_url", "source", "created_at", "updated_at") SELECT "id", "name", "email", "country", "platform", "creator_type", "profile_url", "source", "created_at", "updated_at" FROM `creator_profiles`;--> statement-breakpoint
DROP TABLE `creator_profiles`;--> statement-breakpoint
ALTER TABLE `__new_creator_profiles` RENAME TO `creator_profiles`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `creator_profiles_email_idx` ON `creator_profiles` (`email`);--> statement-breakpoint
CREATE TABLE `__new_creator_project_status` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` text NOT NULL,
	`project` text NOT NULL,
	`current_status` text NOT NULL,
	`last_email_id` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_creator_project_status`("id", "creator_id", "project", "current_status", "last_email_id", "updated_at") SELECT "id", "creator_id", "project", "current_status", "last_email_id", "updated_at" FROM `creator_project_status`;--> statement-breakpoint
DROP TABLE `creator_project_status`;--> statement-breakpoint
ALTER TABLE `__new_creator_project_status` RENAME TO `creator_project_status`;--> statement-breakpoint
CREATE UNIQUE INDEX `creator_project_status_creator_project_unique` ON `creator_project_status` (`creator_id`,`project`);--> statement-breakpoint
CREATE TABLE `__new_creator_status_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` text NOT NULL,
	`project` text NOT NULL,
	`old_status` text,
	`new_status` text NOT NULL,
	`reason` text,
	`email_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_creator_status_history`("id", "creator_id", "project", "old_status", "new_status", "reason", "email_id", "created_at") SELECT "id", "creator_id", "project", "old_status", "new_status", "reason", "email_id", "created_at" FROM `creator_status_history`;--> statement-breakpoint
DROP TABLE `creator_status_history`;--> statement-breakpoint
ALTER TABLE `__new_creator_status_history` RENAME TO `creator_status_history`;--> statement-breakpoint
ALTER TABLE `approval_queue` ADD `action` text;--> statement-breakpoint
ALTER TABLE `creator_candidates` ADD `discovery_task_id` integer REFERENCES creator_discovery_tasks(id);
