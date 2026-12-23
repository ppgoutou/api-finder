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
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PaymentReturnAlert } from '@/features/wallet/components/payment-return-alert'
import { trackPurchase } from '@/lib/analytics'

import { getVideoCards } from '../api'
import { useVideoCards } from '../hooks/use-video-cards'
import {
  arrivedBatch,
  clearCardPurchase,
  readCardPurchase,
} from '../lib/card-purchase'

const POLL_MS = 3000
/** After this the notice stops asking and says the cards can take longer. */
const WAIT_MS = 3 * 60 * 1000

/** Shown on the way back from paying for a pack, until its cards are there. */
export function VideoCardReturnNotice(props: {
  status: 'success' | 'cancelled'
  /** What else the page keeps, such as the draft. */
  keptNote?: string
  onRetry?: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const { refresh } = useVideoCards()
  const [start] = useState(() => readCardPurchase(Date.now()))
  const [waitedOut, setWaitedOut] = useState(false)
  const query = useQuery({
    queryKey: ['video-card-return'],
    queryFn: async () => {
      const response = await getVideoCards()
      return response.success && response.data ? response.data : null
    },
    enabled: props.status === 'success',
    refetchInterval: (current) => {
      const batches = current.state.data?.batches ?? []
      const done = start === null || arrivedBatch(batches, start) !== undefined
      return done || waitedOut ? false : POLL_MS
    },
    meta: { errorToast: false },
  })
  const data = query.data
  const batch = start ? arrivedBatch(data?.batches ?? [], start) : undefined
  // Without a remembered start there is only the current count to show.
  const arrived = batch !== undefined || (start === null && !!data)

  const purchaseSent = useRef(false)
  useEffect(() => {
    if (!arrived) return
    if (start && !purchaseSent.current) {
      purchaseSent.current = true
      trackPurchase(start.quota, 'video-cards')
      refresh()
    }
    clearCardPurchase()
  }, [arrived, start, refresh])
  useEffect(() => {
    const timer = window.setTimeout(() => setWaitedOut(true), WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [])

  let phase: 'cancelled' | 'arrived' | 'waiting' | 'late' = 'waiting'
  if (props.status === 'cancelled') phase = 'cancelled'
  else if (arrived) phase = 'arrived'
  else if (waitedOut) phase = 'late'

  let arrivedTitle = t('You have {{count}} cards', { count: data?.cards ?? 0 })
  if (batch?.bonus) {
    arrivedTitle = t(
      '{{count}} video cards added to your account, {{bonus}} of them extra',
      { count: batch.total, bonus: batch.bonus }
    )
  } else if (batch) {
    arrivedTitle = t('{{count}} video cards added to your account', {
      count: batch.total,
    })
  }

  return (
    <PaymentReturnAlert
      phase={phase}
      arrivedTitle={arrivedTitle}
      lateNote={t(
        'It can take a few more minutes. Your cards appear by themselves; if they do not, contact support with your order.'
      )}
      keptNote={props.keptNote}
      onRetry={props.onRetry}
      onDismiss={props.onDismiss}
    />
  )
}
