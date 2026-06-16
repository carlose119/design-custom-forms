CREATE TABLE `auth_tokens` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`user_id` char(36) NOT NULL,
	`token_hash` char(64) NOT NULL,
	`purpose` enum('email_confirm','password_reset') NOT NULL,
	`expires_at` datetime NOT NULL,
	`used_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `auth_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_auth_tokens_hash` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `fields` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`form_id` char(36) NOT NULL,
	`type` enum('text','email','number','textarea','radio','checkbox') NOT NULL,
	`label` varchar(255) NOT NULL,
	`required` boolean NOT NULL DEFAULT false,
	`options` json,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `fields_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `forms` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`user_id` char(36) NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`slug` varchar(100) NOT NULL,
	`status` enum('draft','published','closed') NOT NULL DEFAULT 'draft',
	`closed_message` varchar(500),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `forms_id` PRIMARY KEY(`id`),
	CONSTRAINT `forms_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `idx_forms_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`email` varchar(255) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`email_confirmed_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` varchar(255) NOT NULL,
	`user_id` char(36) NOT NULL,
	`expires_at` datetime NOT NULL,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `responses` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`form_id` char(36) NOT NULL,
	`submitted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `responses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `response_data` (
	`id` char(36) NOT NULL DEFAULT (UUID()),
	`response_id` char(36) NOT NULL,
	`field_id` char(36) NOT NULL,
	`field_label` varchar(255) NOT NULL,
	`field_position` int NOT NULL DEFAULT 0,
	`value` text,
	CONSTRAINT `response_data_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_auth_tokens_user_purpose` ON `auth_tokens` (`user_id`,`purpose`);--> statement-breakpoint
CREATE INDEX `idx_fields_form_id` ON `fields` (`form_id`);--> statement-breakpoint
CREATE INDEX `idx_forms_user_id` ON `forms` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_responses_form_id` ON `responses` (`form_id`);--> statement-breakpoint
CREATE INDEX `idx_responses_form_id_submitted_at` ON `responses` (`form_id`,`submitted_at`);--> statement-breakpoint
CREATE INDEX `idx_response_data_response_id` ON `response_data` (`response_id`);