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

import { cn } from '@/lib/utils'

import { recentCounts } from '../../lib/diagnosis'

/**
 * The last requests of a line, newest on the right. A failure is taller than
 * a success, so the strip reads without its colours.
 */
export function RecentStrip(props: { recent: string }) {
  const { t } = useTranslation()
  const counts = recentCounts(props.recent)
  return (
    <span className='flex flex-col gap-1'>
      <span
        role='img'
        aria-label={t(
          'Last {{total}} requests, {{successes}} succeeded, newest on the right',
          counts
        )}
        className='flex h-5 items-end gap-0.5'
      >
        {[...props.recent].map((result, index) => (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- a position in the strip is all a request has
            key={index}
            className={cn(
              'w-1 rounded-sm',
              result === '1' ? 'bg-uptime-up h-3' : 'bg-uptime-down h-5'
            )}
          />
        ))}
      </span>
      <span className='text-muted-foreground text-xs tabular-nums'>
        {t('{{successes}} / {{total}} succeeded', counts)}
      </span>
    </span>
  )
}
