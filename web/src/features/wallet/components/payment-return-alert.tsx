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
import { CheckCircle2, Loader2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

/**
 * What a page says when the user comes back from paying: nothing was charged,
 * what was bought arrived, or it is still on its way.
 */
export function PaymentReturnAlert(props: {
  phase: 'cancelled' | 'arrived' | 'waiting' | 'late'
  arrivedTitle: string
  /** Said when the payment takes longer than usual. */
  lateNote: string
  /** What else the page keeps, such as the draft, said once it is safe. */
  keptNote?: string
  onRetry?: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const dismiss = (
    <Button
      variant='ghost'
      size='icon-sm'
      className='absolute top-2 right-2'
      aria-label={t('Close')}
      onClick={props.onDismiss}
    >
      <X aria-hidden />
    </Button>
  )

  if (props.phase === 'cancelled') {
    return (
      <Alert variant='warning' className='relative pr-12'>
        <AlertTitle>{t('Nothing was charged this time')}</AlertTitle>
        <AlertDescription className='text-current/80'>
          {[t('The payment was cancelled.'), props.keptNote]
            .filter(Boolean)
            .join(' ')}
          {props.onRetry && (
            <Button
              size='sm'
              variant='outline'
              className='mt-2'
              onClick={props.onRetry}
            >
              {t('Pay again')}
            </Button>
          )}
        </AlertDescription>
        {dismiss}
      </Alert>
    )
  }

  if (props.phase === 'arrived') {
    return (
      <Alert variant='success' role='status' className='relative pr-12'>
        <CheckCircle2 aria-hidden />
        <AlertTitle>{props.arrivedTitle}</AlertTitle>
        {props.keptNote && (
          <AlertDescription className='text-current/80'>
            {props.keptNote}
          </AlertDescription>
        )}
        {dismiss}
      </Alert>
    )
  }

  const late = props.phase === 'late'
  return (
    <Alert variant='info' role='status' className='relative pr-12'>
      <Loader2
        className='animate-spin motion-reduce:animate-none'
        aria-hidden
      />
      <AlertTitle>
        {late
          ? t('The payment is not credited yet')
          : t('Payment received, confirming the credit')}
      </AlertTitle>
      <AlertDescription className='text-current/80'>
        {late ? props.lateNote : t('This usually takes a few seconds.')}
      </AlertDescription>
      {dismiss}
    </Alert>
  )
}
