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
import { Clock, RotateCcw, Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { VIDEO_RETENTION_DAYS } from '../constants'

/**
 * The three rules a first-time creator asks about, under the video composer:
 * the price shows before anything is charged, a failed video is refunded,
 * and finished videos are kept for a limited time.
 */
export function StudioRules() {
  const { t } = useTranslation()
  const rules = [
    {
      icon: Tag,
      text: t('The price shows before you generate'),
    },
    {
      icon: RotateCcw,
      text: t('Failed videos are refunded automatically'),
    },
    {
      icon: Clock,
      text: t(
        'Videos are kept for {{days}} days, so download the ones you want',
        {
          days: VIDEO_RETENTION_DAYS,
        }
      ),
    },
  ]
  return (
    <ul
      aria-label={t('How creating works')}
      className='text-muted-foreground flex w-full max-w-5xl flex-wrap justify-center gap-x-5 gap-y-1.5 text-xs'
    >
      {rules.map((rule) => (
        <li key={rule.text} className='inline-flex items-center gap-1.5'>
          <rule.icon className='size-3.5 shrink-0' aria-hidden />
          {rule.text}
        </li>
      ))}
    </ul>
  )
}
