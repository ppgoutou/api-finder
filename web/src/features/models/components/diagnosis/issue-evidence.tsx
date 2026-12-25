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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useIssueMoney } from '../../hooks/use-issue-money'
import {
  type IssueCardMargin,
  type IssueLine,
  type IssueMargin,
  type IssuePrice,
  type IssueReason,
  marginText,
  minutesText,
  type ModelIssue,
  percentText,
} from '../../lib/diagnosis'
import { RouteHourlyBars } from '../route-hourly-bars'

function Block(props: { title: string; children: ReactNode }) {
  return (
    <section className='min-w-0 space-y-2.5'>
      <h3 className='text-sm font-semibold'>{props.title}</h3>
      {props.children}
    </section>
  )
}

function ReasonTable(props: { reasons: IssueReason[] }) {
  const { t } = useTranslation()
  const total = props.reasons.reduce((sum, reason) => sum + reason.count, 0)
  const columns: StaticDataTableColumn<IssueReason>[] = [
    {
      id: 'text',
      header: t('Supplier’s text'),
      cellClassName: 'whitespace-normal',
      cell: (row) => (
        <div className='max-w-prose min-w-48 break-words'>
          <span>{row.text || '—'}</span>
          {row.ours && (
            <span className='text-warning ml-2 text-xs'>{t('Our side')}</span>
          )}
        </div>
      ),
    },
    {
      id: 'count',
      header: t('Times'),
      cellClassName: 'tabular-nums',
      cell: (row) => formatNumber(row.count),
    },
    {
      id: 'share',
      header: t('Share'),
      cellClassName: 'tabular-nums',
      cell: (row) => percentText(row.count, total),
    },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={props.reasons}
      getRowKey={(row) => row.text}
    />
  )
}

function LineTable(props: { lines: IssueLine[]; current: number }) {
  const { t } = useTranslation()
  const state = (line: IssueLine) => {
    if (!line.enabled) return t('Channel disabled')
    if (line.paused) return t('Paused')
    return t('In use')
  }
  const columns: StaticDataTableColumn<IssueLine>[] = [
    {
      id: 'line',
      header: t('Supplier line'),
      cell: (row) => (
        <span
          className={cn(row.channel_id === props.current && 'font-semibold')}
        >
          {row.channel_name}
        </span>
      ),
    },
    {
      id: 'success',
      header: t('Success in 24 hours'),
      cellClassName: 'tabular-nums',
      cell: (row) =>
        row.total > 0
          ? `${percentText(row.successes, row.total)} · ${row.successes} / ${row.total}`
          : '—',
    },
    {
      id: 'time',
      header: t('Median time'),
      cellClassName: 'tabular-nums',
      cell: (row) =>
        row.median_seconds > 0 ? minutesText(row.median_seconds, t) : '—',
    },
    { id: 'state', header: t('Status'), cell: state },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={props.lines}
      getRowKey={(row) => row.channel_id}
    />
  )
}

function MarginTable(props: { margins: IssueMargin[]; floor: number }) {
  const { t } = useTranslation()
  const columns: StaticDataTableColumn<IssueMargin>[] = [
    { id: 'group', header: t('User group'), cell: (row) => row.group },
    {
      id: 'spec',
      header: t('Lowest option'),
      cell: (row) => row.spec || t('All requests'),
    },
    {
      id: 'margin',
      header: t('Margin now'),
      cellClassName: (row) =>
        cn(
          'tabular-nums',
          row.margin < props.floor && 'text-destructive font-semibold'
        ),
      cell: (row) => marginText(row.margin),
    },
    {
      id: 'floor',
      header: t('Floor'),
      cellClassName: 'tabular-nums',
      cell: () => marginText(props.floor),
    },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={props.margins}
      getRowKey={(row) => row.group}
    />
  )
}

function CardMarginTable(props: { margins: IssueCardMargin[]; floor: number }) {
  const { t } = useTranslation()
  const columns: StaticDataTableColumn<IssueCardMargin>[] = [
    {
      id: 'spec',
      header: t('Option'),
      cell: (row) => row.spec || t('All requests'),
    },
    {
      id: 'cards',
      header: t('Cards per video'),
      cellClassName: 'tabular-nums',
      cell: (row) => formatNumber(row.cards),
    },
    {
      id: 'margin',
      header: t('Margin now'),
      cellClassName: (row) =>
        cn(
          'tabular-nums',
          row.margin < props.floor && 'text-destructive font-semibold'
        ),
      cell: (row) => marginText(row.margin),
    },
    {
      id: 'floor',
      header: t('Floor'),
      cellClassName: 'tabular-nums',
      cell: () => marginText(props.floor),
    },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={props.margins}
      getRowKey={(row) => row.spec}
    />
  )
}

function PriceTable(props: { prices: IssuePrice[] }) {
  const { t } = useTranslation()
  const money = useIssueMoney()
  const columns: StaticDataTableColumn<IssuePrice>[] = [
    {
      id: 'tier',
      header: t('Tier'),
      cell: (row) => row.tier || t('Per request'),
    },
    {
      id: 'field',
      header: t('Unit'),
      cell: (row) => (row.field ? t(row.field) : '—'),
    },
    {
      id: 'before',
      header: t('Last handled'),
      cellClassName: 'font-mono',
      cell: (row) => money(row.before),
    },
    {
      id: 'after',
      header: t('Supplier now'),
      cellClassName: 'font-mono',
      cell: (row) =>
        row.after === null ? (
          <span className='text-destructive'>{t('Removed')}</span>
        ) : (
          money(row.after)
        ),
    },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={props.prices}
      getRowKey={(row) => `${row.tier}/${row.field}`}
    />
  )
}

/** The data an issue rests on, whatever parts its topic filled. */
export function IssueEvidence(props: { issue: ModelIssue }) {
  const { t } = useTranslation()
  const evidence = props.issue.evidence
  const errorTopic = props.issue.kind === 'error'
  return (
    <div className='min-w-0 space-y-6'>
      {evidence.hours && (
        <Block title={t('Last 24 hours, by hour')}>
          <RouteHourlyBars
            details
            hours={evidence.hours}
            label={t('Success of {{name}} by hour over 24 hours', {
              name: props.issue.channel_name,
            })}
            className='flex-wrap'
          />
        </Block>
      )}
      {evidence.reasons && evidence.reasons.length > 0 && (
        <Block title={errorTopic ? t('Error texts') : t('Why they failed')}>
          <ReasonTable reasons={evidence.reasons} />
        </Block>
      )}
      {evidence.user_text && (
        <Block title={t('What customers read now')}>
          <p className='bg-muted rounded-md px-3 py-2 text-sm'>
            {t(evidence.user_text.key, evidence.user_text.params)}
          </p>
        </Block>
      )}
      {evidence.margins && (
        <Block title={t('Margin by user group')}>
          <MarginTable margins={evidence.margins} floor={evidence.floor ?? 0} />
        </Block>
      )}
      {evidence.card_margins && evidence.card_margins.length > 0 && (
        <Block title={t('Margin on video cards')}>
          <CardMarginTable
            margins={evidence.card_margins}
            floor={evidence.floor ?? 0}
          />
        </Block>
      )}
      {evidence.prices && evidence.prices.length > 0 && (
        <Block title={t('What the supplier changed')}>
          <PriceTable prices={evidence.prices} />
        </Block>
      )}
      {evidence.lines && evidence.lines.length > 0 && (
        <Block title={t('Lines compared')}>
          <LineTable lines={evidence.lines} current={props.issue.channel_id} />
        </Block>
      )}
    </div>
  )
}
