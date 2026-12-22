import { env } from 'cloudflare:workers'

/**
 * 只声明用到的 R2 表面（put/get/delete），避免引入 workers-types 依赖；
 * 运行时对象是平台提供的完整 R2Bucket。
 */
type ImageBucket = {
  put(
    key: string,
    value: Blob | Uint8Array | ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>
  get(key: string): Promise<{
    body: ReadableStream
    httpMetadata?: { contentType?: string }
    size: number
  } | null>
  delete(key: string): Promise<unknown>
}

/** 小说封面、正文插图、任务图片与 AI 生成图片的对象存储；void.config 里声明为 COVERS 绑定，未配置时返回 null。 */
export function getImageBucket(): ImageBucket | null {
  return (env as { COVERS?: ImageBucket }).COVERS ?? null
}

/** Cloudflare Images 绑定，用来把原图缩成缩略图；void.config 里声明为 IMAGES 绑定，未配置时返回 null。 */
export function getImageTransformer(): VoidImagesBinding | null {
  return (env as { IMAGES?: VoidImagesBinding }).IMAGES ?? null
}
