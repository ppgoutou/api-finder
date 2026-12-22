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

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'

import { useModelDiagnosis } from '../../hooks/use-model-diagnosis'
import { openIssues, SEVERITY_BADGE, severityLabel } from '../../lib/diagnosis'
import { issueSummary } from '../../lib/diagnosis-text'

/** The open issues of one model, above its own page. */
export function ModelIssueStrip(props: { modelName: string }) {
  const { t } = useTranslation()
  const diagnosis = useModelDiagnosis()
  const issues = openIssues(diagnosis.data?.issues).filter(
    (issue) => issue.model_name === props.modelName
  )
  if (issues.length === 0) return null
  return (
    <div className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3'>
      <ul className='min-w-0 flex-1 space-y-1.5 text-sm'>
        {issues.map((issue) => (
          <li key={issue.id} className='flex flex-wrap items-center gap-2'>
            <StatusBadge
              copyable={false}
              variant={SEVERITY_BADGE[issue.severity]}
              label={severityLabel(issue.severity, t)}
            />
            <span>
              {[issue.channel_name, issueSummary(issue, t).title]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      <Button
        size='sm'
        variant='outline'
        nativeButton={false}
        render={
          <Link
            to='/models/$section'
            params={{ section: 'diagnosis' }}
            search={{ issue_model: props.modelName }}
          />
        }
      >
        {t('View diagnosis')}
      </Button>
    </div>
  )
}
