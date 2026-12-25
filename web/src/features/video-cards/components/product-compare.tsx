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
import {
  Boxes,
  CalendarClock,
  Coins,
  KeyRound,
  type LucideIcon,
  PackagePlus,
  Repeat,
  Target,
  Undo2,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import type { VideoCardPoolItem } from '../api'
import { poolCardRange } from '../lib/products'

interface ProductCompareProps {
  pool: readonly VideoCardPoolItem[]
  /** How many days a purchased card lasts. */
  validDays: number
  /** Whether packs are on sale, so the table can send people to them. */
  canBuy: boolean
}

/** How the two products differ, for someone deciding which one to pay for. */
export function ProductCompare(props: ProductCompareProps) {
  const { t } = useTranslation()
  const range = poolCardRange(props.pool)
  let perVideo = t('By resolution, the same for any length')
  if (range && range.min < range.max) {
    perVideo = t(
      '{{min}}–{{max}} cards by resolution, the same for any length',
      range
    )
  } else if (range) {
    perVideo = t('{{count}} per video, the same for any length', {
      count: range.min,
    })
  }
  const rows: {
    icon: LucideIcon
    label: string
    standard: string
    cards: string
  }[] = [
    {
      icon: Wallet,
      label: t('What pays'),
      standard: t('Balance'),
      cards: t('Video cards, never balance'),
    },
    {
      icon: Coins,
      label: t('What it costs'),
      standard: t('By usage, at the price shown on the page'),
      cards: perVideo,
    },
    {
      icon: Boxes,
      label: t('Which models'),
      standard: t('Video, image and chat models, the full range'),
      cards: t('Picked video models, which change'),
    },
    {
      icon: Target,
      label: t('Good for'),
      standard: t('Regular use, and keeping to one model'),
      cards: t('Trying models out and short videos'),
    },
    {
      icon: Undo2,
      label: t('When a video fails'),
      standard: t('The charge goes back to your balance'),
      cards: t('The cards come back and keep their valid-until date'),
    },
    {
      icon: CalendarClock,
      label: t('How long it lasts'),
      standard: t('Balance does not expire'),
      cards: t(
        '{{days}} days from purchase; gifted cards have their own date',
        {
          days: props.validDays,
        }
      ),
    },
    {
      icon: KeyRound,
      label: t('Through the API'),
      standard: t('Yes, with your API key'),
      cards: t('Yes, except cards marked as site only'),
    },
    {
      icon: Repeat,
      label: t('Switching between the two'),
      standard: t('Balance cannot buy video cards'),
      cards: t('Cards cannot be turned into balance or refunded'),
    },
    {
      icon: PackagePlus,
      label: t('When it runs out'),
      standard: t('Top up your balance'),
      cards: t('Buy another pack of cards'),
    },
  ]
  return (
    <div className='rounded-card overflow-x-auto border border-white/15'>
      <Table className='min-w-xl'>
        <TableHeader>
          <TableRow className='border-white/15'>
            <TableHead className='w-1/5 px-4 sm:px-6'>
              <span className='sr-only'>{t('Compare')}</span>
            </TableHead>
            <TableHead className='h-auto px-4 py-4 whitespace-normal sm:px-6'>
              <span className='text-body block font-semibold text-white'>
                {t('Model Square')}
              </span>
              <span className='text-body-sm block font-normal text-white/70'>
                {t('Paid from your balance, by usage')}
              </span>
            </TableHead>
            <TableHead className='bg-vip/30 h-auto px-4 py-4 whitespace-normal sm:px-6'>
              <span className='text-body block font-semibold text-white'>
                {t('Fun video cards')}
              </span>
              <span className='text-body-sm block font-normal text-white/80'>
                {range
                  ? t('Paid with video cards, from {{count}} per video', {
                      count: range.min,
                    })
                  : t('Paid with video cards')}
              </span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.label} className='border-white/10'>
              <TableHead scope='row' className='px-4 py-3.5 text-white sm:px-6'>
                <span className='flex items-center gap-2.5'>
                  <row.icon
                    className='size-4 shrink-0 text-white/65 max-sm:hidden'
                    aria-hidden
                  />
                  {row.label}
                </span>
              </TableHead>
              <TableCell className='px-4 py-3.5 whitespace-normal text-white/75 sm:px-6'>
                {row.standard}
              </TableCell>
              <TableCell className='bg-vip/15 px-4 py-3.5 whitespace-normal text-white sm:px-6'>
                {row.cards}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className='border-white/10 hover:bg-transparent'>
            <TableCell className='px-4 sm:px-6' />
            <TableCell className='px-4 py-4 sm:px-6'>
              <Button
                variant='outline'
                className='rounded-control font-semibold'
                nativeButton={false}
                render={<Link to='/pricing' />}
              >
                {t('Open Model Square')}
              </Button>
            </TableCell>
            <TableCell className='bg-vip/15 px-4 py-4 sm:px-6'>
              {props.canBuy && (
                <Button
                  className='text-night rounded-control bg-white font-semibold hover:bg-white/90'
                  nativeButton={false}
                  render={<Link to='/wallet' search={{ buy: 'cards' }} />}
                >
                  {t('Get video cards')}
                </Button>
              )}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}
