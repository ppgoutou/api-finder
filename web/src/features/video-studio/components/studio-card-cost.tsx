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

/**
 * What a pool model's request costs an account in the video card pool: the
 * cards it takes, leading to the card page. An account that holds too few
 * reads how many it has right under the cost, since that is why the button
 * beside it gets cards instead of generating; otherwise the count shows on
 * hover and is read out, as the product tile above already says it.
 */
export function StudioCardCost(props: { cards: number; held: number }) {
  const { t } = useTranslation()
  const short = props.cards > props.held
  const held = short
    ? t('You have {{count}}, get more cards', { count: props.held })
    : t('You have {{held}}, {{left}} left after this', {
        held: props.held,
        left: props.held - props.cards,
      })
  return (
    <Link
      to={short ? '/wallet' : '/video-cards'}
      search={short ? { buy: 'cards' } : undefined}
      title={held}
      className='focus-visible:ring-ring/50 flex flex-col items-end gap-0.5 rounded-md px-1 outline-none focus-visible:ring-3'
    >
      <span className='flex items-center gap-2'>
        <CardGlyph className='h-5 w-[30px]' />
        <span
          aria-hidden
          className='text-foreground text-xl font-semibold tabular-nums'
        >
          {props.cards}
        </span>
        <span className='sr-only'>
          {t('Takes')} {t('{{count}} video cards', { count: props.cards })}.
          {!short && ` ${held}`}
        </span>
      </span>
      {short && (
        <span className='text-destructive text-xs font-medium whitespace-nowrap'>
          {t('You have {{count}} cards', { count: props.held })}
        </span>
      )}
    </Link>
  )
}
