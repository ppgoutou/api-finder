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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { TitledCard } from '@/components/ui/titled-card'
import { useModelDisplayName } from '@/features/pricing/hooks'
import type { TaskLog } from '@/features/usage-logs/types'
import { recentTasksQuery } from '@/features/video-studio/hooks/use-expiring-works'
import {
  workCostLabel,
  workRefundNote,
} from '@/features/video-studio/lib/work-cost'
import { formatTimestampToDate } from '@/lib/format'

import { officialModelName } from '../lib/model-card-art'

const SHOWN_TASKS = 5

function UsageRow(props: { task: TaskLog }) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const { task } = props
  const paidWithCards = !!(task.video_cards || task.video_cards_refunded)
  const model = task.properties?.origin_model_name ?? ''
  return (
    <li className='flex items-center justify-between gap-4 py-2.5'>
      <div className='min-w-0'>
        <p className='flex items-center gap-2 text-sm'>
          <span className='truncate font-medium'>
            {model ? officialModelName(displayName(model)) : task.task_id}
          </span>
          <Badge variant={paidWithCards ? 'secondary' : 'outline'}>
            {paidWithCards ? t('Fun video cards') : t('Standard models')}
          </Badge>
        </p>
        <p className='text-muted-foreground text-caption tabular-nums'>
          {formatTimestampToDate(task.submit_time)}
        </p>
      </div>
      <span className='shrink-0 text-sm font-medium tabular-nums'>
        {workRefundNote(task, t) ?? workCostLabel(task, t)}
      </span>
    </li>
  )
}

/**
 * The latest works and what each took, tagged with the product that paid.
 * Renders nothing until there is one that cost something.
 */
export function WalletRecentUsage() {
  const { t } = useTranslation()
  const tasks = useQuery(recentTasksQuery)
  const shown = (tasks.data ?? [])
    .filter((task) => workRefundNote(task, t) ?? workCostLabel(task, t))
    .slice(0, SHOWN_TASKS)
  if (shown.length === 0) return null

  return (
    <TitledCard
      title={t('Recent usage')}
      description={t('What each work took, and which product paid for it.')}
      action={
        <Link
          to='/usage-logs/calls'
          className='text-primary text-sm font-medium hover:underline'
        >
          {t('View all')}
        </Link>
      }
      inlineAction
      disableHoverEffect
      contentClassName='px-3 py-1 sm:px-5'
    >
      <ul className='divide-y'>
        {shown.map((task) => (
          <UsageRow key={task.task_id} task={task} />
        ))}
      </ul>
    </TitledCard>
  )
}
