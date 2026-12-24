import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { firstUserId } from '~/auth/users.server'
import type { Database } from '~/lib/db.server'
import { errorContent, jsonContent } from '~/lib/mcp-response'

import {
  defaultImageSize,
  imageBackgrounds,
  imageFormats,
  imageModelIds,
  imageModels,
  imageRatios,
  imageSizes,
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
        '按文字描述生成图片（支持 Muse Image 2、Seedream 5.5 与百炼千问图像 / 万相模型），可附参考图做图生图。图片保存到图库，并以图片内容返回。',
      inputSchema: {
        prompt: z.string().trim().min(1),
        model: z
          .enum(imageModelIds)
          .default('seedream-5-5')
          .describe(
            `生图模型，默认 seedream-5-5。可选：${imageModelIds.map((id) => `${id}（${imageModels[id].label}）`).join('、')}`,
          ),
        aspectRatio: z.enum(imageRatios).default('auto').describe('图片宽高比，默认由模型判断'),
        size: z.enum(imageSizes).default(defaultImageSize).describe('分辨率档位，默认 2K'),
        outputFormat: z.enum(imageFormats).default('png').describe('输出格式 png / jpeg，默认 png'),
        background: z
          .enum(imageBackgrounds)
          .default('auto')
          .describe(
            '仅方舟支持背景：auto / transparent（透明通道，仅支持 png）/ opaque，默认 auto',
          ),
        watermark: z
          .boolean()
          .default(false)
          .describe('是否加“AI 生成”水印，默认 false，Muse Image 2 不支持'),
        image: z
          .array(referenceImageSchema)
          .max(referenceImageLimit)
          .optional()
          .describe('参考图：http(s) 链接或 data URL'),
      },
    },
    async ({ prompt, model, aspectRatio, size, outputFormat, background, watermark, image }) => {
      try {
        const ownerId = await firstUserId(db)
        if (!ownerId) {
          throw new Error('尚未初始化管理员账号，请先在网页端注册后再使用生图工具。')
        }
        const { record, bytes, contentType } = await createImage(db, ownerId, {
          prompt,
          model,
          aspectRatio,
          size,
          outputFormat,
          background,
          watermark,
          images: image,
        })
        return {
          content: [
            { type: 'image' as const, data: bytesToBase64(bytes), mimeType: contentType },
            jsonContent({ ...record, url: `/images/${record.id}` }).content[0],
          ],
        }
      } catch (error) {
        return errorContent(error instanceof Error ? error.message : '生成图片失败')
      }
    },
  )
}
