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

import { useFirstVideoOffer } from '../hooks/use-first-video-offer'

/**
 * Reminds a user who has not made anything yet, in the corner of any page but
 * the creation page, that a sample first video is waiting there.
 */
export function FirstVideoOffer() {
  const { t } = useTranslation()
  const offer = useFirstVideoOffer()
  if (!offer.pending) return null

  return (
    <section
      aria-label={t('Your first video')}
      className='bg-popover text-popover-foreground rounded-card fixed right-4 bottom-4 z-40 flex w-[min(24rem,calc(100vw-2rem))] flex-wrap items-center gap-x-4 gap-y-2 border px-4 py-3 shadow-lg sm:right-6 sm:bottom-6'
    >
      <Sparkles className='text-primary size-4 shrink-0' aria-hidden />
      <div className='min-w-0 flex-1 basis-52 text-sm'>
        <p className='font-medium'>{t('Make a sample video first')}</p>
        <p className='text-muted-foreground'>
          {t('A sample is ready on the creation page, with its price shown.')}
        </p>
      </div>
      <div className='flex gap-2'>
        <Button size='sm' onClick={() => offer.visit('reminder')}>
          {t('Make my first video')}
        </Button>
        <Button variant='ghost' size='sm' onClick={offer.close}>
          {t('Not now')}
        </Button>
      </div>
    </section>
  )
}
