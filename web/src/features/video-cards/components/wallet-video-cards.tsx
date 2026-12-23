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
import { Card } from '@/components/ui/card'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'

import { useVideoCards } from '../hooks/use-video-cards'
import { formatCardDate, nextExpiringBatch } from '../lib/cards'
import { VideoCard } from './video-card'

/**
 * The wallet's video card panel: the card, how many are held and when the
 * next ones run out. Renders nothing for an account outside the card pool.
 */
export function WalletVideoCards() {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const studioModels = useStudioModels()
  if (!cards.open) return null

  const expiring = nextExpiringBatch(cards.batches)
  const models = cards.pool.map((item) => {
    const studio = studioModels.find((model) => model.name === item.model)
    return {
      name: item.model,
      label: studio?.label ?? item.model,
      icon: studio?.icon,
    }
  })

  return (
    <Card className='grid items-center gap-5 p-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] sm:p-5'>
      <VideoCard
        count={cards.cards}
        expiresAt={expiring?.expires_at}
        models={models}
      />
      <div className='min-w-0'>
        <p className='text-muted-foreground text-body-sm'>{t('Video cards')}</p>
        <p className='text-heading-2 tabular-nums'>
          {t('{{count}} cards', { count: cards.cards })}
        </p>
        <p className='text-muted-foreground text-body-sm'>
          {expiring
            ? t('{{count}} of them expire on {{date}}', {
                count: expiring.remaining,
                date: formatCardDate(expiring.expires_at),
              })
            : t('One card makes one video with any model in the pool.')}
        </p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button
          variant='outline'
          nativeButton={false}
          render={<Link to='/video-cards' />}
        >
          {t('Open the card plaza')}
        </Button>
        <Button nativeButton={false} render={<Link to='/video-studio' />}>
          {t('Make a video')}
        </Button>
      </div>
    </Card>
  )
}
