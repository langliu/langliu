import { createFileRoute } from '@tanstack/react-router'

import { AppShell } from '~/components/app-shell'
import { PlanWorkspace } from '~/components/plan/workspace'
import { getNavBoard } from '~/lib/nav'
import { listNovels } from '~/lib/novels'
import { listPlan } from '~/lib/plan'

export const Route = createFileRoute('/_auth/plan')({
  validateSearch: (search): { project?: string; task?: string } => ({
    project: typeof search.project === 'string' ? search.project : undefined,
    task: typeof search.task === 'string' ? search.task : undefined,
  }),
  loader: async () => {
    const [board, novels, workspace] = await Promise.all([getNavBoard(), listNovels(), listPlan()])
    return { board, novels, workspace }
  },
  head: () => ({ meta: [{ title: '项目管理' }] }),
  component: PlanPage,
})

function PlanPage() {
  const { email } = Route.useRouteContext()
  const { board, novels, workspace } = Route.useLoaderData()
  const { project, task } = Route.useSearch()
  const navigate = Route.useNavigate()

  const taskCounts = new Map<string, number>()
  for (const item of workspace.tasks) {
    taskCounts.set(item.projectId, (taskCounts.get(item.projectId) ?? 0) + 1)
  }
  const projectLinks = workspace.projects.map((item) => ({
    id: item.id,
    name: item.name,
    taskCount: taskCounts.get(item.id) ?? 0,
  }))

  return (
    <AppShell email={email} board={board} novels={novels} projects={projectLinks}>
      <PlanWorkspace
        {...workspace}
        projectId={project}
        taskId={task}
        onTaskChange={(id, replace = false) =>
          navigate({
            search: (previous) => ({ ...previous, task: id }),
            replace,
            resetScroll: false,
          })
        }
        onProjectChange={(id) =>
          navigate({ search: id ? { project: id } : {}, resetScroll: false })
        }
      />
    </AppShell>
  )
}
