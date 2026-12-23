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

import { Timer } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  binLiveProgress,
  LIVE_BIN_SIZES,
  liveStages,
  type LiveBinSize,
} from '../../lib/live'
import type { LiveTaskModel, LiveTasks } from '../../types'

type LiveProgressView = 'distribution' | 'stages'

const AXIS_TICKS = [0, 20, 40, 60, 80, 100]
// The queue lane sits before 0% and takes this share of the plot's width.
const QUEUE_LANE = 12
const NUMBER_CELL = 'w-14 text-right font-mono tabular-nums'

/** Left edge of a progress value inside the plot, in percent of its width. */
function plotLeft(progress: number) {
  return QUEUE_LANE + (progress * (100 - QUEUE_LANE)) / 100
}

function hatch(color: string) {
  return `repeating-linear-gradient(135deg, ${color} 0 3px, color-mix(in srgb, ${color} 55%, transparent) 3px 6px)`
}

function LiveDistributionPlot(props: {
  model: LiveTaskModel
  name: string
  color: string
  binSize: LiveBinSize
}) {
  const { t } = useTranslation()
  const bins = binLiveProgress(props.model, props.binSize)
  const peak = Math.max(1, props.model.queued, ...bins.map((bin) => bin.count))
  const height = (count: number) => `${30 + (70 * count) / peak}%`
  const width = (props.binSize * (100 - QUEUE_LANE)) / 100
  const wide = props.binSize >= 5

  return (
    <div
      role='img'
      aria-label={t('{{model}}: {{queued}} queued, {{running}} generating', {
        model: props.name,
        queued: props.model.queued,
        running: props.model.running,
      })}
      className='relative h-10 border-b'
    >
      {AXIS_TICKS.map((tick) => (
        <span
          key={tick}
          className='border-border absolute inset-y-0 border-l border-dashed'
          style={{ left: `${plotLeft(tick)}%` }}
        />
      ))}
      {props.model.queued > 0 && (
        <span
          title={t('Queued: {{count}}', { count: props.model.queued })}
          className='absolute bottom-0 flex items-center justify-center rounded-t-sm text-xs font-semibold text-white'
          style={{
            left: '2%',
            width: `${QUEUE_LANE - 6}%`,
            height: height(props.model.queued),
            backgroundImage: hatch(props.color),
          }}
        >
          {props.model.queued > 1 ? props.model.queued : null}
        </span>
      )}
      {bins.map((bin) => (
        <span
          key={bin.start}
          title={t('{{from}}% to {{to}}%: {{count}} tasks', {
            from: bin.start,
            to: bin.start + props.binSize - 1,
            count: bin.count,
          })}
          className='absolute bottom-0 flex items-center justify-center rounded-t-sm text-xs font-semibold text-white'
          style={{
            left: `calc(${plotLeft(bin.start)}% + 1px)`,
            width: `calc(${width}% - 2px)`,
            height: height(bin.count),
            backgroundColor: props.color,
          }}
        >
          {wide && bin.count > 1 ? bin.count : null}
          {bin.overdue > 0 && (
            <span
              title={t('{{count}} over 5 minutes', { count: bin.overdue })}
              className='bg-warning ring-card absolute -top-3 left-1/2 size-2 -translate-x-1/2 rounded-full ring-2'
            />
          )}
        </span>
      ))}
    </div>
  )
}

function LiveStageBar(props: {
  model: LiveTaskModel
  name: string
  color: string
  largest: number
}) {
  const { t } = useTranslation()
  const stages = liveStages(props.model)
  const segments = [
    {
      key: 'queued',
      count: stages.queued,
      label: t('Queued'),
      style: { backgroundImage: hatch(props.color) },
    },
    {
      key: 'early',
      count: stages.early,
      label: t('Under half way'),
      style: {
        backgroundColor: `color-mix(in srgb, ${props.color} 55%, transparent)`,
      },
    },
    {
      key: 'late',
      count: stages.late,
      label: t('Half way or more'),
      style: { backgroundColor: props.color },
    },
    {
      key: 'overdue',
      count: stages.overdue,
      label: t('Over 5 minutes'),
      className: 'bg-warning',
    },
  ].filter((segment) => segment.count > 0)
  const total = props.model.queued + props.model.running

  return (
    <div
      role='img'
      aria-label={t('{{model}}: {{queued}} queued, {{running}} generating', {
        model: props.name,
        queued: props.model.queued,
        running: props.model.running,
      })}
      className='flex h-7 gap-0.5'
      style={{ width: `${Math.max((total / props.largest) * 100, 8)}%` }}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          title={`${segment.label}: ${segment.count}`}
          className={`flex min-w-8 items-center justify-center rounded-sm text-xs font-semibold text-white ${segment.className ?? ''}`}
          style={{ flexGrow: segment.count, flexBasis: 0, ...segment.style }}
        >
          {segment.key === 'overdue' && (
            <Timer className='mr-0.5 size-3' aria-hidden='true' />
          )}
          {segment.count}
        </span>
      ))}
    </div>
  )
}

