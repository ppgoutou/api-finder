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
import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'

const LINK_CLASS =
  'hover:text-primary flex items-center justify-between gap-2 py-3 text-sm font-medium'

/** Where to send requests, and what to read or set up around them. */
export function AccessCard(props: { baseUrl: string }) {
  const { t } = useTranslation()
  const address = `${props.baseUrl}/v1`

  return (
    <section
      aria-labelledby='overview-access'
      className='bg-card rounded-card border px-4 pt-4 pb-1 sm:px-5 sm:pt-5 sm:pb-2'
    >
      <h2 id='overview-access' className='text-card-title'>
        {t('Connection details')}
      </h2>
      <div className='mt-2 flex items-center justify-between gap-2'>
        <span className='text-muted-foreground text-sm'>
          {t('API base URL')}
        </span>
        <CopyButton
          value={address}
          tooltip={t('Copy API URL')}
          className='-mr-2'
        />
      </div>
      <p className='mb-3 font-mono text-sm break-all select-text'>{address}</p>
      <nav aria-label={t('Connection details')} className='divide-y border-t'>
        <Link to='/docs' className={LINK_CLASS}>
          {t('Read the API docs')}
          <ArrowRight className='text-muted-foreground size-4' aria-hidden />
        </Link>
        <Link to='/pricing' className={LINK_CLASS}>
          {t('Choose a model and compare prices')}
          <ArrowRight className='text-muted-foreground size-4' aria-hidden />
        </Link>
        <Link to='/keys' className={LINK_CLASS}>
          {t('Manage API keys')}
          <ArrowRight className='text-muted-foreground size-4' aria-hidden />
        </Link>
      </nav>
    </section>
  )
}
