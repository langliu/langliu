const markdownPrefix = '<!-- plan-markdown:v1 -->\n'
export const taskDescriptionLimit = 8000

export function readTaskDescription(value: string) {
  return value.startsWith(markdownPrefix)
    ? { markdown: true, text: value.slice(markdownPrefix.length) }
    : { markdown: false, text: value }
}

export function writeTaskDescription(markdown: string) {
  return markdown.trim() ? markdownPrefix + markdown.trim() : ''
}
