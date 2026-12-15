import { stripNovelImageMarkdown } from './images'

const CODE_FENCE_LINE_RE = /^[ \t]*(?:`{3,}|~{3,})[^\r\n]*$/gm

/** 字数按非空白字符计，标点也算，排除内嵌图片与代码围栏标记，与常见阅读平台的口径一致。 */
export function countWords(text: string) {
  // 按码点而不是 UTF-16 单元来数，生僻字和 emoji 才不会被算成两个
  return Array.from(
    stripNovelImageMarkdown(text).replace(CODE_FENCE_LINE_RE, '').replace(/\s/g, ''),
  ).length
}
