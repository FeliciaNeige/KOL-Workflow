CREATE TABLE `creator_followup_tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` text NOT NULL,
	`project` text NOT NULL,
	`task_type` text NOT NULL,
	`priority` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`source_email_id` text,
	`due_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "creator_followup_tasks_status_check" CHECK("creator_followup_tasks"."status" IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
	CONSTRAINT "creator_followup_tasks_priority_check" CHECK("creator_followup_tasks"."priority" IN ('BLOCKING', 'HIGH', 'MEDIUM', 'LOW'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `creator_followup_tasks_open_unique` ON `creator_followup_tasks` (`creator_id`,`project`,`task_type`) WHERE "creator_followup_tasks"."status" IN ('PENDING', 'IN_PROGRESS');--> statement-breakpoint
CREATE INDEX `creator_followup_tasks_status_due_idx` ON `creator_followup_tasks` (`status`,`due_at`);