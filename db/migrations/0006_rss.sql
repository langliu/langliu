CREATE TABLE IF NOT EXISTS "rss_feed" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "url" text NOT NULL,
  "site_url" text NOT NULL DEFAULT '',
  "description" text NOT NULL DEFAULT '',
  "last_fetched_at" integer,
  "created_at" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "rss_article" (
  "id" text PRIMARY KEY NOT NULL,
  "feed_id" text NOT NULL REFERENCES "rss_feed"("id") ON DELETE CASCADE,
  "guid" text NOT NULL,
  "title" text NOT NULL,
  "url" text NOT NULL DEFAULT '',
  "summary" text NOT NULL DEFAULT '',
  "published_at" integer,
  "created_at" integer NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "rss_feed_owner_url_idx" ON "rss_feed" ("owner_id", "url");
CREATE UNIQUE INDEX IF NOT EXISTS "rss_article_feed_guid_idx" ON "rss_article" ("feed_id", "guid");
CREATE INDEX IF NOT EXISTS "rss_article_feed_published_idx" ON "rss_article" ("feed_id", "published_at");
