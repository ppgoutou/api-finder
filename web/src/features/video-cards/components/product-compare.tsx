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
import { useTranslation } from 'react-i18next'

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

/** How the two products differ, for someone deciding which one to pay for. */
export function ProductCompare(props: { pool: readonly VideoCardPoolItem[] }) {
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
  const rows = [
    {
      label: t('What pays'),
      standard: t('Balance'),
      cards: t('Video cards, never balance'),
    },
    {
      label: t('What it costs'),
      standard: t('By usage, at the price shown on the page'),
      cards: perVideo,
    },
    {
      label: t('Which models'),
      standard: t('Video, image and chat models, the full range'),
      cards: t('Picked video models, which change'),
    },
    {
      label: t('Good for'),
      standard: t('Regular use, and keeping to one model'),
      cards: t('Trying models out and short videos'),
    },
    {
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
            <TableHead className='w-1/5 px-4'>
              <span className='sr-only'>{t('Compare')}</span>
            </TableHead>
            <TableHead className='px-4 py-3.5 text-white'>
              {t('Standard models')}
            </TableHead>
            <TableHead className='bg-vip/30 px-4 py-3.5 text-white'>
              {t('Fun video cards')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.label} className='border-white/10'>
              <TableHead scope='row' className='px-4 py-3.5 text-white'>
                {row.label}
              </TableHead>
              <TableCell className='px-4 py-3.5 whitespace-normal text-white/75'>
                {row.standard}
              </TableCell>
              <TableCell className='bg-vip/15 px-4 py-3.5 whitespace-normal text-white'>
                {row.cards}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
