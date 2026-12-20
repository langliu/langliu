CREATE TRIGGER `user_first_only` -- void:managed
BEFORE INSERT ON `user`
FOR EACH ROW WHEN EXISTS (SELECT 1 FROM `user`)
BEGIN
  SELECT RAISE(ABORT, 'Registration is closed');
END;
--> statement-breakpoint
