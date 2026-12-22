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
import { useMutation } from '@tanstack/react-query'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { ignoreModelIssue } from '../../api'
import {
  useModelDiagnosis,
  useRefreshDiagnosis,
} from '../../hooks/use-model-diagnosis'
import {
  ISSUE_KINDS,
  ISSUE_SEVERITIES,
  type IssueKind,
  type IssueSeverity,
  kindLabel,
  type ModelIssue,
  openIssues,
  severityLabel,
} from '../../lib/diagnosis'
import { IssueRow } from './issue-row'

type Filter = 'all' | IssueKind | 'ignored'

const SEVERITY_TEXT: Record<IssueSeverity, string> = {
  critical: 'text-destructive',
  warning: 'text-warning',
  notice: 'text-info',
  recovering: 'text-success',
}

/**
 * Every problem the last check found on the models: how many there are, and
 * each with its data, why it was raised and what to do.
 */
export function DiagnosisSection(props: {
  /** Opens the issues of this model, for a link from its own page. */
  modelName?: string
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<Filter>('all')
  const diagnosis = useModelDiagnosis()
  const refresh = useRefreshDiagnosis()
  const check = useMutation({ mutationFn: () => refresh() })
  const ignore = useMutation({
    mutationFn: async (request: {
      issue: ModelIssue
      hours?: number
      restore?: boolean
    }) =>
      requireServerSuccess(
        await ignoreModelIssue({
          id: request.issue.id,
          hours: request.hours,
          restore: request.restore,
        })
      ).data,
    onSuccess: async (data, request) => {
      await refresh(data)
      if (request.restore) {
        toast.success(t('Shown again'))
        return
      }
      toast.success(
        t('{{model}} is ignored for now', { model: request.issue.model_name }),
        {
          action: {
            label: t('Undo'),
            onClick: () =>
              ignore.mutate({ issue: request.issue, restore: true }),
          },
        }
      )
    },
  })

  if (diagnosis.isLoading) return <LoadingState />
  if (diagnosis.isError || !diagnosis.data) {
    return (
      <ErrorState
        description={diagnosis.error?.message}
        onRetry={() => void diagnosis.refetch()}
      />
    )
  }
  const data = diagnosis.data
  const open = openIssues(data.issues)
  const ignored = data.issues.filter((issue) => issue.status === 'ignored')
  const hints: Record<IssueSeverity, string> = {
    critical: t('Hurting customers now'),
    warning: t('Handle soon'),
    notice: t('Watch for now'),
    recovering: t('Closes by itself once stable'),
  }
  const filters: { value: Filter; label: string; count: number }[] = [
    { value: 'all', label: t('All'), count: open.length },
    ...ISSUE_KINDS.map((kind) => ({
      value: kind,
      label: kindLabel(kind, t),
      count: open.filter((issue) => issue.kind === kind).length,
    })),
  ]
  if (ignored.length > 0) {
    filters.push({
      value: 'ignored',
      label: t('Ignored'),
      count: ignored.length,
    })
  }
  // The last ignored issue may have been shown again.
  const current = filters.some((item) => item.value === filter) ? filter : 'all'
  let shown = open
  if (current === 'ignored') {
    shown = ignored
  } else if (current !== 'all') {
    shown = open.filter((issue) => issue.kind === current)
  }

  return (
    <div className='h-full min-h-0 space-y-4 overflow-y-auto pb-4'>
      {data.check.failed && (
        <Alert variant='warning'>
          <TriangleAlert aria-hidden />
          <AlertDescription className='flex flex-wrap items-center justify-between gap-3'>
            <span>
              {t(
                'The latest check did not finish. Below is the result of the last one that did.'
              )}
            </span>
            <Button
              size='sm'
              variant='outline'
              disabled={check.isPending}
              onClick={() => check.mutate()}
            >
              {t('Check again')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <dl className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        {ISSUE_SEVERITIES.map((severity) => {
          const count = open.filter(
            (issue) => issue.severity === severity
          ).length
          return (
            <div
              key={severity}
              className='bg-card flex flex-col rounded-lg border px-4 py-3'
            >
              <dt className='text-muted-foreground text-sm'>
                {severityLabel(severity, t)}
              </dt>
              <dd
                className={cn(
                  'text-2xl font-semibold tabular-nums',
                  count > 0 ? SEVERITY_TEXT[severity] : 'text-muted-foreground'
                )}
              >
                {count}
              </dd>
              <dd className='text-muted-foreground text-xs'>
                {hints[severity]}
              </dd>
            </div>
          )
        })}
      </dl>
      <div
        role='group'
        aria-label={t('Filter issues')}
        className='flex flex-wrap gap-2'
      >
        {filters.map((item) => (
          <Button
            key={item.value}
            size='sm'
            variant={item.value === current ? 'default' : 'outline'}
            aria-pressed={item.value === current}
            onClick={() => setFilter(item.value)}
          >
            {item.label} {item.count}
          </Button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          bordered
          icon={CircleCheck}
          title={
            current === 'all'
              ? t('Every model runs normally')
              : t('Nothing of this kind')
          }
          description={t('Checked automatically every {{minutes}} minutes', {
            minutes: data.check_every_minutes,
          })}
        />
      ) : (
        <div className='space-y-2.5'>
          {shown.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              rules={data.rules}
              busy={ignore.isPending}
              defaultOpen={issue.model_name === props.modelName}
              onIgnore={(target, hours) =>
                ignore.mutate({ issue: target, hours })
              }
              onRestore={(target) =>
                ignore.mutate({ issue: target, restore: true })
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
