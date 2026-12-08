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
import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (
        element: HTMLElement,
        options: Record<string, unknown>
      ) => string | undefined
      remove?: (widgetId: string) => void
    }
  }
}

interface TurnstileProps {
  siteKey: string
  onVerify: (token: string) => void
  onExpire?: () => void
  className?: string
}

const SCRIPT_ID = 'cf-turnstile'

export function Turnstile(props: TurnstileProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  // Callbacks live in refs so a parent re-render never renders a second
  // widget into the same box, and the widget always reaches the latest one.
  const onVerifyRef = useRef(props.onVerify)
  const onExpireRef = useRef(props.onExpire)
  onVerifyRef.current = props.onVerify
  onExpireRef.current = props.onExpire

  useEffect(() => {
    let widgetId: string | undefined
    let disposed = false

    const render = () => {
      if (disposed || widgetId || !ref.current || !window.turnstile) return
      try {
        widgetId = window.turnstile.render(ref.current, {
          sitekey: props.siteKey,
          callback: (token: string) => onVerifyRef.current(token),
          'error-callback': () => onExpireRef.current?.(),
          'expired-callback': () => onExpireRef.current?.(),
        })
      } catch {
        /* empty */
      }
    }

    let script = document.getElementById(SCRIPT_ID)
    if (window.turnstile) {
      render()
    } else {
      if (!script) {
        const s = document.createElement('script')
        s.id = SCRIPT_ID
        s.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        s.async = true
        s.defer = true
        document.head.appendChild(s)
        script = s
      }
      script.addEventListener('load', render)
    }

    return () => {
      disposed = true
      script?.removeEventListener('load', render)
      // A widget left behind keeps refreshing and handing out tokens.
      if (widgetId) {
        try {
          window.turnstile?.remove?.(widgetId)
        } catch {
          /* empty */
        }
      }
    }
  }, [props.siteKey])

  return <div ref={ref} className={props.className} />
}
