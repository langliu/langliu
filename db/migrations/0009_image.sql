CREATE TABLE IF NOT EXISTS "generated_image" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "prompt" text NOT NULL,
  "size" text NOT NULL,
  "resolution" text NOT NULL DEFAULT '',
  "model" text NOT NULL,
  "created_at" integer NOT NULL
);

CREATE INDEX IF NOT EXISTS "generated_image_owner_created_idx"
  ON "generated_image" ("owner_id", "created_at");
