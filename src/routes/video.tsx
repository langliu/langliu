import { createFileRoute } from '@tanstack/react-router'

import { AppShell } from '~/app/shell'
import { loadShellData } from '~/app/shell-data'
import { getSession } from '~/auth/session'
import { analyticsScripts, getAnalyticsConfig } from '~/features/video/analytics'
import { VideoDirectory } from '~/features/video/components/video-directory'

export const Route = createFileRoute('/video')({
  loader: async () => {
    const [analytics, session] = await Promise.all([getAnalyticsConfig(), getSession()])
    if (!session) {
      return { analytics, email: null, board: [], novels: [] }
    }
    return { analytics, email: session.user.email, ...(await loadShellData()) }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: '影视导航' },
      {
        name: 'description',
        content:
          '影视导航致力于以丰富的内容、优良的观看体验要满足用户在线观看视频的需求，本站提供又新又热的电影、电视剧、动漫、综艺、游戏、娱乐视频在线观看综合影视尽在影视导航。',
      },
    ],
    scripts: loaderData ? analyticsScripts(loaderData.analytics) : [],
  }),
  component: VideoPage,
})

function VideoPage() {
  const { analytics, email, board, novels } = Route.useLoaderData()
  return (
    <AppShell email={email} board={board} novels={novels}>
      <VideoDirectory gtmId={analytics.gtmId} />
    </AppShell>
  )
}
