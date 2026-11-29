CREATE TABLE `plan_project` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `description` text NOT NULL DEFAULT ''
);
CREATE INDEX `plan_project_owner_idx` ON `plan_project` (`owner_id`);

CREATE TABLE `plan_task` (
  `id` text PRIMARY KEY NOT NULL,
  `project_id` text NOT NULL REFERENCES `plan_project`(`id`) ON DELETE CASCADE,
  `title` text NOT NULL,
  `description` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'todo',
  `priority` text NOT NULL DEFAULT 'none',
  `due_date` text,
  `created_at` integer NOT NULL,
  CONSTRAINT `plan_task_status_check` CHECK (`status` IN ('backlog', 'todo', 'in_progress', 'done')),
  CONSTRAINT `plan_task_priority_check` CHECK (`priority` IN ('none', 'low', 'medium', 'high', 'urgent'))
);
CREATE INDEX `plan_task_project_idx` ON `plan_task` (`project_id`);
