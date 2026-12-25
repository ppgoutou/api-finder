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
import { Link } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

import type { TopNavLink } from '../types'
import { NavTag } from './nav-group'

interface TopNavProps {
  links: TopNavLink[]
  className?: string
  /** The space between the links. */
  gapClassName?: string
  linkClassName?: string
  onLinkClick?: (event: MouseEvent<HTMLAnchorElement>, link: TopNavLink) => void
}

/**
 * The links of a header on wide screens. Links that do not fit, such as in a
 * language with long words, move into a "More" menu.
 */
export function TopNav(props: TopNavProps) {
  const { t } = useTranslation()
  const rowRef = useRef<HTMLDivElement>(null)
  const [fitting, setFitting] = useState(props.links.length)

  // The row is one line high and wraps, so a link that does not fit lands on a
  // hidden second line and the row still asks for the width of all links.
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const measure = () => {
      const items = [...row.children] as HTMLElement[]
      const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0
      const allLinks = items.reduce(
        (width, item) => width + item.getBoundingClientRect().width + gap,
        -gap
      )
      // The menu button takes room of its own, so ask whether the links would
      // fit without it before looking at how they wrap beside it.
      const room = row.parentElement?.getBoundingClientRect().width ?? 0
      const wrapped =
        allLinks <= room
          ? -1
          : items.findIndex(
              (item) =>
                item.offsetTop !== items[0].offsetTop ||
                item.offsetWidth > row.clientWidth
            )
      setFitting(wrapped === -1 ? items.length : wrapped)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    for (const item of row.children) observer.observe(item)
    return () => observer.disconnect()
  }, [props.links])

  const more = props.links.slice(fitting)

  const renderLink = (link: TopNavLink, className: string) => {
    const content = (
      <>
        {t(link.title)}
        {link.badge && <NavTag tone={link.badgeTone}>{link.badge}</NavTag>}
      </>
    )
    const shared = {
      title: t(link.title),
      onClick: (event: MouseEvent<HTMLAnchorElement>) =>
        props.onLinkClick?.(event, link),
      className: cn(
        className,
        !link.isActive && 'text-muted-foreground',
        link.disabled && 'pointer-events-none opacity-50'
      ),
    }
    if (link.external) {
      return (
        <a
          key={`${link.title}:${link.href}`}
          href={link.href}
          target='_blank'
          rel='noopener noreferrer'
          aria-disabled={link.disabled}
          tabIndex={link.disabled ? -1 : undefined}
          {...shared}
        >
          {content}
        </a>
      )
    }
    return (
      <Link
        key={`${link.title}:${link.href}`}
        to={link.href}
        disabled={link.disabled}
        {...shared}
      >
        {content}
      </Link>
    )
  }

  return (
    <nav className={cn('flex min-w-0 items-center', props.className)}>
      <div
        ref={rowRef}
        className={cn(
          'flex h-8 min-w-0 flex-wrap content-start justify-end',
          props.gapClassName
        )}
      >
        {props.links.map((link, index) =>
          renderLink(
            link,
            cn(
              'hover:text-foreground inline-flex h-8 shrink-0 items-center gap-1.5 text-sm font-medium whitespace-nowrap transition-colors',
              props.linkClassName,
              index >= fitting && 'invisible'
            )
          )
        )}
      </div>
      {more.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                size='sm'
                variant='ghost'
                className='text-muted-foreground ms-1 shrink-0'
              />
            }
          >
            {t('More')}
            <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='w-auto min-w-40'>
            {more.map((link) => (
              <DropdownMenuItem
                key={`${link.title}:${link.href}`}
                disabled={link.disabled}
                render={renderLink(link, 'whitespace-nowrap')}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  )
}
