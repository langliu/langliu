import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { ImageStudio } from '~/features/image/components/studio'
import { getReuseImage, getStudio } from '~/features/image/functions'

export const Route = createFileRoute('/_auth/_app/images/')({
  validateSearch: z.object({ reuse: z.string().optional().catch(undefined) }),
  // 复用记录跟随本次导航，清除参数时不重新加载工作室基础数据。
  beforeLoad: async ({ search }) => ({
    reuseImage: search.reuse ? await getReuseImage({ data: { id: search.reuse } }) : null,
  }),
  loader: async () => {
    const { imageCount, providers } = await getStudio()
    return { providers, menu: { imageCount } }
  },
  component: ImageStudioPage,
})

function ImageStudioPage() {
  const { providers } = Route.useLoaderData()
  const { reuseImage } = Route.useRouteContext()
  const { reuse } = Route.useSearch()
  return <ImageStudio providers={providers} reuseImage={reuseImage} reuseId={reuse} />
}
