import { createFileRoute } from '@tanstack/react-router'

import { PlanWorkspace } from '~/features/plan/components/workspace'
import { listPlan } from '~/features/plan/functions'

export const Route = createFileRoute('/_auth/_app/plan')({
  validateSearch: (search): { project?: string; task?: string } => ({
    project: typeof search.project === 'string' ? search.project : undefined,
    task: typeof search.task === 'string' ? search.task : undefined,
  }),
  loader: async () => {
    const workspace = await listPlan()
    const taskCounts = new Map<string, number>()
    for (const item of workspace.tasks) {
      taskCounts.set(item.projectId, (taskCounts.get(item.projectId) ?? 0) + 1)
    }
    return {
      workspace,
      menu: {
        projects: workspace.projects.map((item) => ({
          id: item.id,
          name: item.name,
          taskCount: taskCounts.get(item.id) ?? 0,
        })),
      },
    }
  },
  head: () => ({ meta: [{ title: '项目管理' }] }),
  component: PlanPage,
})

function PlanPage() {
  const { workspace } = Route.useLoaderData()
  const { project, task } = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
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
      onProjectChange={(id) => navigate({ search: id ? { project: id } : {}, resetScroll: false })}
    />
  )
}
