CREATE TABLE `feishu_mail_send_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`queue_id` integer NOT NULL,
	`request_snapshot` text NOT NULL,
	`response_snapshot` text,
	`status` text NOT NULL,
	`message_id` text,
	`error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`queue_id`) REFERENCES `feishu_mail_send_queue`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `feishu_mail_send_logs_queue_created_idx` ON `feishu_mail_send_logs` (`queue_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `feishu_mail_send_queue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`draft_id` integer NOT NULL,
	`creator_id` text NOT NULL,
	`feishu_thread_id` text NOT NULL,
	`recipient_email` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`approved_at` integer,
	`approved_by` text,
	`sent_at` integer,
	`message_id` text,
	`error_message` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `creator_email_drafts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feishu_mail_send_queue_status_check" CHECK("feishu_mail_send_queue"."status" IN ('PENDING', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'REJECTED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feishu_mail_send_queue_active_draft_unique` ON `feishu_mail_send_queue` (`draft_id`) WHERE "feishu_mail_send_queue"."status" IN ('PENDING', 'APPROVED', 'SENDING');--> statement-breakpoint
CREATE INDEX `feishu_mail_send_queue_status_created_idx` ON `feishu_mail_send_queue` (`status`,`created_at`);