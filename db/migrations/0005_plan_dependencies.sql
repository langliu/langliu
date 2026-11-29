-- A blocker and the task it blocks must belong to the same project.
CREATE TABLE `plan_task_dependency` (
  `id` text PRIMARY KEY NOT NULL,
  `project_id` text NOT NULL,
  `blocker_task_id` text NOT NULL,
  `blocked_task_id` text NOT NULL,
  CONSTRAINT `plan_task_dependency_self_check` CHECK (`blocker_task_id` <> `blocked_task_id`),
  CONSTRAINT `plan_task_dependency_blocker_fk` FOREIGN KEY (`project_id`, `blocker_task_id`)
    REFERENCES `plan_task` (`project_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `plan_task_dependency_blocked_fk` FOREIGN KEY (`project_id`, `blocked_task_id`)
    REFERENCES `plan_task` (`project_id`, `id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_task_dependency_pair_idx`
  ON `plan_task_dependency` (`project_id`, `blocker_task_id`, `blocked_task_id`);
--> statement-breakpoint
CREATE INDEX `plan_task_dependency_blocked_idx`
  ON `plan_task_dependency` (`project_id`, `blocked_task_id`);
--> statement-breakpoint

-- Reject blocker → blocked if blocked can already reach blocker.
CREATE TRIGGER `plan_task_dependency_cycle_insert`
BEFORE INSERT ON `plan_task_dependency`
BEGIN
  SELECT RAISE(ABORT, 'plan_task_dependency_cycle')
  WHERE EXISTS (
    WITH RECURSIVE `reachable` (`task_id`) AS (
      SELECT NEW.`blocked_task_id`
      UNION
      SELECT `dependency`.`blocked_task_id`
      FROM `plan_task_dependency` AS `dependency`
      JOIN `reachable` ON `dependency`.`blocker_task_id` = `reachable`.`task_id`
      WHERE `dependency`.`project_id` = NEW.`project_id`
    )
    SELECT 1 FROM `reachable` WHERE `task_id` = NEW.`blocker_task_id`
  );
END;
--> statement-breakpoint

-- Endpoint changes are delete + insert so every new edge goes through the cycle check.
CREATE TRIGGER `plan_task_dependency_endpoints_immutable`
BEFORE UPDATE OF `project_id`, `blocker_task_id`, `blocked_task_id` ON `plan_task_dependency`
WHEN NEW.`project_id` <> OLD.`project_id`
  OR NEW.`blocker_task_id` <> OLD.`blocker_task_id`
  OR NEW.`blocked_task_id` <> OLD.`blocked_task_id`
BEGIN
  SELECT RAISE(ABORT, 'plan_task_dependency_endpoints_immutable');
END;
