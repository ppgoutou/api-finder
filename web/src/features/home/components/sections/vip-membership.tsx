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
import { CrownIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { buttonVariants } from '@/components/ui/button'
import {
  getVipSavingPercent,
  getVipUpgradeRule,
  useMembership,
} from '@/features/membership'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'

/** The home page's VIP banner: the saving, the benefits in a line and a link. */
export function VipMembership() {
  const { t } = useTranslation()
  const { data: info } = useMembership()
  if (!info?.enabled) return null
  const savingPercent = getVipSavingPercent(info)
  const rule = getVipUpgradeRule(info, t)

  let title = t('VIP members get more out of every second')
  if (savingPercent > 0) {
    title = t('VIP members save {{percent}}% on every model', {
      percent: savingPercent,
    })
  }

  // One banner: the saving, the headline benefits in a line, and the way in.
  // The full list of benefits is on the VIP page.
  return (
    <section
      id='vip'
      className='relative z-10 scroll-mt-20 px-6 py-10 md:py-14'
    >
      <div className='rounded-panel border-vip/30 from-vip/15 via-vip/5 to-vip/10 mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-4 border bg-gradient-to-br p-5 sm:px-7'>
        <HugeiconsIcon
          icon={CrownIcon}
          className='text-vip size-9 shrink-0'
          aria-hidden
        />
        <div className='min-w-64 flex-1'>
          <h2 className='text-xl font-bold tracking-tight'>{title}</h2>
          <p className='text-muted-foreground mt-1 text-sm'>
            {rule
              ? t(
                  'Higher concurrency, dedicated priority lines and 24/7 support. {{rule}} and you are upgraded automatically, with no membership fee.',
                  { rule }
                )
              : t(
                  'Higher concurrency, dedicated priority lines and 24/7 support, with no membership fee.'
                )}
          </p>
        </div>
        <Link
          to='/vip'
          onClick={() =>
            trackEvent('vip_cta_click', {
              placement: 'home-section',
              target: 'vip-page',
            })
          }
          className={cn(buttonVariants(), 'shrink-0')}
        >
          {t('Learn about VIP')}
        </Link>
      </div>
    </section>
  )
}
