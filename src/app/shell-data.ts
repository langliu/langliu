import { getNavBoard } from '~/features/nav/functions'

export async function loadShellData() {
  return { board: await getNavBoard() }
}
