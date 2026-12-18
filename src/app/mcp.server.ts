import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { registerImageMcpTools } from '~/features/image/mcp.server'
import { registerNavMcpTools } from '~/features/nav/mcp.server'
import { registerNovelMcpTools } from '~/features/novels/mcp.server'
import { registerPlanMcpTools } from '~/features/plan/mcp.server'
import { getDb } from '~/lib/db.server'

export function createMcpServer() {
  const db = getDb()
  const server = new McpServer({ name: 'langliu', version: '0.3.0' })
  registerNavMcpTools(server, db)
  registerPlanMcpTools(server, db)
  registerNovelMcpTools(server, db)
  registerImageMcpTools(server, db)
  return server
}
