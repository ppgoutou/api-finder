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
/* oxlint-disable react/no-array-index-key -- parsed Markdown tokens have no ids and never reorder: their position is their identity */
import { Info } from 'lucide-react'
import type { Token, Tokens } from 'marked'
import type { ReactNode } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

import type { DocProseEntry } from '../lib/outline'

/** `POST /v1/videos`: inline code that names an endpoint. */
const ENDPOINT = /^(GET|POST|PUT|PATCH|DELETE) (\/\S*)$/

const INLINE_CODE =
  'bg-muted/70 border-border/70 text-foreground font-code rounded-[0.375rem] border px-[0.35em] py-[0.1em] text-[0.86em] font-normal'

function InlineCode(props: { text: string }) {
  const endpoint = ENDPOINT.exec(props.text)
  if (!endpoint) {
    // A name stays on one line; only a long value may break, so a narrow
    // screen never scrolls sideways for it.
    return (
      <code
        className={cn(
          INLINE_CODE,
          props.text.length <= 40 && 'whitespace-nowrap'
        )}
      >
        {props.text}
      </code>
    )
  }
  return (
    <span className='whitespace-nowrap'>
      <span
        className={cn(
          'font-code rounded-[0.3rem] px-[0.4em] py-[0.15em] text-[0.78em] font-semibold tracking-wide',
          endpoint[1] === 'GET'
            ? 'bg-info/10 text-info'
            : 'bg-success/10 text-success'
        )}
      >
        {endpoint[1]}
      </span>{' '}
      <code className='text-foreground font-code text-[0.9em] font-medium'>
        {endpoint[2]}
      </code>
    </span>
  )
}

/** Text-level Markdown: emphasis, inline code, links. */
function Inline(props: { tokens: Token[] }): ReactNode {
  return props.tokens.map((token, index) => {
    if (token.type === 'strong') {
      return (
        <strong key={index} className='text-foreground font-semibold'>
          <Inline tokens={(token as Tokens.Strong).tokens} />
        </strong>
      )
    }
    if (token.type === 'em') {
      return (
        <em key={index}>
          <Inline tokens={(token as Tokens.Em).tokens} />
        </em>
      )
    }
    if (token.type === 'codespan') {
      return <InlineCode key={index} text={(token as Tokens.Codespan).text} />
    }
    if (token.type === 'br') return <br key={index} />
    if (token.type === 'link') {
      const link = token as Tokens.Link
      return (
        <a
          key={index}
          href={link.href}
          target='_blank'
          rel='noopener noreferrer'
          className='text-brand dark:text-brand-on-dark decoration-brand/30 hover:decoration-brand font-medium underline underline-offset-4 transition-colors'
        >
          <Inline tokens={link.tokens} />
        </a>
      )
    }
    const text = token as Tokens.Text
    if (text.tokens) return <Inline key={index} tokens={text.tokens} />
    return text.text
  })
}

function DocTable(props: { table: Tokens.Table }) {
  // A first column of names keeps to one line and to its own width, leaving
  // the rest of the table to the descriptions.
  const nameColumn = props.table.rows.every((row) => row[0].text.length <= 40)
  return (
    <div className='rounded-control border-border my-5 overflow-x-auto border'>
      <table
        className={cn(
          'text-body w-full border-collapse text-left',
          props.table.header.length > 2 && 'min-w-[38rem]'
        )}
      >
        <thead>
          <tr className='bg-muted/50 border-border border-b'>
            {props.table.header.map((cell, index) => (
              <th
                key={index}
                scope='col'
                className='text-muted-foreground text-body-sm px-4 py-2.5 font-medium whitespace-nowrap'
              >
                <Inline tokens={cell.tokens} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.table.rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className='border-border/70 border-b last:border-b-0'
            >
              {row.map((cell, index) => (
                <td
                  key={index}
                  className={cn(
                    'px-4 py-2.5 align-top',
                    index === 0 && nameColumn && 'w-px whitespace-nowrap',
                    // A word or two never folds onto a second line.
                    cell.text.length <= 24 && 'whitespace-nowrap'
                  )}
                >
                  <Inline tokens={cell.tokens} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Block-level Markdown: paragraphs, lists, tables, notes, subheadings. */
function Block(props: DocProseEntry): ReactNode {
  const token = props.token
  if (token.type === 'paragraph') {
    return (
      <p className='my-4'>
        <Inline tokens={(token as Tokens.Paragraph).tokens} />
      </p>
    )
  }
  if (token.type === 'heading') {
    return (
      <h3
        id={props.headingId}
        className='text-foreground mt-10 mb-3 scroll-mt-32 text-lg font-semibold tracking-tight lg:scroll-mt-24'
      >
        <Inline tokens={(token as Tokens.Heading).tokens} />
      </h3>
    )
  }
  if (token.type === 'list') {
    const list = token as Tokens.List
    const ListTag = list.ordered ? 'ol' : 'ul'
    return (
      <ListTag
        className={cn(
          'my-4 flex flex-col gap-2 pl-5',
          list.ordered
            ? 'marker:text-muted-foreground list-decimal marker:font-medium'
            : 'marker:text-muted-foreground/60 list-disc'
        )}
      >
        {list.items.map((item, index) => (
          <li key={index} className='pl-1'>
            {item.tokens.map((child, childIndex) => (
              <Block key={childIndex} token={child} />
            ))}
          </li>
        ))}
      </ListTag>
    )
  }
  if (token.type === 'table') {
    return <DocTable table={token as Tokens.Table} />
  }
  if (token.type === 'blockquote') {
    return (
      <Alert
        role='note'
        variant='info'
        className='rounded-control text-prose my-5 px-4 py-3'
      >
        <Info aria-hidden='true' className='translate-y-1' />
        <AlertDescription className='text-prose [&_p]:my-0'>
          {(token as Tokens.Blockquote).tokens.map((child, index) => (
            <Block key={index} token={child} />
          ))}
        </AlertDescription>
      </Alert>
    )
  }
  if (token.type === 'text') return <Inline tokens={[token]} />
  return null
}

/** A run of the docs' Markdown, set as reading text. */
export function DocProse(props: { entries: DocProseEntry[] }) {
  return (
    <div className='text-prose text-foreground/85 [overflow-wrap:anywhere] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0'>
      {props.entries.map((entry, index) => (
        <Block key={index} {...entry} />
      ))}
    </div>
  )
}
