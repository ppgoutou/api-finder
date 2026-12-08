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
import i18next from 'i18next'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import { useStatus } from '@/hooks/use-status'

/**
 * Hook for managing Turnstile verification
 */
export function useTurnstile() {
  const { status } = useStatus()
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0)

  const isTurnstileEnabled = !!(
    status?.turnstile_check && status?.turnstile_site_key
  )
  const turnstileSiteKey = status?.turnstile_site_key || ''

  /**
   * Validate if turnstile is ready when required
   */
  const validateTurnstile = (): boolean => {
    if (isTurnstileEnabled && !turnstileToken) {
      toast.info(
        i18next.t('Please wait a moment, human check is initializing...')
      )
      return false
    }
    return true
  }

  /**
   * Hand out the current token for one request. Cloudflare accepts a token
   * only once, so the widget is replaced to get a fresh one for the next try.
   */
  const takeTurnstileToken = (): string => {
    if (!isTurnstileEnabled) return ''
    const token = turnstileToken
    setTurnstileToken('')
    setTurnstileWidgetKey((current) => current + 1)
    return token
  }

  const clearTurnstileToken = useCallback(() => setTurnstileToken(''), [])

  return {
    isTurnstileEnabled,
    turnstileSiteKey,
    turnstileToken,
    turnstileWidgetKey,
    setTurnstileToken,
    clearTurnstileToken,
    takeTurnstileToken,
    validateTurnstile,
  }
}
