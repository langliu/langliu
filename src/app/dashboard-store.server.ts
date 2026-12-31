import { generatedImage, planProject, planTask, rssArticle, rssFeed } from '@schema'
import { and, asc, count, desc, eq, isNull, lt, ne, sql } from 'drizzle-orm'

import { recentReading } from '~/features/books/store.server'
import { loadSiteScores } from '~/features/nav/visits.server'
import type { Database } from '~/lib/db.server'

export async function loadDashboard(db: Database, ownerId: string, today: string) {
  // Keep today's tasks visible even with a long overdue backlog.
  function tasks(overdue: boolean) {
    return db
      .select({
        id: planTask.id,
        title: planTask.title,
        projectId: planTask.projectId,
        project: planProject.name,
        dueDate: planTask.dueDate,
      })
      .from(planTask)
      .innerJoin(planProject, eq(planProject.id, planTask.projectId))
      .where(
        and(
          eq(planProject.ownerId, ownerId),
          ne(planTask.status, 'done'),
          overdue ? lt(planTask.dueDate, today) : eq(planTask.dueDate, today),
        ),
      )
      .orderBy(desc(planTask.dueDate), asc(planTask.createdAt))
      .limit(4)
  }
  // 订阅面板只列未读文章，读过的去订阅页里找。
  const unreadArticles = and(eq(rssFeed.ownerId, ownerId), isNull(rssArticle.readAt))
  const [due, overdue, articles, unread, feedCount, images, siteScores, reading] =
    await Promise.all([
      tasks(false),
      tasks(true),
      db
        .select({
          id: rssArticle.id,
          title: rssArticle.title,
          feedId: rssFeed.id,
          feedTitle: rssFeed.title,
        })
        .from(rssArticle)
        .innerJoin(rssFeed, eq(rssFeed.id, rssArticle.feedId))
        .where(unreadArticles)
        .orderBy(
          sql`${rssArticle.publishedAt} is null asc`,
          desc(rssArticle.publishedAt),
          desc(rssArticle.createdAt),
        )
        .limit(5),
      db
        .select({ count: count() })
        .from(rssArticle)
        .innerJoin(rssFeed, eq(rssFeed.id, rssArticle.feedId))
        .where(unreadArticles),
      db.select({ count: count() }).from(rssFeed).where(eq(rssFeed.ownerId, ownerId)),
      db
        .select({ id: generatedImage.id, prompt: generatedImage.prompt })
        .from(generatedImage)
        .where(eq(generatedImage.ownerId, ownerId))
        .orderBy(desc(generatedImage.createdAt))
        .limit(5),
      loadSiteScores(db, ownerId),
      recentReading(db, ownerId),
    ])
  return {
    tasks: [...due, ...overdue],
    articles,
    unread: unread[0]?.count ?? 0,
    feedCount: feedCount[0]?.count ?? 0,
    images,
    siteScores,
    reading,
  }
}
