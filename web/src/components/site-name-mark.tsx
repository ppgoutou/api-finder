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
import type { ReactNode } from 'react'

import {
  API_FINDER_SITE_NAME,
  ApiFinderLockup,
  ApiFinderSymbol,
  ApiFinderWordmark,
} from '@/assets/custom/api-finder-wordmark'
import { cn } from '@/lib/utils'

/**
 * The site name as the API-Finder wordmark when the site is API-Finder, and
 * as plain text for any other name an admin sets. Size the wordmark with a
 * height class; it takes the text colour.
 */
export function SiteNameMark(props: {
  name: string
  className?: string
}): ReactNode {
  if (props.name === API_FINDER_SITE_NAME) {
    return (
      <ApiFinderWordmark className={cn('block shrink-0', props.className)} />
    )
  }
  return props.name
}

/**
 * The site's logo for places that show more than the name: the symbol alone,
 * or the symbol beside the wordmark. Another site name shows as text.
 */
export function SiteLogoMark(props: {
  name: string
  variant: 'symbol' | 'lockup'
  className?: string
}): ReactNode {
  if (props.name !== API_FINDER_SITE_NAME) return props.name
  if (props.variant === 'lockup') {
    return <ApiFinderLockup className={cn('block shrink-0', props.className)} />
  }
  return (
    <ApiFinderSymbol small className={cn('block shrink-0', props.className)} />
  )
}
