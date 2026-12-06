-- 站内阅读：保存从订阅源里取到的正文（已由服务端清洗过 HTML）
ALTER TABLE `rss_article` ADD COLUMN `content` text;
