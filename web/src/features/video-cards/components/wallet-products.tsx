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
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useVideoCards } from '../hooks/use-video-cards'
import { formatCardDate, nextExpiringBatch } from '../lib/cards'
import { officialModelName } from '../lib/model-card-art'
import { CardGlyph } from './card-glyph'

/** One line saying what a payment method does or does not pay for. */
function Coverage(props: { covers: boolean; text: string }) {
  const Icon = props.covers ? Check : X
  return (
    <li className='flex items-start gap-2'>
      <Icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          props.covers ? 'text-success' : 'text-muted-foreground'
        )}
        aria-hidden
      />
      <span className={cn(!props.covers && 'text-muted-foreground')}>
        {props.text}
      </span>
    </li>
  )
}

interface WalletProductsProps {
  quota?: number
  /** Opens the online top-up; left out while every gateway is off. */
  onTopUp?: () => void
  onRedeem: () => void
}

/**
 * The balance and the video cards side by side, each saying which product it
 * pays for. Renders nothing for an account outside the card pool.
 */
export function WalletProducts(props: WalletProductsProps) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const studioModels = useStudioModels()
  if (!cards.open) return null

  const expiring = nextExpiringBatch(cards.batches)
  // Two lines of one model, such as a fast one, share its official name.
  const names = new Set(
    cards.pool.map((item) =>
      officialModelName(
        studioModels.find((model) => model.name === item.model)?.label ??
          item.model
      )
    )
  )

  return (
    <div className='grid gap-4 md:grid-cols-2'>
      <section
        aria-labelledby='wallet-balance'
        className='bg-card rounded-panel flex flex-col gap-4 border p-5 sm:p-6'
      >
        <div>
          <h2
            id='wallet-balance'
            className='text-muted-foreground text-body-sm'
          >
            {t('Balance')}
          </h2>
          <p className='text-heading-1 font-display tabular-nums'>
            {formatQuota(props.quota ?? 0)}
          </p>
        </div>
        <ul className='text-body-sm flex flex-col gap-1.5'>
          <Coverage
            covers
            text={t('Standard models: video, image and chat')}
          />
          <Coverage
            covers={false}
            text={t('Does not pay for fun video card models')}
          />
        </ul>
        <div className='mt-auto flex flex-wrap gap-2.5'>
          {props.onTopUp && (
            <Button size='lg' onClick={props.onTopUp}>
              {t('Top up online')}
            </Button>
          )}
          <Button size='lg' variant='outline' onClick={props.onRedeem}>
            {t('Top up with a code')}
          </Button>
        </div>
      </section>

      <section
        aria-labelledby='wallet-video-cards'
        className='dark night-surface holo-edge holo-glow rounded-panel text-foreground flex flex-col gap-4 p-5 sm:p-6'
      >
        <div>
          <h2
            id='wallet-video-cards'
            className='text-muted-foreground text-body-sm flex items-center gap-2'
          >
            <CardGlyph className='h-4 w-6' />
            {t('Fun video cards')}
          </h2>
          <p className='text-heading-1 font-display tabular-nums'>
            {t('{{count}} cards', { count: cards.cards })}
          </p>
          {expiring && (
            <p className='text-muted-foreground text-body-sm'>
              {t('{{count}} of them expire on {{date}}', {
                count: expiring.remaining,
                date: formatCardDate(expiring.expires_at),
              })}
            </p>
          )}
        </div>
        <ul className='text-body-sm flex flex-col gap-1.5'>
          {names.size > 0 && (
            <Coverage
              covers
              text={t('Fun video card models: {{models}}', {
                models: [...names].join(' · '),
              })}
            />
          )}
          <Coverage
            covers={false}
            text={t(
              'Does not pay for standard models and cannot be turned into balance'
            )}
          />
        </ul>
        <div className='mt-auto flex flex-wrap gap-2.5'>
          <Button
            size='lg'
            className='text-night bg-white font-semibold hover:bg-white/90'
            nativeButton={false}
            render={<Link to='/video-cards' hash='video-card-packs' />}
          >
            {t('Get video cards')}
          </Button>
          <Button
            size='lg'
            variant='outline'
            nativeButton={false}
            render={
              <Link
                to='/video-studio'
                search={{ model: cards.pool[0]?.model }}
              />
            }
          >
            {t('Make a video')}
          </Button>
        </div>
      </section>
    </div>
  )
}
