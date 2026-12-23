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

import { toIntlLocale } from '@/i18n/languages'
import dayjs from '@/lib/dayjs'

/** "Today 14:20", "Dec 9" in the current year, or the full date before that. */
export function useShortTime() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return {
    /** Time of day for today, otherwise the day. */
    moment: (seconds: number) => {
      const time = dayjs(seconds * 1000)
      return time.isSame(dayjs(), 'day')
        ? t('Today {{time}}', { time: time.format('HH:mm') })
        : formatDay(seconds, locale)
    },
    day: (seconds: number) => formatDay(seconds, locale),
  }
}

function formatDay(seconds: number, locale: string | undefined): string {
  const date = new Date(seconds * 1000)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat(locale, {
    year: sameYear ? undefined : 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}
