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
import { Clapperboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useUnixNow } from '@/features/video-studio/hooks/use-expiring-works'
import { typicalSeconds } from '@/features/video-studio/lib/work-progress'
import {
  isFinishedTask,
  isImageTask,
} from '@/features/video-studio/lib/work-retention'

import { useElapsedText } from '../../hooks/use-elapsed-text'
import { useOverviewTasks } from '../../hooks/use-overview-data'

/** Videos being made right now, with how long the oldest has waited. */
export function RunningStrip() {
  const { t } = useTranslation()
  const elapsedText = useElapsedText()
  const tasks = useOverviewTasks().data ?? []
  const running = tasks.filter(
    (task) => !isFinishedTask(task) && !isImageTask(task)
  )
  const now = useUnixNow(running.length > 0 ? 1000 : undefined)
  if (running.length === 0) return null

  const oldest = running.reduce((first, task) =>
    task.submit_time < first.submit_time ? task : first
  )
  const typical = typicalSeconds(tasks, oldest.properties?.origin_model_name)
  const waited = t('Waited {{time}}', {
    time: elapsedText(now - oldest.submit_time),
  })

  return (
    <section
      aria-label={t('Generating')}
      className='bg-info/10 rounded-card flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm sm:px-5'
    >
      <Clapperboard className='text-info size-4 shrink-0' aria-hidden />
      <p className='font-semibold'>
        {t('Videos generating: {{count}}', { count: running.length })}
      </p>
      <p className='text-muted-foreground tabular-nums'>
        {typical
          ? `${waited} · ${t('Usually about {{time}}', { time: elapsedText(typical) })}`
          : waited}
      </p>
      <Link
        to='/my-works'
        className='text-primary ml-auto font-medium hover:underline'
      >
        {t('View progress')}
      </Link>
    </section>
  )
}
