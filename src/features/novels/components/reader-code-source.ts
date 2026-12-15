// Some EPUBs flatten a line-number gutter into the code itself (e.g. `01 warn(`).
// Require a complete sequence and an unambiguous gutter before removing anything.
const paddedGutter = /^[\t ]*(0\d+)(?:[\t ]|$)/
const separatedGutter = /^[\t ]*\d+[\t ]+[|│]/
const templateLiteral = /`[^`\n]*\$\{[^}\n]+\}[^`\n]*`/
const jsDeclaration = /^\s*(?:const|let|var)\s+[$\w]+\s*=/m

export function prepareReaderCode(code: string, language: string) {
  const lines = code.split('\n')
  const first = lines.find((line) => line.trim())
  const padded = first && paddedGutter.exec(first)
  const explicit = first && separatedGutter.test(first)
  if (!padded && !explicit) return { code, language }

  const width = padded ? padded[1].length : 0
  let previous: number | undefined
  let numbered = 0
  let withContent = 0
  const body: string[] = []
  for (const line of lines) {
    if (!line.trim()) {
      body.push(line)
      continue
    }
    const match = explicit
      ? /^[\t ]*(\d+)[\t ]+[|│][\t ]?(.*)$/.exec(line)
      : /^[\t ]*(\d+)(?:[\t ](.*))?$/.exec(line)
    if (!match) return { code, language }
    const [, label, text = ''] = match
    const number = Number(label)
    if (
      !Number.isSafeInteger(number) ||
      (previous !== undefined && number !== previous + 1) ||
      (!explicit && label !== String(number).padStart(width, '0'))
    )
      return { code, language }
    previous = number
    numbered++
    if (text.trim()) withContent++
    body.push(text)
  }
  if (numbered < 3 || withContent < 2) return { code, language }

  const clean = body.join('\n')
  // Only infer JavaScript for this numbered EPUB format, and never override metadata.
  const inferred = templateLiteral.test(clean) || jsDeclaration.test(clean) ? 'javascript' : ''
  return { code: clean, language: language || inferred }
}
