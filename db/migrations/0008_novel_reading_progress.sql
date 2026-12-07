CREATE TABLE IF NOT EXISTS "novel_reading_progress" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "novel_id" text NOT NULL REFERENCES "novel"("id") ON DELETE CASCADE,
  "chapter_id" text NOT NULL REFERENCES "novel_chapter"("id") ON DELETE CASCADE,
  "scroll_ratio" real NOT NULL DEFAULT 0,
  "block_index" integer,
  "updated_at" integer NOT NULL,
  PRIMARY KEY ("user_id", "novel_id")
);

CREATE INDEX IF NOT EXISTS "novel_reading_progress_user_updated_idx"
  ON "novel_reading_progress" ("user_id", "updated_at");
