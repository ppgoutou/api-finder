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
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import dayjs from '@/lib/dayjs'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  type DiagnosisRules,
  kindLabel,
  type ModelIssue,
  percentText,
  SEVERITY_BADGE,
  severityLabel,
} from '../../lib/diagnosis'
import { issueReasons, issueSummary } from '../../lib/diagnosis-text'
import { IssueActions } from './issue-actions'
import { IssueEvidence } from './issue-evidence'
import { RecentStrip } from './recent-strip'

/** The hours an issue can be ignored for; 0 waits until its data changes. */
const IGNORE_HOURS = [24, 7 * 24, 0] as const

/** Stands for a figure the issue does not have, so its column still reads. */
const NO_DATA = (
  <span className='text-muted-foreground hidden lg:inline'>—</span>
)

/** One issue: closed its conclusion, open the data, the basis and the fix. */
export function IssueRow(props: {
  issue: ModelIssue
  rules: DiagnosisRules
  busy: boolean
  defaultOpen?: boolean
  onIgnore: (issue: ModelIssue, hours: number) => void
  onRestore: (issue: ModelIssue) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(props.defaultOpen ?? false)
  const issue = props.issue
  const evidence = issue.evidence
  const summary = issueSummary(issue, t)
  const total = evidence.successes + evidence.failures
  const ignored = issue.status === 'ignored'
  const ignoreLabel = (hours: number) => {
    if (hours === 0) return t('Until the data changes')
    return hours === 24 ? t('24 hours') : t('7 days')
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'bg-card overflow-hidden rounded-lg border',
        open && 'border-brand/40'
      )}
    >
      <CollapsibleTrigger
        className={cn(
          'group hover:bg-muted/50 focus-visible:ring-ring/50 grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-inset lg:grid-cols-[5rem_minmax(0,3fr)_minmax(0,5fr)_7.5rem_6rem_9rem_auto]',
          open && 'bg-brand/5 hover:bg-brand/10'
        )}
      >
        <span>
          <StatusBadge
            size='lg'
            copyable={false}
            variant={SEVERITY_BADGE[issue.severity]}
            label={severityLabel(issue.severity, t)}
          />
        </span>
        <span className='flex min-w-0 flex-col gap-0.5'>
          <span className='font-semibold break-words'>{issue.model_name}</span>
          {issue.channel_name && (
            <span className='text-muted-foreground text-xs'>
              {issue.channel_name}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className='text-muted-foreground size-4 transition-transform group-data-[panel-open]:rotate-180 lg:order-last'
        />
        <span className='col-span-3 flex min-w-0 flex-col gap-0.5 lg:col-span-1'>
          <span className='font-medium'>{summary.title}</span>
          <span className='text-muted-foreground text-xs'>
            {summary.advice}
          </span>
        </span>
        <span className='col-span-3 flex flex-wrap items-center gap-x-4 gap-y-2 lg:contents'>
          <span>
            <StatusBadge
              copyable={false}
              variant='neutral'
              label={kindLabel(issue.kind, t)}
            />
          </span>
          <span className='flex flex-col tabular-nums'>
            {total === 0 && NO_DATA}
            {total > 0 && (
              <>
                <span
                  className={cn(
                    'font-semibold',
                    issue.severity === 'critical' && 'text-destructive'
                  )}
                >
                  {percentText(evidence.successes, total)}
                </span>
                <span className='text-muted-foreground text-xs'>
                  {formatNumber(evidence.successes)} / {formatNumber(total)}
                </span>
              </>
            )}
          </span>
          <span>
            {evidence.recent ? (
              <RecentStrip recent={evidence.recent} />
            ) : (
              NO_DATA
            )}
          </span>
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className='grid gap-6 border-t px-4 py-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-8'>
          <IssueEvidence issue={issue} />
          <div className='min-w-0 space-y-6 text-sm'>
            <section className='space-y-2.5'>
              <h3 className='font-semibold'>{t('Why it was raised')}</h3>
              <ul className='list-disc space-y-1.5 pl-4'>
                {issueReasons(issue, props.rules, t).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
                <li>
                  {t('First seen {{time}}', {
                    time: dayjs.unix(issue.first_seen_at).format('MM-DD HH:mm'),
                  })}
                </li>
              </ul>
            </section>
            <section className='space-y-2.5'>
              <h3 className='font-semibold'>{t('What to do')}</h3>
              <p>{summary.advice}</p>
              <IssueActions issue={issue} />
            </section>
            {ignored ? (
              <section className='space-y-2.5'>
                <h3 className='font-semibold'>{t('Ignored')}</h3>
                <p>
                  {issue.ignored_until > 0
                    ? t('Shows again {{time}}, or sooner if it gets worse', {
                        time: dayjs
                          .unix(issue.ignored_until)
                          .format('MM-DD HH:mm'),
                      })
                    : t('Shows again when its data changes')}
                </p>
                <Button
                  variant='outline'
                  disabled={props.busy}
                  onClick={() => props.onRestore(issue)}
                >
                  {t('Show it again')}
                </Button>
              </section>
            ) : (
              <section className='space-y-2.5'>
                <h3 className='font-semibold'>{t('Ignore for now')}</h3>
                <div className='flex flex-wrap gap-2'>
                  {IGNORE_HOURS.map((hours) => (
                    <Button
                      key={hours}
                      variant='outline'
                      disabled={props.busy}
                      onClick={() => props.onIgnore(issue, hours)}
                    >
                      {ignoreLabel(hours)}
                    </Button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
