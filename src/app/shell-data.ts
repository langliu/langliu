import { listBooks } from '~/features/books/functions'
import { getNavBoard } from '~/features/nav/functions'

/** 仅在确认已登录后调用；各页的业务数据与这两项并行加载。 */
export async function loadShellData() {
  const [board, books] = await Promise.all([getNavBoard(), listBooks()])
  return { board, books }
}
