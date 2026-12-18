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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import {
  type FirstVideoPlacement,
  useFirstVideoOffer,
} from '../hooks/use-first-video-offer'

type FirstVideoOfferProps = {
  /** A card in the corner of any page, or a strip inside the creation page. */
  placement: Exclude<FirstVideoPlacement, 'gift_box'>
}

/**
 * Reminds a user who drew the welcome gift but has not made anything yet that
 * a first video is one tap away.
 */
export function FirstVideoOffer(props: FirstVideoOfferProps) {
  const { t } = useTranslation()
  const offer = useFirstVideoOffer()
  if (!offer.pending) return null

  const floating = props.placement === 'reminder'
  return (
    <section
      aria-label={t('Your first video')}
      className={cn(
        'rounded-card flex flex-wrap items-center gap-x-4 gap-y-2 border px-4 py-3',
        floating
          ? 'bg-popover text-popover-foreground fixed right-4 bottom-4 z-40 w-[min(24rem,calc(100vw-2rem))] shadow-lg sm:right-6 sm:bottom-6'
          : 'bg-primary/5 border-primary/20 w-full max-w-5xl'
      )}
    >
      <Sparkles className='text-primary size-4 shrink-0' aria-hidden />
      <div className='min-w-0 flex-1 basis-52 text-sm'>
        <p className='font-medium'>{t('Your welcome gift is waiting')}</p>
        <p className='text-muted-foreground'>
          {t('We can fill in a first video for you. One tap to try it.')}
        </p>
      </div>
      <div className='flex gap-2'>
        <Button size='sm' onClick={() => offer.start(props.placement)}>
          {t('Make my first video')}
        </Button>
        <Button variant='ghost' size='sm' onClick={offer.close}>
          {t('Not now')}
        </Button>
      </div>
    </section>
  )
}
