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

import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth-store'

import { useVideoCards } from '../hooks/use-video-cards'
import { CardGlyph } from './card-glyph'

/**
 * The video cards held, in the header, leading to the card plaza. Renders
 * nothing for an account outside the card pool or a visitor.
 */
export function VideoCardHeaderChip(props: {
  className?: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const signedIn = useAuthStore((state) => state.auth.user !== null)
  if (!cards.open || !signedIn) return null

  return (
    <Button
      variant='outline'
      size={props.compact ? 'xs' : 'sm'}
      className={props.className}
      nativeButton={false}
      render={<Link to='/video-cards' />}
      aria-label={t('{{count}} video cards, open the card plaza', {
        count: cards.cards,
      })}
    >
      <CardGlyph bright className='h-3.5 w-5' />
      <span className='tabular-nums'>{cards.cards}</span>
    </Button>
  )
}
