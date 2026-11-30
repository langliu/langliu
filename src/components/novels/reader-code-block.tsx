import { lazy, Suspense, useMemo } from 'react'

import { cn } from '~/lib/utils'

import { prepareReaderCode } from './reader-code-source'

import styles from './reader-code-block.module.css'

const HighlightedCode = lazy(() => import('./highlighted-code'))
const highlightLimit = 20_000

export function ReaderCodeBlock({
  code: rawCode,
  language: declaredLanguage,
  dark,
}: {
  code: string
  language: string
  dark: boolean
}) {
  const { code, language } = useMemo(
    () => prepareReaderCode(rawCode, declaredLanguage),
    [rawCode, declaredLanguage],
  )
  return (
    <pre
      className={cn(
        styles.block,
        dark && styles.dark,
        'overflow-x-auto rounded-lg border border-current/15 bg-current/[0.04] p-4 text-left font-mono text-[0.8em] leading-relaxed tracking-normal whitespace-pre',
      )}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- allow keyboard scrolling of long lines
      tabIndex={0}
      aria-label={language ? `代码块：${language}` : '代码块'}
    >
      <code>
        {language && code.length <= highlightLimit ? (
          <Suspense fallback={code}>
            <HighlightedCode code={code} language={language} />
          </Suspense>
        ) : (
          code
        )}
      </code>
    </pre>
  )
}
