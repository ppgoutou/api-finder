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
import { useTranslation } from 'react-i18next'

import { WorksList } from '@/features/video-studio/components/works-list'

const RECENT_WORKS_LIMIT = 4

/** The creator's latest works. */
export function CreationPanel() {
  const { t } = useTranslation()

  return (
    <section
      aria-labelledby='overview-works'
      className='bg-card rounded-card flex flex-col gap-3 border p-4 sm:p-5'
    >
      <div className='flex items-center justify-between gap-3'>
        <h2 id='overview-works' className='text-card-title'>
          {t('Recent works')}
        </h2>
        <Link
          to='/my-works'
          className='text-primary text-sm font-medium hover:underline'
        >
          {t('View all')}
        </Link>
      </div>
      <WorksList limit={RECENT_WORKS_LIMIT} compact />
    </section>
  )
}
