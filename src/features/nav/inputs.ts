import { z } from 'zod'

export const categoryName = z.string().trim().min(1).max(40)
export const linkFields = {
  title: z.string().trim().min(1).max(80),
  url: z.url(),
  description: z.string().trim().max(120).optional(),
}
export const linkInput = z.object({ subcategoryId: z.string().min(1), ...linkFields })
export type LinkInput = z.infer<typeof linkInput>
