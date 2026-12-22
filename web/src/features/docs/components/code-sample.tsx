/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/* oxlint-disable react/no-array-index-key -- highlighted lines and tokens have no ids and never reorder: their position is their identity */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ThemedToken } from 'shiki'

import { CopyButton } from '@/components/copy-button'

import { detectCodeLanguage, highlightCode } from '../lib/highlight'

const LANGUAGE_NAMES = {
  bash: 'Shell',
  json: 'JSON',
  python: 'Python',
  javascript: 'JavaScript',
} as const

/** A dark code block with a label, its language and a copy button. */
export function CodeSample(props: { label: string; code: string }) {
  const { t } = useTranslation()
  const language = detectCodeLanguage(props.code)
  const [highlighted, setHighlighted] = useState<{
    code: string
    lines: ThemedToken[][]
  }>()

  useEffect(() => {
    if (!language) return
    let current = true
    highlightCode(props.code, language)
      .then((lines) => {
        if (current) setHighlighted({ code: props.code, lines })
      })
      // The sample stays readable as plain text when the highlighter
      // cannot load.
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [props.code, language])

  const lines = highlighted?.code === props.code ? highlighted.lines : undefined

  return (
    <figure className='rounded-control my-5 overflow-hidden border border-slate-800 bg-slate-900 text-slate-200'>
      <figcaption className='flex h-10 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/50 pr-1 pl-4'>
        <span className='text-body-sm truncate font-medium text-slate-300'>
          {props.label}
        </span>
        <span className='flex shrink-0 items-center gap-1.5'>
          {language && (
            <span className='text-caption text-slate-500'>
              {LANGUAGE_NAMES[language]}
            </span>
          )}
          <CopyButton
            value={props.code}
            className='size-8 text-slate-400 hover:bg-slate-800 hover:text-white'
            aria-label={t('Copy code')}
          />
        </span>
      </figcaption>
      <pre className='font-code text-body-sm overflow-x-auto px-4 py-3.5 leading-[1.7]'>
        <code>
          {lines
            ? lines.map((line, lineIndex) => (
                <span key={lineIndex}>
                  {lineIndex > 0 && '\n'}
                  {line.map((token, tokenIndex) => (
                    <span key={tokenIndex} style={{ color: token.color }}>
                      {token.content}
                    </span>
                  ))}
                </span>
              ))
            : props.code}
        </code>
      </pre>
    </figure>
  )
}
