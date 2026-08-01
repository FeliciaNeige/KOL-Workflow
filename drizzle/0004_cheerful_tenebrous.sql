PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_approval_queue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`action` text,
	`target_id` text NOT NULL,
	`project` text NOT NULL,
	`before_value` text,
	`after_value` text,
	`ai_reason` text,
	`confidence` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`review_note` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_approval_queue`("id", "type", "action", "target_id", "project", "before_value", "after_value", "ai_reason", "confidence", "status", "review_note", "created_at") SELECT "id", "type", "action", "target_id", "project", "before_value", "after_value", "ai_reason", "confidence", "status", "review_note", "created_at" FROM `approval_queue`;--> statement-breakpoint
DROP TABLE `approval_queue`;--> statement-breakpoint
ALTER TABLE `__new_approval_queue` RENAME TO `approval_queue`;--> statement-breakpoint
PRAGMA foreign_keys=ON;