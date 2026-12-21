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
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import { trackEvent } from '@/lib/analytics'

interface ClosingCtaProps {
  isAuthenticated?: boolean
}

/**
 * The last call to action before the footer: sign up (or, signed in, open
 * AI Studio) and the pricing table.
 */
export function ClosingCta(props: ClosingCtaProps) {
  const { t } = useTranslation()
  const giftOpen = useStatus().status?.welcome_gift_open === true
  const startTarget = props.isAuthenticated ? '/video-studio' : '/sign-up'
  // Guests sign up first and are then sent on to the page.
  const startSearch = props.isAuthenticated ? {} : { redirect: '/video-studio' }

  let label = t('Sign up free and start creating')
  if (giftOpen) label = t('Sign up and open your welcome gift')
  if (props.isAuthenticated) label = t('Open AI Studio')

  return (
    <section className='relative z-10 px-6 py-16 md:py-24'>
      <div className='mx-auto max-w-2xl text-center'>
        <h2 className='cinema-reveal text-heading-2'>
          {t('Make your first video today')}
        </h2>
        <p className='text-muted-foreground mt-3'>
          {t(
            'Pay by the second with no subscription, and failed tasks are refunded automatically.'
          )}
        </p>
        <div className='mt-7 flex flex-wrap items-center justify-center gap-3'>
          <Button
            className='group'
            render={
              <Link
                to={startTarget}
                search={startSearch}
                onClick={() =>
                  trackEvent('home_cta_click', {
                    placement: 'closing',
                    signed_in: !!props.isAuthenticated,
                  })
                }
              />
            }
          >
            {label}
            <ArrowRight
              className='ml-1 size-4 transition-transform duration-200 group-hover:translate-x-0.5'
              aria-hidden
            />
          </Button>
          <Button variant='outline' render={<a href='#pricing' />}>
            {t('View Pricing')}
          </Button>
        </div>
      </div>
    </section>
  )
}
