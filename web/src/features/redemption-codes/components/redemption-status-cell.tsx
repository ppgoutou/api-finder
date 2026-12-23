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

import { StatusBadge } from '@/components/status-badge'
import { useShortTime } from '@/hooks/use-short-time'
import { formatTimestampToDate } from '@/lib/format'

import { REDEMPTION_STATUS, REDEMPTION_STATUSES } from '../constants'
import { isRedemptionExpired } from '../lib'
import type { Redemption } from '../types'

/** The state, with who used the code or until when it can be used. */
export function RedemptionStatusCell(props: { redemption: Redemption }) {
  const { t } = useTranslation()
  const time = useShortTime()
  const { redemption } = props
  const expired = isRedemptionExpired(
    redemption.expired_time,
    redemption.status
  )
  const config = REDEMPTION_STATUSES[redemption.status]

  let note = t('Never expires')
  let moment = redemption.expired_time
  if (redemption.status === REDEMPTION_STATUS.USED) {
    moment = redemption.redeemed_time
    note = [
      redemption.used_username || `ID ${redemption.used_user_id}`,
      moment > 0 && time.moment(moment),
    ]
      .filter(Boolean)
      .join(' · ')
  } else if (moment > 0) {
    note = t('Expires {{date}}', { date: time.moment(moment) })
  }

  return (
    <div className='flex min-w-0 flex-col items-start gap-0.5'>
      {(expired || config) && (
        <StatusBadge
          label={expired ? t('Expired') : t(config.labelKey)}
          variant={expired ? 'neutral' : config.variant}
          copyable={false}
          className='-ml-1.5'
        />
      )}
      <span
        className='text-muted-foreground max-w-full truncate text-xs font-normal'
        title={moment > 0 ? formatTimestampToDate(moment) : undefined}
      >
        {note}
      </span>
    </div>
  )
}