/** Where every unfinished task stands, one row per model. */
export function LiveProgressPanel(props: {
  tasks: LiveTasks | undefined
  loading: boolean
  colors: Map<string, string>
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [view, setView] = useState<LiveProgressView>('distribution')
  const [binSize, setBinSize] = useState<LiveBinSize>(5)
  const models = props.tasks?.models ?? []
  const largest = Math.max(
    1,
    ...models.map((model) => model.queued + model.running)
  )
  const fallbackColor = 'var(--muted-foreground)'

  let body
  if (props.loading) {
    body = (
      <div className='p-5'>
        <Skeleton className='h-56 w-full' />
      </div>
    )
  } else if (models.length === 0) {
    body = (
      <div className='text-muted-foreground flex h-56 items-center justify-center px-4 text-sm'>
        {t('No unfinished tasks right now')}
      </div>
    )
  } else {
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className='w-52 pl-5'>{t('Model')}</TableHead>
            <TableHead>
              {view === 'distribution' ? (
                <div className='text-muted-foreground relative h-4 text-xs font-normal'>
                  <span
                    className='absolute left-0 truncate'
                    style={{ width: `${QUEUE_LANE}%` }}
                  >
                    {t('Queue')}
                  </span>
                  {AXIS_TICKS.map((tick) => (
                    <span
                      key={tick}
                      className={cn(
                        'absolute',
                        tick === 100 && '-translate-x-full',
                        tick > 0 && tick < 100 && '-translate-x-1/2'
                      )}
                      style={{ left: `${plotLeft(tick)}%` }}
                    >
                      {tick}%
                    </span>
                  ))}
                </div>
              ) : (
                t('Tasks by stage')
              )}
            </TableHead>
            <TableHead className={NUMBER_CELL}>{t('Queued')}</TableHead>
            <TableHead className={NUMBER_CELL}>{t('Generating')}</TableHead>
            <TableHead className={`${NUMBER_CELL} pr-5`}>
              {t('Total')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {models.map((model) => {
            const name = model.model_name || t('Unknown model')
            const color = props.colors.get(model.model_name) ?? fallbackColor
            return (
              <TableRow key={model.model_name}>
                <TableCell className='w-52 pl-5'>
                  <span className='flex items-center gap-2 font-medium'>
                    <span
                      className='size-2.5 shrink-0 rounded-sm'
                      style={{ backgroundColor: color }}
                      aria-hidden='true'
                    />
                    <span className='truncate' title={name}>
                      {name}
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  {view === 'distribution' ? (
                    <LiveDistributionPlot
                      model={model}
                      name={name}
                      color={color}
                      binSize={binSize}
                    />
                  ) : (
                    <LiveStageBar
                      model={model}
                      name={name}
                      color={color}
                      largest={largest}
                    />
                  )}
                </TableCell>
                <TableCell className={NUMBER_CELL}>
                  {formatNumber(model.queued, locale)}
                </TableCell>
                <TableCell className={NUMBER_CELL}>
                  {formatNumber(model.running, locale)}
                </TableCell>
                <TableCell className={`${NUMBER_CELL} pr-5 font-semibold`}>
                  {formatNumber(model.queued + model.running, locale)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    )
  }

  return (
    <section className='bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border'>
      <div className='flex flex-wrap items-center justify-between gap-2 px-5 py-4'>
        <div className='flex flex-wrap items-baseline gap-x-2'>
          <h2 className='text-base font-semibold'>
            {t('Task progress distribution')}
          </h2>
          <span className='text-muted-foreground text-xs'>
            {t('{{models}} models, {{tasks}} tasks', {
              models: models.length,
              tasks: (props.tasks?.queued ?? 0) + (props.tasks?.running ?? 0),
            })}
          </span>
        </div>
        <Tabs
          value={view}
          onValueChange={(value) => setView(value as LiveProgressView)}
        >
          <TabsList aria-label={t('Progress view')}>
            <TabsTrigger value='distribution'>{t('Distribution')}</TabsTrigger>
            <TabsTrigger value='stages'>{t('Stage summary')}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {body}
      <div className='text-muted-foreground mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-5 py-3 text-xs'>
        {view === 'distribution' ? (
          <div className='flex items-center gap-2'>
            <span>{t('Bar width')}</span>
            <Tabs
              value={String(binSize)}
              onValueChange={(value) =>
                setBinSize(Number(value) as LiveBinSize)
              }
            >
              <TabsList aria-label={t('Bar width')}>
                {LIVE_BIN_SIZES.map((size) => (
                  <TabsTrigger key={size} value={String(size)}>
                    {size}%
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <span>{t('Bar height is the number of tasks')}</span>
          </div>
        ) : (
          <span>
            {t('Lighter is under half way, darker is half way or more')}
          </span>
        )}
        <div className='flex items-center gap-4'>
          <span className='flex items-center gap-1.5'>
            <span
              className='size-2.5 rounded-sm'
              style={{ backgroundImage: hatch(fallbackColor) }}
              aria-hidden='true'
            />
            {t('Queued')}
            <b className='text-foreground font-mono tabular-nums'>
              {formatNumber(props.tasks?.queued ?? 0, locale)}
            </b>
          </span>
          <span className='flex items-center gap-1.5'>
            {view === 'distribution' ? (
              <span
                className='bg-warning size-2 rounded-full'
                aria-hidden='true'
              />
            ) : (
              <Timer className='text-warning size-3.5' aria-hidden='true' />
            )}
            {t('Over 5 minutes')}
            <b className='text-foreground font-mono tabular-nums'>
              {formatNumber(props.tasks?.overdue ?? 0, locale)}
            </b>
          </span>
        </div>
      </div>
    </section>
  )
}
