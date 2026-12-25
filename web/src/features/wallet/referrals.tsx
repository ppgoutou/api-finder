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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Gift } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { getSelf } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { AffiliateActivityTabs } from './components/affiliate-activity-tabs'
import { AffiliateRewardsCard } from './components/affiliate-rewards-card'
import { TransferDialog } from './components/dialogs/transfer-dialog'
import { WithdrawDialog } from './components/dialogs/withdraw-dialog'
import { WALLET_SURFACE_CLASS } from './constants'
import { useAffiliate, useAffiliateSummary, useTopupInfo } from './hooks'
import { hasReferralPage } from './lib'
import type { UserWalletData } from './types'

/** The viewer's referral program: link, rebates, invitees and payouts. */
export function Referrals() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [transferOpen, setTransferOpen] = useState(false)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const self = useQuery({
    queryKey: ['wallet', 'self'],
    queryFn: async () =>
      requireServerSuccess(await getSelf()).data as UserWalletData,
  })
  const user = self.data ?? null
  const { topupInfo } = useTopupInfo()
  const affiliate = useAffiliate()
  const { data: summary } = useAffiliateSummary()

  const transfer = async (amount: number) => {
    const success = await affiliate.transferQuota(amount)
    if (success) {
      await queryClient.invalidateQueries({ queryKey: ['wallet'] })
    }
    return success
  }

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Referral Program')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          {user && !hasReferralPage(user) ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant='icon'>
                  <Gift aria-hidden />
                </EmptyMedia>
                <EmptyTitle>{t('Referral Program')}</EmptyTitle>
                <EmptyDescription>
                  {t(
                    'Your account is on a partner price, so it does not take part in the affiliate program.'
                  )}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <section
              aria-label={t('Referral Program')}
              className={cn(
                'bg-card rounded-card mx-auto w-full max-w-7xl overflow-hidden border',
                WALLET_SURFACE_CLASS
              )}
            >
              <AffiliateRewardsCard
                user={user}
                affiliateCode={affiliate.affiliateCode}
                affiliateLink={affiliate.affiliateLink}
                summary={summary}
                onTransfer={() => setTransferOpen(true)}
                onWithdraw={() => setWithdrawOpen(true)}
                complianceConfirmed={
                  topupInfo?.payment_compliance_confirmed !== false
                }
                loading={affiliate.loading}
                className='rounded-none border-0 border-b'
              />
              <AffiliateActivityTabs
                holdDays={summary?.hold_days}
                withdrawEnabled={summary?.withdraw_enabled}
              />
            </section>
          )}
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfirm={transfer}
        availableQuota={summary?.commission_quota ?? user?.aff_quota ?? 0}
        transferring={affiliate.transferring}
      />

      <WithdrawDialog
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        availableQuota={summary?.commission_quota ?? 0}
        minimumQuota={Math.max(summary?.withdraw_min_quota ?? 1, 1)}
        methods={summary?.withdraw_methods ?? []}
      />
    </>
  )
}
