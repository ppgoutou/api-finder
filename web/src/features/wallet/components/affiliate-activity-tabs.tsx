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
import { useTranslation } from 'react-i18next'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { AffiliateInviteesCard } from './affiliate-invitees-card'
import { AffiliateRebatesCard } from './affiliate-rebates-card'
import { AffiliateWithdrawalsCard } from './affiliate-withdrawals-card'

interface AffiliateActivityTabsProps {
  holdDays?: number
  /** Adds the withdrawals tab while cash withdrawal is on. */
  withdrawEnabled?: boolean
}

/** Invitees, rebates and withdrawals as tabs under the referral summary. */
export function AffiliateActivityTabs(props: AffiliateActivityTabsProps) {
  const { t } = useTranslation()
  return (
    <Tabs defaultValue='invitees' className='gap-0'>
      <TabsList
        variant='line'
        aria-label={t('Referral activity')}
        className='border-border/60 w-full justify-start gap-4 rounded-none border-b px-4 sm:px-6'
      >
        <TabsTrigger value='invitees' className='flex-none px-0'>
          {t('Invitees')}
        </TabsTrigger>
        <TabsTrigger value='rebates' className='flex-none px-0'>
          {t('Rebates')}
        </TabsTrigger>
        {props.withdrawEnabled && (
          <TabsTrigger value='withdrawals' className='flex-none px-0'>
            {t('Withdrawals')}
          </TabsTrigger>
        )}
      </TabsList>
      <TabsContent value='invitees'>
        <AffiliateInviteesCard />
      </TabsContent>
      <TabsContent value='rebates'>
        <AffiliateRebatesCard holdDays={props.holdDays} />
      </TabsContent>
      {props.withdrawEnabled && (
        <TabsContent value='withdrawals'>
          <AffiliateWithdrawalsCard />
        </TabsContent>
      )}
    </Tabs>
  )
}
