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
import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { VideoCardShortfallDialog } from '@/features/video-cards/components/video-card-shortfall-dialog'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { QuickTopupDialog } from '@/features/wallet/components/quick-topup-dialog'
import { trackEvent } from '@/lib/analytics'
import { getCurrencyDisplay } from '@/lib/currency'

import { useRecentTasks, useUnixNow } from '../hooks/use-expiring-works'
import { useStudioBalance } from '../hooks/use-studio-balance'
import {
  dismissNextOrder,
  nextOrderTask,
  readDismissedNextOrder,
} from '../lib/next-order'
import { formatWorkCost } from '../lib/work-cost'

/**
 * After a work is done, offers a top-up, or more video cards when cards paid
 * for it, when what is left cannot pay for another one like it: most users who stop paying stop right there.
 */
export function NextOrderOffer() {
  const { t } = useTranslation()
  const now = useUnixNow()
  const { tasks } = useRecentTasks()
  const [dismissed, setDismissed] = useState(readDismissedNextOrder)
  const [topupOpen, setTopupOpen] = useState(false)
  // Read the wallet first; the cost is only known once a work is picked.
  const wallet = useStudioBalance(null)
  const videoCards = useVideoCards()
  const task = nextOrderTask(
    tasks,
    {
      quota: wallet.quota,
      cards: videoCards.open ? videoCards.cards : null,
    },
    dismissed,
    now
  )
  const quotaPerUnit = getCurrencyDisplay().config.quotaPerUnit
  const shortfallUSD =
    task && wallet.quota !== null
      ? (task.quota - wallet.quota) / quotaPerUnit
      : null
  const taskId = task?.task_id

  useEffect(() => {
    if (taskId) trackEvent('next_order_offer_shown')
  }, [taskId])

  if (!task) return null
  const close = () => {
    dismissNextOrder(task.task_id)
    setDismissed(task.task_id)
  }
  const cards = task.video_cards
  return (
    <div className='bg-primary/5 border-primary/20 rounded-card flex flex-wrap items-center gap-x-4 gap-y-2 border px-4 py-3'>
      <Sparkles className='text-primary size-4 shrink-0' aria-hidden />
      <div className='min-w-0 flex-1 basis-60 text-sm'>
        <p className='font-medium'>{t('Like the result? Make the next one')}</p>
        <p className='text-muted-foreground'>
          {cards
            ? t('This takes {{count}} video cards and you have {{held}}.', {
                count: cards,
                held: videoCards.cards,
              })
            : t(
                'Another one like it costs about {{cost}}, and your balance is {{balance}}.',
                {
                  cost: formatWorkCost(task.quota),
                  balance: formatWorkCost(wallet.quota ?? 0),
                }
              )}
        </p>
      </div>
      <div className='flex gap-2'>
        <Button
          size='sm'
          onClick={() => {
            trackEvent('next_order_offer_click')
            setTopupOpen(true)
          }}
        >
          {cards ? t('Get video cards') : t('Top up and keep creating')}
        </Button>
        <Button variant='ghost' size='sm' onClick={close}>
          {t('Not now')}
        </Button>
      </div>
      {topupOpen && cards && (
        <VideoCardShortfallDialog
          needed={cards}
          onClose={() => setTopupOpen(false)}
          onExchanged={() => setTopupOpen(false)}
        />
      )}
      {topupOpen && !cards && (
        <QuickTopupDialog
          open
          onOpenChange={setTopupOpen}
          shortfallUSD={shortfallUSD}
          returnPage='studio'
        />
      )}
    </div>
  )
}
