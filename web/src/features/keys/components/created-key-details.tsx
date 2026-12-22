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
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Skeleton } from '@/components/ui/skeleton'
import { useApiInfo } from '@/features/dashboard/hooks/use-status-data'
import { apiBaseUrl } from '@/features/dashboard/lib/overview'
import { useStatus } from '@/hooks/use-status'

import { useApiKeys } from './api-keys-provider'

function maskKey(key: string): string {
  return `${key.slice(0, 7)}${'•'.repeat(12)}${key.slice(-4)}`
}

function CopyRow(props: { label: string; shown: string; value: string }) {
  const { t } = useTranslation()
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='text-sm font-medium'>{props.label}</span>
      <div className='bg-muted flex items-center justify-between gap-2 rounded-lg py-1.5 pr-1.5 pl-3'>
        <code className='min-w-0 text-sm break-all'>{props.shown}</code>
        <CopyButton
          value={props.value}
          variant='outline'
          size='sm'
          aria-label={`${t('Copy')}: ${props.label}`}
        >
          {t('Copy')}
        </CopyButton>
      </div>
    </div>
  )
}

/** What a program needs to start calling: the new key and where to send it. */
export function CreatedKeyDetails(props: { keyId: number }) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { resolveRealKey, resolvedKeys, loadingKeys } = useApiKeys()
  const key = resolvedKeys[props.keyId]
  const loading = loadingKeys[props.keyId]
  const { items } = useApiInfo()
  const address = `${apiBaseUrl(items[0]?.url, status?.server_address)}/v1`

  useEffect(() => {
    void resolveRealKey(props.keyId)
    // Read the key once; the provider keeps it and reports a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.keyId])

  return (
    <div className='flex flex-col gap-4'>
      {key && <CopyRow label={t('API Key')} shown={maskKey(key)} value={key} />}
      {!key && loading && <Skeleton className='h-16 w-full' />}
      <CopyRow label={t('API base URL')} shown={address} value={address} />
      <p className='text-muted-foreground text-sm'>
        {t('You can copy the key again from the list at any time.')}
      </p>
    </div>
  )
}
