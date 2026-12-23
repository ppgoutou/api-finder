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
import { useTranslation } from 'react-i18next'

import { CardGlyph } from '@/features/video-cards/components/card-glyph'
import { cn } from '@/lib/utils'

/**
 * What a pool model's request costs an account in the video card pool: the
 * cards it takes and how many the account holds, leading to the card plaza.
 */
export function StudioCardCost(props: { cards: number; held: number }) {
  const { t } = useTranslation()
  const short = props.cards > props.held
  return (
    <div className='flex flex-col items-end gap-1'>
      <span className='flex items-center gap-1.5'>
        <span className='text-muted-foreground text-xs'>{t('Takes')}</span>
        <CardGlyph className='h-4 w-6' />
        <span className='text-foreground text-base font-semibold tabular-nums'>
          {t('{{count}} video cards', { count: props.cards })}
        </span>
      </span>
      <Link
        to='/video-cards'
        className={cn(
          'text-xs underline-offset-2 hover:underline',
          short ? 'text-destructive font-medium' : 'text-muted-foreground'
        )}
      >
        {short
          ? t('You have {{count}}, get more cards', { count: props.held })
          : t('You have {{held}}, {{left}} left after this', {
              held: props.held,
              left: props.held - props.cards,
            })}
      </Link>
    </div>
  )
}
