PRAGMA foreign_keys=OFF;--> statement-breakpoint
DROP TRIGGER IF EXISTS creator_profiles_create_feishu_sync_queue;--> statement-breakpoint
CREATE TABLE `__new_feishu_sync_queue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`destination` text,
	`operation` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`created_at` integer NOT NULL,
	`approved_at` integer,
	`approved_by` text,
	`executed_at` integer,
	`error_message` text,
	CONSTRAINT "feishu_sync_queue_status_check" CHECK("__new_feishu_sync_queue"."status" IN ('PENDING', 'APPROVED', 'REJECTED', 'SYNCING', 'SUCCESS', 'FAILED'))
);
--> statement-breakpoint
INSERT INTO `__new_feishu_sync_queue`("id", "entity_type", "entity_id", "destination", "operation", "payload_json", "status", "created_at", "approved_at", "approved_by", "executed_at", "error_message") SELECT "id", "entity_type", "entity_id", "destination", "operation", "payload_json", "status", "created_at", "approved_at", NULL, "executed_at", "error_message" FROM `feishu_sync_queue`;--> statement-breakpoint
DROP TABLE `feishu_sync_queue`;--> statement-breakpoint
ALTER TABLE `__new_feishu_sync_queue` RENAME TO `feishu_sync_queue`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `feishu_sync_queue_status_created_idx` ON `feishu_sync_queue` (`status`,`created_at`);--> statement-breakpoint

CREATE TRIGGER creator_profiles_create_feishu_sync_queue
AFTER INSERT ON creator_profiles
BEGIN
	INSERT INTO feishu_sync_queue (
		entity_type, entity_id, destination, operation, payload_json,
		status, created_at, approved_at, approved_by, executed_at, error_message
	) VALUES (
		'CREATOR_PROFILE',
		NEW.id,
		NEW.destination,
		'CREATE',
		json_object(
			'name', NEW.name,
			'email', NEW.email,
			'country', NEW.country
		),
		'PENDING',
		NEW.created_at,
		NULL,
		NULL,
		NULL,
		NULL
	);
END;
