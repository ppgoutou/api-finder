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
import { CrownIcon, Route01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { VIP_FILL, VIP_NIGHT_STAGE, VIP_NIGHT_TEXT } from '../lib/vip-style'
import type { MembershipInfo } from '../types'
import { VipCompareButton } from './vip-compare-button'
import { VipHighlights } from './vip-highlights'
import { VipSupportContact } from './vip-support-contact'

interface VipMemberCardProps {
  info: MembershipInfo
  className?: string
}

/**
 * A VIP member's tier on the wallet page, drawn as a black card: the night
 * stage inside a violet ring, the VIP figures and the VIP support contact.
 * It stays dark in both themes so it reads apart from every other card.
 */
export function VipMemberCard(props: VipMemberCardProps) {
  const { t } = useTranslation()
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const info = props.info

  return (
    <section
      className={cn(
        'rounded-card from-accent-night/90 via-vip-from/35 to-accent-night/70 bg-linear-135 p-px shadow-[0_20px_50px_-16px_rgba(30,27,75,0.55)]',
        props.className
      )}
    >
      <div
        className={cn(
          'relative grid gap-6 overflow-hidden rounded-[calc(var(--radius-card)-1px)] p-5 sm:p-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:gap-12',
          VIP_NIGHT_STAGE,
          'bg-[radial-gradient(120%_140%_at_100%_0%,var(--color-vip-deep-mid)_0%,var(--color-night-raised)_42%,var(--color-night)_100%)]'
        )}
      >
        <div
          aria-hidden
          className='pointer-events-none absolute -top-24 -right-16 size-80 rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.45),transparent_70%)]'
        />
        <HugeiconsIcon
          icon={CrownIcon}
          aria-hidden
          strokeWidth={1}
          className='pointer-events-none absolute -right-6 -bottom-14 size-56 text-white/[0.04]'
        />

        <div className='relative min-w-0'>
          <div className='flex items-center gap-3.5'>
            <span
              className={cn(
                'flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-[0_0_0_4px_rgba(167,139,250,0.18),0_8px_24px_rgba(124,58,237,0.5)]',
                VIP_FILL
              )}
            >
              <HugeiconsIcon icon={CrownIcon} className='size-6' aria-hidden />
            </span>
            <div className='min-w-0'>
              <p
                className={cn(
                  'font-display text-micro truncate tracking-[0.18em] uppercase',
                  VIP_NIGHT_TEXT
                )}
              >
                {systemName} · VIP
              </p>
              <h3 className='text-heading-3 sm:text-2xl'>{t('VIP member')}</h3>
            </div>
          </div>
          <p className='mt-3 text-sm text-white/65'>
            {t('Your VIP prices apply to every request automatically.')}
          </p>
          <VipHighlights info={info} className='mt-5' />
          <p className='mt-3 flex items-center gap-2 text-sm text-white/80'>
            <HugeiconsIcon
              icon={Route01Icon}
              className={cn('size-4 shrink-0', VIP_NIGHT_TEXT)}
              aria-hidden
            />
            {t('Dedicated lines, served first')}
          </p>
          <VipCompareButton
            source='wallet-card-vip'
            label={t('See all VIP benefits')}
            className='mt-4 text-sm'
          />
        </div>

        <VipSupportContact
          handle={info.vip_support_telegram}
          night
          className='relative min-w-0'
        />
      </div>
    </section>
  )
}
