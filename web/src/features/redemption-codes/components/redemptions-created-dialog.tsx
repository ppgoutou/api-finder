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
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { useShortTime } from '@/hooks/use-short-time'
import dayjs from '@/lib/dayjs'

import { downloadTextFile } from '../lib'

export type CreatedRedemptions = {
  keys: string[]
  amount: string
  /** Unix seconds; 0 never expires. */
  expiredTime: number
}

/** Hands over the codes that were just created. */
export function RedemptionsCreatedDialog(props: {
  data: CreatedRedemptions
  onClose: () => void
}) {
  const { t } = useTranslation()
  const time = useShortTime()
  const { keys, amount, expiredTime } = props.data
  const text = keys.join('\n')

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Redemption codes created: {{total}}', { total: keys.length })}
      description={
        expiredTime > 0
          ? t('{{amount}} each, valid until {{date}}', {
              amount,
              date: time.day(expiredTime),
            })
          : t('{{amount}} each, never expires', { amount })
      }
      contentClassName='sm:max-w-lg'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() =>
              downloadTextFile(
                `redemption-codes-${dayjs().format('YYYYMMDD-HHmmss')}.txt`,
                `${text}\n`
              )
            }
          >
            <Download />
            {t('Download text file')}
          </Button>
          <CopyButton
            value={text}
            variant='default'
            size='default'
            iconClassName='text-current'
            aria-label={t('Copy all')}
          >
            {t('Copy all')}
          </CopyButton>
        </>
      }
    >
      <ul
        aria-label={t('Redemption Codes')}
        className='bg-muted max-h-72 space-y-1.5 overflow-y-auto rounded-lg p-4 font-mono text-sm break-all'
      >
        {keys.map((key) => (
          <li key={key}>{key}</li>
        ))}
      </ul>
      <p className='text-muted-foreground text-sm'>
        {t('You can copy them again from the list later.')}
      </p>
    </Dialog>
  )
}
