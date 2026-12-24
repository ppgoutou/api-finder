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
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'

/** The page around the routing settings, also while they load. */
export function RouteSettingsFrame(props: {
  actions?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Breadcrumb>
        <Link
          to='/models/$section'
          params={{ section: 'routes' }}
          className='text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline'
        >
          <ArrowLeft aria-hidden='true' className='size-4' />
          {t('Model routes')}
        </Link>
      </SectionPageLayout.Breadcrumb>
      <SectionPageLayout.Title>{t('Routing settings')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Applies to every model, except where a model has its own settings.'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>{props.actions}</SectionPageLayout.Actions>
      <SectionPageLayout.Content>{props.children}</SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
