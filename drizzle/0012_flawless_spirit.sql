CREATE TABLE `creator_email_drafts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` text NOT NULL,
	`project` text NOT NULL,
	`source_task_id` integer NOT NULL,
	`feishu_thread_id` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`ai_reason` text NOT NULL,
	`created_at` integer NOT NULL,
	`reviewed_at` integer,
	`reviewed_by` text,
	`sent_at` integer,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_task_id`) REFERENCES `creator_followup_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "creator_email_drafts_status_check" CHECK("creator_email_drafts"."status" IN ('DRAFT', 'APPROVED', 'REJECTED', 'SENT', 'FAILED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `creator_email_drafts_active_task_unique` ON `creator_email_drafts` (`source_task_id`) WHERE "creator_email_drafts"."status" IN ('DRAFT', 'APPROVED');--> statement-breakpoint
CREATE INDEX `creator_email_drafts_status_created_idx` ON `creator_email_drafts` (`status`,`created_at`);