import { parse } from 'sugar-high/core'
import * as css from 'sugar-high/lang/css'
import * as html from 'sugar-high/lang/html'
import * as javascript from 'sugar-high/lang/javascript'
import * as json from 'sugar-high/lang/json'
import * as python from 'sugar-high/lang/python'
import * as shell from 'sugar-high/lang/shell'
import * as sql from 'sugar-high/lang/sql'
import * as typescript from 'sugar-high/lang/typescript'

const CODE_GRAMMARS = new Map<string, object>([
  ...['js', 'javascript', 'jsx', 'mjs', 'cjs'].map((name) => [name, javascript] as const),
  ...['ts', 'typescript', 'tsx', 'mts', 'cts'].map((name) => [name, typescript] as const),
  ...['py', 'python', 'python3'].map((name) => [name, python] as const),
  ...['sh', 'shell', 'bash', 'zsh'].map((name) => [name, shell] as const),
  ...['json', 'jsonc'].map((name) => [name, json] as const),
  ...['html', 'htm'].map((name) => [name, html] as const),
  ['css', css] as const,
  ['sql', sql] as const,
])

export function parseHighlightedCode(code: string, language: string) {
  const grammar = CODE_GRAMMARS.get(language)
  if (!grammar) return null
  try {
    // Sugar High documents passing these modules directly, but 2.7's callback types disagree.
    const parsed = parse(code, grammar as Parameters<typeof parse>[1]).lines
    // Keep whitespace and code text exact even if a grammar transforms it.
    const reconstructed = parsed
      .map((line) => line.tokens.map((token) => token.value).join(''))
      .join('\n')
    return reconstructed === code ? parsed : null
  } catch {
    return null
  }
}
