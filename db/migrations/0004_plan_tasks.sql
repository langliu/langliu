-- void:allow-destructive
-- Rebuild the table to backfill task numbers; the INSERT preserves every existing task.
CREATE TABLE `plan_task_next` (
  `id` text PRIMARY KEY NOT NULL,
  `project_id` text NOT NULL REFERENCES `plan_project`(`id`) ON DELETE CASCADE,
  `title` text NOT NULL,
  `description` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'todo',
  `priority` text NOT NULL DEFAULT 'none',
  `due_date` text,
  `created_at` integer NOT NULL,
  `number` integer NOT NULL,
  `tags` text NOT NULL DEFAULT '[]',
  `parent_id` text REFERENCES `plan_task_next`(`id`) ON DELETE SET NULL,
  CONSTRAINT `plan_task_status_check` CHECK (`status` IN ('backlog', 'todo', 'in_progress', 'done')),
  CONSTRAINT `plan_task_priority_check` CHECK (`priority` IN ('none', 'low', 'medium', 'high', 'urgent')),
  CONSTRAINT `plan_task_number_check` CHECK (`number` > 0)
);
--> statement-breakpoint
INSERT INTO `plan_task_next` (
  `id`, `project_id`, `title`, `description`, `status`, `priority`, `due_date`, `created_at`, `number`
)
SELECT `id`, `project_id`, `title`, `description`, `status`, `priority`, `due_date`, `created_at`,
  ROW_NUMBER() OVER (ORDER BY `created_at`, `id`)
FROM `plan_task`;
--> statement-breakpoint
DROP TABLE `plan_task`;
--> statement-breakpoint
ALTER TABLE `plan_task_next` RENAME TO `plan_task`;
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_task_project_id_idx` ON `plan_task` (`project_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_task_number_idx` ON `plan_task` (`number`);
--> statement-breakpoint
CREATE INDEX `plan_task_parent_idx` ON `plan_task` (`parent_id`);
--> statement-breakpoint

-- Keep the high-water mark even when tasks or projects are deleted.
CREATE TABLE `plan_task_sequence` (
  `id` text PRIMARY KEY NOT NULL,
  `last_number` integer NOT NULL,
  CONSTRAINT `plan_task_sequence_singleton_check` CHECK (`id` = 'task')
);
--> statement-breakpoint
INSERT INTO `plan_task_sequence` (`id`, `last_number`)
SELECT 'task', COALESCE(MAX(`number`), 0) FROM `plan_task`;
--> statement-breakpoint

-- Store each undirected relation once. Both endpoints must share the project.
CREATE TABLE `plan_task_relation` (
  `id` text PRIMARY KEY NOT NULL,
  `project_id` text NOT NULL,
  `task_a_id` text NOT NULL,
  `task_b_id` text NOT NULL,
  CONSTRAINT `plan_task_relation_order_check` CHECK (`task_a_id` < `task_b_id`),
  CONSTRAINT `plan_task_relation_a_fk` FOREIGN KEY (`project_id`, `task_a_id`)
    REFERENCES `plan_task` (`project_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `plan_task_relation_b_fk` FOREIGN KEY (`project_id`, `task_b_id`)
    REFERENCES `plan_task` (`project_id`, `id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_task_relation_pair_idx` ON `plan_task_relation` (`task_a_id`, `task_b_id`);
--> statement-breakpoint
CREATE INDEX `plan_task_relation_b_idx` ON `plan_task_relation` (`task_b_id`);
--> statement-breakpoint
CREATE INDEX `plan_task_relation_project_idx` ON `plan_task_relation` (`project_id`);
--> statement-breakpoint

CREATE TRIGGER `plan_task_number_immutable`
BEFORE UPDATE OF `number` ON `plan_task`
WHEN NEW.`number` IS NOT OLD.`number`
BEGIN
  SELECT RAISE(ABORT, 'plan_task_number_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER `plan_task_parent_insert`
BEFORE INSERT ON `plan_task`
WHEN NEW.`parent_id` IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'plan_task_invalid_parent')
  WHERE NOT EXISTS (
    SELECT 1 FROM `plan_task`
    WHERE `id` = NEW.`parent_id` AND `project_id` = NEW.`project_id`
      AND `parent_id` IS NULL AND `id` <> NEW.`id`
  );
END;
--> statement-breakpoint
CREATE TRIGGER `plan_task_parent_update`
BEFORE UPDATE OF `parent_id` ON `plan_task`
WHEN NEW.`parent_id` IS NOT NULL AND NEW.`parent_id` IS NOT OLD.`parent_id`
BEGIN
  SELECT RAISE(ABORT, 'plan_task_invalid_parent')
  WHERE NOT EXISTS (
    SELECT 1 FROM `plan_task`
    WHERE `id` = NEW.`parent_id` AND `project_id` = NEW.`project_id`
      AND `parent_id` IS NULL AND `id` <> NEW.`id`
  ) OR EXISTS (
    SELECT 1 FROM `plan_task` WHERE `parent_id` = OLD.`id`
  );
END;
--> statement-breakpoint
CREATE TRIGGER `plan_task_linked_move`
BEFORE UPDATE OF `project_id` ON `plan_task`
WHEN NEW.`project_id` <> OLD.`project_id`
BEGIN
  SELECT RAISE(ABORT, 'plan_task_linked_move')
  WHERE OLD.`parent_id` IS NOT NULL OR NEW.`parent_id` IS NOT NULL
    OR EXISTS (SELECT 1 FROM `plan_task` WHERE `parent_id` = OLD.`id`)
    OR EXISTS (SELECT 1 FROM `plan_task_relation` WHERE `task_a_id` = OLD.`id` OR `task_b_id` = OLD.`id`);
END;
