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
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { STUDIO_BALANCE_QUERY_KEY } from '@/features/video-studio/constants'
import { trackPurchase } from '@/lib/analytics'
import { getSelf } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'

import { clearTopupStart, readTopupStart } from '../lib/topup-return'
import { PaymentReturnAlert } from './payment-return-alert'

const POLL_MS = 3000
/** After this the notice stops asking and says the credit can take longer. */
const WAIT_MS = 3 * 60 * 1000

const money = (quota: number) =>
  formatQuotaWithCurrency(quota, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })

/**
 * Shown when the user comes back from paying: waits for the credit to arrive
 * and says how much did, or that a cancelled payment charged nothing.
 */
export function TopupReturnNotice(props: {
  status: 'success' | 'cancelled'
  /** What else the page keeps, such as the draft, said once it is safe. */
  keptNote?: string
  onRetry?: () => void
  onDismiss: () => void
  /** Lets the page refresh what it shows of the balance. */
  onArrived?: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [start] = useState(() => readTopupStart(Date.now()))
  const [openedAt] = useState(() => Date.now())
  const [waitedOut, setWaitedOut] = useState(false)
  const self = useQuery({
    queryKey: ['wallet', 'topup-return'],
    queryFn: async () => {
      const response = await getSelf()
      const quota = response?.data?.quota
      return typeof quota === 'number' ? quota : null
    },
    enabled: props.status === 'success',
    refetchInterval: (query) => {
      const quota = query.state.data
      const arrived = quota != null && start !== null && quota > start.quota
      return arrived || waitedOut ? false : POLL_MS
    },
    meta: { errorToast: false },
  })
  const quota = self.data ?? null
  const arrived =
    quota !== null && (start === null ? !self.isLoading : quota > start.quota)

  const { onArrived } = props
  const purchaseSent = useRef(false)
  useEffect(() => {
    if (!arrived || quota === null) return
    // Only a payment started on this site has a known amount, and the start
    // is cleared below, so a reload of this page does not count it again.
    if (start !== null && !purchaseSent.current) {
      purchaseSent.current = true
      trackPurchase(quota - start.quota, 'online')
    }
    clearTopupStart()
    // The header and the composer read this balance; show the new one there.
    queryClient.setQueryData(STUDIO_BALANCE_QUERY_KEY, quota)
    onArrived?.()
  }, [arrived, quota, start, queryClient, onArrived])
  useEffect(() => {
    const timer = window.setTimeout(
      () => setWaitedOut(true),
      openedAt + WAIT_MS - Date.now()
    )
    return () => window.clearTimeout(timer)
  }, [openedAt])

  let phase: 'cancelled' | 'arrived' | 'waiting' | 'late' = 'waiting'
  if (props.status === 'cancelled') phase = 'cancelled'
  else if (arrived) phase = 'arrived'
  else if (waitedOut) phase = 'late'

  return (
    <PaymentReturnAlert
      phase={phase}
      arrivedTitle={
        start
          ? t('{{amount}} arrived. Balance {{balance}}', {
              amount: money((quota ?? 0) - start.quota),
              balance: money(quota ?? 0),
            })
          : t('Balance {{balance}}', { balance: money(quota ?? 0) })
      }
      lateNote={t(
        'It can take a few more minutes. Your balance updates by itself; if it does not, contact support with your order.'
      )}
      keptNote={props.keptNote}
      onRetry={props.onRetry}
      onDismiss={props.onDismiss}
    />
  )
}
