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
import { Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useStudioBalance } from '@/features/video-studio/hooks/use-studio-balance'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { useStudioPricer } from '@/features/video-studio/hooks/use-studio-price'
import { useVideoSubmit } from '@/features/video-studio/hooks/use-video-submit'
import {
  buildVideoRequest,
  findStudioModel,
  fitDraftToModel,
  validateDraft,
} from '@/features/video-studio/lib/draft'
import { QuickTopupDialog } from '@/features/wallet/components/quick-topup-dialog'
import { trackEvent } from '@/lib/analytics'
import { formatQuotaWithCurrency, getCurrencyDisplay } from '@/lib/currency'

import { WELCOME_GIFT_QUERY_KEY } from '../api'
import { useFirstVideoOffer } from '../hooks/use-first-video-offer'
import { firstVideoDraft } from '../lib/first-video'

type FirstVideoCardProps = {
  /** Called once the sample is submitted and its card shows in My works. */
  onSubmitted?: () => void
}

/**
 * The creation page's sample first video for someone never charged: its
 * price and what the balance buys, one tap to make it, or a top-up in place
 * when the balance is short. It can also go into the composer to be changed.
 */
export function FirstVideoCard(props: FirstVideoCardProps) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const offer = useFirstVideoOffer()
  const models = useStudioModels()
  const priceOf = useStudioPricer()
  const videoSubmit = useVideoSubmit()
  const [topupOpen, setTopupOpen] = useState(false)
  const draft = fitDraftToModel(
    firstVideoDraft(i18n.resolvedLanguage || i18n.language),
    models
  )
  const model = findStudioModel(models, draft.model)
  const price = priceOf(draft)
  const balance = useStudioBalance(price?.costUSD ?? null)
  if (!offer.pending) return null

  const insufficient = balance.shortfallUSD !== null
  // A sample that cannot go as it is goes into the composer instead.
  const ready =
    !!model && !model.unavailable && !validateDraft(draft, model) && !!price

  let balanceNote: string | null = null
  if (price && balance.quota !== null) {
    const balanceLabel = formatQuotaWithCurrency(balance.quota, {
      digitsLarge: 2,
      digitsSmall: 2,
      abbreviate: false,
    })
    const balanceUSD = balance.quota / getCurrencyDisplay().config.quotaPerUnit
    balanceNote = insufficient
      ? t('Your balance is {{balance}}. Top up to make it.', {
          balance: balanceLabel,
        })
      : t('Your balance {{balance}} makes about {{count}} of these', {
          balance: balanceLabel,
          count: Math.floor(balanceUSD / price.costUSD),
        })
  }

  const generate = async () => {
    if (!ready) {
      offer.edit('studio')
      return
    }
    if (insufficient) {
      trackEvent('first_video_topup', { placement: 'studio' })
      setTopupOpen(true)
      return
    }
    trackEvent('first_video_generate', { placement: 'studio' })
    const created = await videoSubmit.submit(
      buildVideoRequest(draft),
      1,
      props.onSubmitted
    )
    if (created === 0) return
    offer.close()
    void queryClient.invalidateQueries({ queryKey: WELCOME_GIFT_QUERY_KEY })
  }

  let action = t('Make this sample')
  if (ready && insufficient) {
    action = t('Top up and make this')
  } else if (ready && price) {
    action = t('Make this sample · {{price}}', { price: price.label })
  }

  return (
    <section
      aria-label={t('Your first video')}
      className='bg-primary/5 border-primary/30 rounded-card flex w-full max-w-5xl items-start gap-3 border p-4'
    >
      <Sparkles className='text-primary mt-0.5 size-4 shrink-0' aria-hidden />
      <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
        <p className='font-medium'>{t('Make a sample video first')}</p>
        <p className='text-muted-foreground line-clamp-2 text-sm'>
          {draft.prompt}
        </p>
        <p className='text-muted-foreground text-xs'>
          {[
            model?.label ?? model?.name ?? draft.model,
            draft.resolution.toUpperCase(),
            t('{{seconds}}s', { seconds: draft.seconds }),
            draft.ratio,
          ].join(' · ')}
        </p>
        <div className='mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2'>
          <Button
            onClick={() => void generate()}
            disabled={videoSubmit.submitting}
          >
            {videoSubmit.submitting && <Spinner className='size-4' />}
            {action}
          </Button>
          <Button variant='outline' onClick={() => offer.edit('studio')}>
            {t('Edit it first')}
          </Button>
          {balanceNote && (
            <span
              className={
                insufficient
                  ? 'text-warning text-sm'
                  : 'text-muted-foreground text-sm'
              }
            >
              {balanceNote}
            </span>
          )}
        </div>
      </div>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label={t('Not now')}
        onClick={offer.close}
      >
        <X aria-hidden />
      </Button>
      {topupOpen && (
        <QuickTopupDialog
          open
          onOpenChange={setTopupOpen}
          shortfallUSD={balance.shortfallUSD}
          returnPage='studio'
        />
      )}
    </section>
  )
}
