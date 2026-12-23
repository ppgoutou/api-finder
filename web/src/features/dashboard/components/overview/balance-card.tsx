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
import { Ticket, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { useStartingVideoPrice } from '@/features/video-studio/hooks/use-starting-video-price'
import { useStudioBalance } from '@/features/video-studio/hooks/use-studio-balance'
import { useTypicalVideoCost } from '@/features/video-studio/hooks/use-typical-video-cost'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { getCurrencyDisplay } from '@/lib/currency'

/**
 * The balance with about how many videos it pays for, or, when it pays for
 * none, what the cheapest video costs. An account in the video card pool also
 * sees the cards it holds.
 */
export function BalanceCard() {
  const { t } = useTranslation()
  const balance = useStudioBalance(null)
  const video = useTypicalVideoCost()
  const starting = useStartingVideoPrice()
  const videoCards = useVideoCards()

  let videos: number | null = null
  if (balance.quota !== null && video) {
    const balanceUSD = balance.quota / getCurrencyDisplay().config.quotaPerUnit
    videos = Math.floor(balanceUSD / video.costUSD)
  }
  // Too little for one video: say what one costs, and make topping up the step.
  const empty = videos === 0

  return (
    <section
      aria-label={t('Balance')}
      className='bg-card rounded-card flex flex-col justify-between gap-3 border p-4 sm:p-5'
    >
      <div>
        <p className='text-muted-foreground text-sm'>{t('Balance')}</p>
        <p className='text-metric tabular-nums'>
          {balance.quota === null ? '-' : formatWorkCost(balance.quota)}
        </p>
        {videos !== null && videos > 0 && video && (
          <p className='text-muted-foreground text-sm'>
            {t('About {{count}} videos at {{resolution}}, {{seconds}}s', {
              count: videos,
              resolution: video.resolution,
              seconds: video.seconds,
            })}
          </p>
        )}
        {empty && starting && (
          <p className='text-sm'>
            {t('Videos from {{price}} each ({{resolution}}, {{seconds}}s)', {
              price: starting.label,
              resolution: starting.resolution,
              seconds: starting.seconds,
            })}
          </p>
        )}
        {videoCards.open && (
          <Link
            to='/video-cards'
            className='text-primary mt-2 inline-flex items-center gap-1.5 text-sm font-medium hover:underline'
          >
            <Ticket className='size-4' aria-hidden />
            {t('{{count}} video cards', { count: videoCards.cards })}
          </Link>
        )}
      </div>
      <Button
        variant={empty ? 'default' : 'outline'}
        size='lg'
        nativeButton={false}
        render={<Link to='/wallet' />}
      >
        <Wallet data-icon='inline-start' aria-hidden />
        {t('Top up')}
      </Button>
    </section>
  )
}
