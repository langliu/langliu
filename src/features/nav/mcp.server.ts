import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { Database } from '~/lib/db.server'
import { jsonContent } from '~/lib/mcp-response'

import { categoryName, linkFields } from './inputs'
import { categoryCounts, findLinks, insertLink } from './store.server'

export function registerNavMcpTools(server: McpServer, db: Database) {
  async function listLinks(filter: Parameters<typeof findLinks>[1]) {
    const rows = await findLinks(db, filter)
    return jsonContent(
      rows.map((row) => ({
        标题: row.title,
        链接: row.url,
        描述: row.description,
        分类: `${row.category} / ${row.subcategory}`,
      })),
    )
  }

  server.registerTool(
    'list_categories',
    {
      title: '列出全部分类',
      description: '列出导航站的分类与小分类，以及每个小分类的站点数量。',
      inputSchema: {},
    },
    async () => {
      const categories = await categoryCounts(db)
      return jsonContent(
        categories.map(({ name, subcategories }) => ({
          分类: name,
          小分类: subcategories,
        })),
      )
    },
  )

  server.registerTool(
    'search_links',
    {
      title: '搜索站点',
      description: '按关键词搜索收藏的站点（匹配标题、URL 或描述），返回标题、链接与分类路径。',
      inputSchema: {
        query: z.string().trim().min(1),
        limit: z.number().int().min(1).max(100).default(20),
      },
    },
    listLinks,
  )

  server.registerTool(
    'list_links',
    {
      title: '列出站点',
      description: '列出收藏的站点，可按分类名或小分类名过滤；不传参数时返回全部。',
      inputSchema: {
        category: z.string().trim().min(1).optional(),
        subcategory: z.string().trim().min(1).optional(),
        limit: z.number().int().min(1).max(200).default(100),
      },
    },
    listLinks,
  )

  server.registerTool(
    'create_link',
    {
      title: '收藏站点',
      description: '把一个站点收藏到导航站。分类或小分类不存在时会自动创建。',
      inputSchema: {
        category: categoryName,
        subcategory: categoryName,
        ...linkFields,
      },
    },
    async (data) => {
      await insertLink(db, data)
      const { category, subcategory, title, url } = data
      return jsonContent({
        ok: true,
        分类: `${category} / ${subcategory}`,
        标题: title,
        链接: url,
      })
    },
  )
}
