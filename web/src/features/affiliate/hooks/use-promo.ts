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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { AffiliateProgram } from '@/features/wallet/types'
import { toIntlLocale } from '@/i18n/languages'
import { selectLanguageBlock } from '@/lib/language-blocks'

export const DAY_SECONDS = 86_400

/** The promotion's name in the reader's language, or a generic title. */
export function usePromoName(program: AffiliateProgram): string {
  const { t, i18n } = useTranslation()
  const name = selectLanguageBlock(
    program.promo_name ?? '',
    i18n.resolvedLanguage || i18n.language
  ).trim()
  return name || t('Limited-time offer')
}

/** The current time in seconds, refreshed every `intervalMs`. */
export function useNowSeconds(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      intervalMs
    )
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}

/** Formats the last minute of the promotion, e.g. "December 31, 23:59". */
export function useEndLabels(endsAt: number) {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const lastMoment = new Date((endsAt - 1) * 1000)
  const day = (offsetDays: number) =>
    new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(
      new Date((endsAt - 1 + offsetDays * DAY_SECONDS) * 1000)
    )
  return {
    endTime: new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(lastMoment),
    lastDay: day(0),
    nextDay: day(1),
    laterDay: day(5),
  }
}
