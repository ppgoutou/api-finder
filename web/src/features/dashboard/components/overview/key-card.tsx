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

import type { ApiKey } from '@/features/keys/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampRelative } from '@/lib/format'

import { shortKey } from '../../lib/overview'
import { CopyKeyButton } from './copy-key-button'

/** The key used most lately, ready to copy. */
export function KeyCard(props: { apiKey: ApiKey }) {
  const { t, i18n } = useTranslation()
  const { apiKey } = props
  // A new key carries its creation as its last use.
  const used = apiKey.accessed_time > apiKey.created_time

  return (
    <section
      aria-labelledby='overview-key'
      className='bg-card rounded-card flex flex-col items-start gap-3 border p-4 sm:p-5'
    >
      <h2 id='overview-key' className='text-card-title'>
        {t('Your API key')}
      </h2>
      <div className='flex w-full min-w-0 flex-col gap-0.5 text-sm'>
        <p className='truncate font-medium'>{apiKey.name}</p>
        <p className='text-muted-foreground font-mono'>
          {shortKey(apiKey.key)}
        </p>
        <p className='text-muted-foreground'>
          {used
            ? t('Last used {{time}}', {
                time: formatTimestampRelative(
                  apiKey.accessed_time,
                  'seconds',
                  toIntlLocale(i18n.resolvedLanguage || i18n.language)
                ),
              })
            : t('Never used')}
        </p>
      </div>
      <CopyKeyButton keyId={apiKey.id} />
    </section>
  )
}
