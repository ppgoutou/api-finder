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
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { STUDIO_BALANCE_QUERY_KEY } from '@/features/video-studio/constants'
import { useStudioBalance } from '@/features/video-studio/hooks/use-studio-balance'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { QuickTopupDialog } from '@/features/wallet/components/quick-topup-dialog'
import { getCurrencyDisplay } from '@/lib/currency'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { exchangeVideoCards, type VideoCardPack } from '../api'
import { useVideoCards } from '../hooks/use-video-cards'

function PackTile(props: {
  pack: VideoCardPack
  validDays: number
  /** What the wallet lacks for the pack, in quota; 0 when it pays for it. */
  shortQuota: number
  onExchange: () => void
  onTopUp: () => void
}) {
  const { t } = useTranslation()
  const { pack } = props
  const short = props.shortQuota > 0
  return (
    <div
      className={cn(
        'bg-card rounded-card flex flex-col gap-3 border p-4',
        pack.recommended && 'border-brand border-2'
      )}
    >
      <div className='flex items-center justify-between gap-2'>
        <p className='text-heading-3 tabular-nums'>
          {t('{{count}} cards', { count: pack.cards })}
        </p>
        {pack.recommended && <Badge>{t('Recommended')}</Badge>}
      </div>
      <p className='text-muted-foreground text-body-sm'>
        {t('{{price}} per card · valid for {{days}} days', {
          price: formatWorkCost(pack.quota / pack.cards),
          days: props.validDays,
        })}
      </p>
      {short && (
        <p className='text-destructive text-body-sm'>
          {t('{{price}} for the pack, your balance is {{amount}} short', {
            price: formatWorkCost(pack.quota),
            amount: formatWorkCost(props.shortQuota),
          })}
        </p>
      )}
      <Button
        className='mt-auto'
        variant={pack.recommended ? 'default' : 'outline'}
        onClick={short ? props.onTopUp : props.onExchange}
      >
        {short
          ? t('Top up')
          : t('Exchange for {{price}}', { price: formatWorkCost(pack.quota) })}
      </Button>
    </div>
  )
}

/**
 * The packs on offer, exchanged with wallet balance after a confirmation. A
 * pack the wallet cannot pay for leads to a top-up instead.
 */
export function VideoCardPacks(props: {
  className?: string
  /** Where a top-up started here comes back to. */
  returnPage?: 'wallet' | 'studio'
  onExchanged?: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const cards = useVideoCards()
  const balance = useStudioBalance(null)
  const [pending, setPending] = useState<VideoCardPack | null>(null)
  const [exchanging, setExchanging] = useState(false)
  const [topupFor, setTopupFor] = useState<VideoCardPack | null>(null)
  // An unknown balance blocks nothing: the server checks it again.
  const shortQuotaOf = (pack: VideoCardPack) =>
    balance.quota === null ? 0 : Math.max(0, pack.quota - balance.quota)

  const exchange = async () => {
    if (!pending) return
    setExchanging(true)
    try {
      const response = await exchangeVideoCards(pending.cards, pending.quota)
      if (!response.success) {
        toast.error(t(response.message || 'Exchange failed'))
        return
      }
      toast.success(
        t('{{count}} video cards added to your account', {
          count: pending.cards,
        })
      )
      setPending(null)
      props.onExchanged?.()
    } catch (error) {
      toast.error(getServerErrorMessage(error, t('Exchange failed')))
    } finally {
      setExchanging(false)
      cards.refresh()
      void queryClient.invalidateQueries({ queryKey: STUDIO_BALANCE_QUERY_KEY })
    }
  }

  return (
    <>
      <div className={cn('grid gap-3', props.className)}>
        {cards.packs.map((pack) => (
          <PackTile
            key={pack.cards}
            pack={pack}
            validDays={cards.purchaseValidDays}
            shortQuota={shortQuotaOf(pack)}
            onExchange={() => setPending(pack)}
            onTopUp={() => setTopupFor(pack)}
          />
        ))}
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={t('Exchange balance for video cards')}
        desc={
          pending
            ? t(
                '{{price}} will be taken from your wallet balance for {{count}} video cards, valid for {{days}} days. Cards cannot be turned back into balance.',
                {
                  price: formatWorkCost(pending.quota),
                  count: pending.cards,
                  days: cards.purchaseValidDays,
                }
              )
            : ''
        }
        confirmText={t('Exchange')}
        handleConfirm={exchange}
        isLoading={exchanging}
      />
      {topupFor && (
        <QuickTopupDialog
          open
          onOpenChange={(open) => {
            if (!open) setTopupFor(null)
          }}
          shortfallUSD={
            shortQuotaOf(topupFor) / getCurrencyDisplay().config.quotaPerUnit
          }
          returnPage={props.returnPage ?? 'wallet'}
        />
      )}
    </>
  )
}
