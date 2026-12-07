import { Fragment, useMemo } from 'react'

import { parseHighlightedCode } from '~/lib/code-highlight'

export default function HighlightedCode({ code, language }: { code: string; language: string }) {
  const lines = useMemo(() => parseHighlightedCode(code, language), [code, language])

  if (!lines) return code
  return lines.map(({ tokens }, index) => (
    <Fragment key={index}>
      {index > 0 ? '\n' : null}
      {tokens.map(({ type, value }, tokenIndex) =>
        type === 'space' ? (
          value
        ) : (
          <span key={tokenIndex} className={`sh__${type}`}>
            {value}
          </span>
        ),
      )}
    </Fragment>
  ))
}
