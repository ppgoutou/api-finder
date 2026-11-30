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
import {
  DiscordIcon,
  Link01Icon,
  Mail01Icon,
  NewTwitterIcon,
  TelegramIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

import type { FooterIconService, FooterItem } from '@/lib/plain-text-content'

const SERVICE_ICONS: Record<FooterIconService, typeof Link01Icon> = {
  x: NewTwitterIcon,
  telegram: TelegramIcon,
  discord: DiscordIcon,
  email: Mail01Icon,
  link: Link01Icon,
}

function externalProps(href: string) {
  return href.startsWith('mailto:')
    ? {}
    : { target: '_blank', rel: 'noopener noreferrer' }
}

type FooterIconItem = Extract<FooterItem, { kind: 'icon' }>

/** The services listed in the admin footer text, as icon buttons. */
export function FooterIconLinks(props: { items: FooterIconItem[] }) {
  return (
    <div className='flex flex-wrap items-center gap-2'>
      {props.items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          {...externalProps(item.href)}
          title={item.label}
          aria-label={item.label}
          className='border-border text-muted-foreground hover:text-foreground hover:bg-accent hover:border-foreground/20 rounded-control inline-flex size-9 items-center justify-center border transition-colors'
        >
          <HugeiconsIcon
            icon={SERVICE_ICONS[item.service]}
            className='size-4'
            aria-hidden
          />
        </a>
      ))}
    </div>
  )
}
