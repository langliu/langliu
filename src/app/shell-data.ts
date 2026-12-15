import { getNavBoard } from '~/features/nav/functions'
import { listNovels } from '~/features/novels/functions'

/** 仅在确认已登录后调用；各页的业务数据与这两项并行加载。 */
export async function loadShellData() {
  const [board, novels] = await Promise.all([getNavBoard(), listNovels()])
  return { board, novels }
}
