import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { firstUserId } from '~/auth/users.server'
import type { Database } from '~/lib/db.server'
import { errorContent, jsonContent } from '~/lib/mcp-response'

import {
  generateOptionsSchema,
  imageModelIds,
  imageModels,
  referenceImageLimit,
  referenceImageSchema,
} from './model'
import { createImage } from './store.server'

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export function registerImageMcpTools(server: McpServer, db: Database) {
  server.registerTool(
    'generate_image',
    {
      title: 'AI 生图',
      description:
        '按文字描述生成图片（支持 Grok Imagine Image 2.0、OpenRouter Muse Image 2、MAI-Image-2.7、APIMart Muse Image 2.0 Ext、Seedream 5.5 与百炼千问图像 / 万相模型），可附参考图做图生图。图片保存到图库，返回首张图片内容及所有结果的路径。',
      inputSchema: {
        prompt: z.string().trim().min(1),
        ...generateOptionsSchema.shape,
        model: generateOptionsSchema.shape.model.describe(
          imageModelIds
            .map((id) => {
              const {
                label,
                sizes,
                formats,
                maxReferences,
                maxCount,
                maxGroup,
                customSize,
                resolution,
              } = imageModels[id]
              const details = [
                resolution === false ? '分辨率由模型决定' : sizes.join('/'),
                formats.join('/') || '格式由模型决定',
                `最多 ${maxReferences} 张参考图`,
                `单次最多 ${maxCount ?? 1} 张`,
              ]
              if (maxGroup) details.push(`组图最多 ${maxGroup} 张`)
              if (customSize)
                details.push(
                  `自定义 ${customSize.minPixels}–${customSize.maxPixels} 像素，长短边比≤${customSize.maxRatio}`,
                )
              return `${id}（${label}）：${details.join('，')}`
            })
            .join('；'),
        ),
        aspectRatio: generateOptionsSchema.shape.aspectRatio.describe(
          `默认 auto。${imageModelIds.map((id) => `${imageModels[id].label}：${imageModels[id].ratios.join('、')}`).join('；')}`,
        ),
        size: generateOptionsSchema.shape.size.describe(
          '默认 2K。万相 Pro 仅无参考图且非组图时支持 4K，编辑和组图最多 2048² 像素；千问自动比例时由模型决定尺寸',
        ),
        quality: generateOptionsSchema.shape.quality.describe(
          '仅 Grok 支持画质 auto（默认）、low、medium',
        ),
        background: generateOptionsSchema.shape.background.describe(
          'Seedream 和 MAI-Image-2.7 支持，透明背景必须输出 png',
        ),
        watermark: generateOptionsSchema.shape.watermark.describe(
          '是否加水印，Grok、Muse 和 MAI-Image-2.7 不支持',
        ),
        image: z
          .array(referenceImageSchema)
          .max(referenceImageLimit)
          .optional()
          .describe('参考图：http(s) 链接或 data URL'),
      },
    },
    async ({ image, ...input }) => {
      try {
        const ownerId = await firstUserId(db)
        if (!ownerId) {
          throw new Error('尚未初始化管理员账号，请先在网页端注册后再使用生图工具。')
        }
        const { records, warning, preview } = await createImage(db, ownerId, {
          ...input,
          images: image,
        })
        const images = records.map((record) => ({ ...record, url: `/images/${record.id}` }))
        return {
          content: [
            {
              type: 'image' as const,
              data: bytesToBase64(preview.bytes),
              mimeType: preview.contentType,
            },
            jsonContent((input.count ?? 1) > 1 ? { images, warning } : images[0]).content[0],
          ],
        }
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '生成图片失败')
      }
    },
  )
}
