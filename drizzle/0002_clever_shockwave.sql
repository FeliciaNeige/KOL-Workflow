CREATE TABLE `approval_queue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`target_id` integer NOT NULL,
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
CREATE TABLE `creator_candidates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text,
	`email` text,
	`country` text,
	`platform` text,
	`creator_type` text,
	`profile_url` text,
	`source` text,
	`ai_score` integer,
	`ai_reason` text,
	`review_status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `creator_discovery_tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project` text NOT NULL,
	`creator_type` text NOT NULL,
	`countries` text NOT NULL,
	`platform` text NOT NULL,
	`target_count` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `creator_profiles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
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
CREATE TABLE `creator_project_status` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` integer NOT NULL,
	`project` text NOT NULL,
	`current_status` text NOT NULL,
	`last_email_id` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `creator_status_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`creator_id` integer NOT NULL,
	`project` text NOT NULL,
	`old_status` text,
	`new_status` text NOT NULL,
	`reason` text,
	`email_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`creator_id`) REFERENCES `creator_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
