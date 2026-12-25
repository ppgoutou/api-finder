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
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronUp,
  Settings2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  CARD_RATE_TEXT_CLASS,
  cardRateGrade,
  formatCardLatency,
} from '@/features/pricing/lib/card-performance'
import { formatNumber, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

import { ROUTE_MODES } from '../lib/route-modes'
import {
  routeLineRanks,
  routeModeOfGroup,
  sortRouteLines,
} from '../lib/route-order'
import { ROUTE_ROW_GAP, ROUTE_ROW_GRID } from '../lib/route-row'
import {
  marginPercent,
  modelRouteHours,
  routeGenerationTime,
  routeMarginFloor,
  routeMarginSummary,
  routeSuccessRate,
  sumRouteHours,
} from '../lib/route-stats'
import type {
  ModelRoute,
  ModelRouteLine,
  ModelRouteLineView,
  ModelRouteView,
} from '../types'
import { ModelRouteSettingsDialog } from './dialogs/model-route-settings-dialog'
import { ModelRouteSpecTable } from './model-route-spec-table'
import { RouteHourlyBars } from './route-hourly-bars'

/**
 * The route being edited: the saved lines in order, then the lines the route
 * does not list yet, by channel priority.
 */
function draftOf(
  view: ModelRouteView
): ModelRoute & { lines: ModelRouteLine[] } {
  // A line alone in its groups has nothing to route, and a line whose
  // channel no longer serves the model drops out.
  const routable = view.lines.filter((line) => line.routable)
  const saved = (view.route.lines ?? []).filter((item) =>
    routable.some((line) => line.channel_id === item.channel_id)
  )
  const unlisted = routable
    .filter(
      (line) => !saved.some((item) => item.channel_id === line.channel_id)
    )
    .sort((a, b) => b.priority - a.priority || a.channel_id - b.channel_id)
    .map((line) => ({ channel_id: line.channel_id }))
  const lines = [...saved, ...unlisted]
  // A group can only turn off a line the route lists.
  const groupRoutes = Object.fromEntries(
    Object.entries(view.route.group_routes ?? {}).map(([group, rule]) => [
      group,
      {
        ...rule,
        off: rule.off?.filter((id) =>
          lines.some((line) => line.channel_id === id)
        ),
      },
    ])
  )
  return {
    mode: view.route.mode,
    lines,
    min_margin_percent: view.route.min_margin_percent,
    group_routes: Object.keys(groupRoutes).length ? groupRoutes : undefined,
    session_mode: view.route.session_mode,
    retry_times: view.route.retry_times,
    max_wait_seconds: view.route.max_wait_seconds,
  }
}

/** The tiers a line can be put in; the server takes no more. */
const MAX_TIER = 9

/** The colour of a success rate, muted without requests. */
function rateTextClass(rate: number): string {
  if (Number.isNaN(rate)) return 'text-muted-foreground'
  return CARD_RATE_TEXT_CLASS[cardRateGrade(rate)]
}

/**
 * One model's route as a row that opens: closed it sums up the mode, the
 * last 24 hours and the margins; open it lists each supplier line with its
 * results by hour and share of requests, and the price and margin at every
 * priced option. The mode, margin floor and group routes are set in a
 * dialog. Admin only: it shows supply prices.
 */
export function ModelRouteCard(props: {
  view: ModelRouteView
  saving: boolean
  /** The user group whose prices and margins are shown. */
  group: string
  /** The routing settings' margin floor, which a blank model floor follows. */
  defaultMinMargin?: number
  /** The routing settings' retries and longest wait, followed the same way. */
  defaultRetryTimes?: number
  defaultMaxWait?: number
  /** Starts open, for a page that shows this model alone. */
  defaultOpen?: boolean
  onSave: (route: ModelRoute, onSaved?: () => void) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(props.defaultOpen ?? false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [draft, setDraft] = useState(() => draftOf(props.view))
  const [savedFrom, setSavedFrom] = useState(props.view)
  if (savedFrom !== props.view) {
    // A refreshed route replaces the draft.
    setSavedFrom(props.view)
    setDraft(draftOf(props.view))
  }
  const view = props.view
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(view))
  const byId = new Map(view.lines.map((line) => [line.channel_id, line]))
  const rows = draft.lines
  const mode =
    ROUTE_MODES.find((item) => item.value === draft.mode) ?? ROUTE_MODES[0]
  const groups = view.orders.map((item) => item.group)
  // The group whose order the lines are listed in: the one picked for the
  // prices, or the first one with an order when that one has none.
  const orderGroup = groups.includes(props.group) ? props.group : groups[0]
  const ranks = routeLineRanks(view, draft, orderGroup)

  const hours = modelRouteHours(view)
  const totals = sumRouteHours(hours)
  const rate = routeSuccessRate(totals)
  const floor = routeMarginFloor(view, props.defaultMinMargin)
  const margins = routeMarginSummary(view, props.group, floor)
  const pausedCount = (view.route.lines ?? []).filter((l) => l.off).length
  const disabledCount = view.lines.filter(
    (line) => line.routable && !line.enabled
  ).length

  const update = (channelId: number, change: Partial<ModelRouteLine>) =>
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line) =>
        line.channel_id === channelId ? { ...line, ...change } : line
      ),
    }))
  const move = (index: number, step: number) =>
    setDraft((current) => {
      const lines = [...current.lines]
      const [line] = lines.splice(index, 1)
      lines.splice(index + step, 0, line)
      return { ...current, lines }
    })
  const lineName = (id: number) => byId.get(id)?.channel_name ?? `#${id}`
  const exclusive = view.lines.filter((line) => !line.routable)

  // Groups whose attempts go in the same order share one line of text.
  const orders = new Map<string, string[]>()
  for (const item of view.orders) {
    const text =
      item.order.map((tier) => tier.map(lineName).join(' / ')).join(' → ') ||
      t('No line available')
    orders.set(text, [...(orders.get(text) ?? []), item.group])
  }

  type Row = { line: ModelRouteLine; view: ModelRouteLineView; index: number }
  const data: Row[] = sortRouteLines(view, draft, orderGroup).flatMap(
    (line) => {
      const lineView = byId.get(line.channel_id)
      return lineView
        ? [{ line, view: lineView, index: rows.indexOf(line) }]
        : []
    }
  )
  // The shortest average among the lines that have generation times.
  const averages = data.flatMap((row) => {
    const time = routeGenerationTime(row.view.hourly)
    return time ? [time.average] : []
  })
  const timedLines = averages.length
  const fastest = timedLines > 0 ? Math.min(...averages) : undefined
  const weightColumn: StaticDataTableColumn<Row> = {
    id: 'weight',
    header: t('Weight'),
    cell: (row) => (
      <Input
        type='number'
        min={0}
        className='h-8 w-20'
        aria-label={t('Weight')}
        value={row.line.weight ?? 0}
        onChange={(event) =>
          update(row.line.channel_id, {
            weight: Math.max(0, Math.floor(Number(event.target.value) || 0)),
          })
        }
      />
    ),
  }
  const tierItems = Array.from({ length: MAX_TIER }, (_, index) => ({
    value: String(index + 1),
    label: t('Route tier {{tier}}', { tier: index + 1 }),
  }))
  const tierColumn: StaticDataTableColumn<Row> = {
    id: 'tier',
    header: t('Route tier'),
    cell: (row) => (
      <Select
        value={String(row.line.tier ?? 1)}
        items={tierItems}
        onValueChange={(value) => {
          if (value) update(row.line.channel_id, { tier: Number(value) })
        }}
      >
        <SelectTrigger
          size='sm'
          className='w-24'
          aria-label={t('Tier of {{name}}', { name: row.view.channel_name })}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {tierItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ),
  }
  // A group's own mode reads the same tiers and weights.
  const usedModes = new Set([
    draft.mode,
    ...Object.values(draft.group_routes ?? {}).map((rule) => rule.mode),
  ])
  const columns: StaticDataTableColumn<Row>[] = [
    {
      id: 'rank',
      // The number is one group's when the groups go in different orders.
      header:
        orders.size > 1
          ? t('Priority of group {{group}}', { group: orderGroup })
          : t('Priority'),
      cell: (row) => {
        const place = ranks.get(row.line.channel_id)
        if (!place) return <span className='text-muted-foreground'>—</span>
        let note = place.rank === 1 ? t('Tried first') : ''
        if (place.shared) note = t('Shared by weight')
        return (
          <div className='flex flex-col gap-0.5'>
            <span className='text-body-lg leading-tight font-bold tabular-nums'>
              {place.rank}
            </span>
            {note && (
              <span className='text-muted-foreground text-xs'>{note}</span>
            )}
          </div>
        )
      },
    },
    {
      id: 'line',
      header: t('Supplier line'),
      cell: (row) => (
        <div className='space-y-1'>
          <div className='font-medium'>{row.view.channel_name}</div>
          <div className='text-muted-foreground text-xs'>
            {t('Groups: {{groups}}', { groups: row.view.groups.join(', ') })}
          </div>
          <div className='flex flex-wrap gap-1'>
            {!row.view.enabled && (
              <StatusBadge
                size='sm'
                variant='neutral'
                copyable={false}
                label={t('Channel disabled')}
              />
            )}
            {row.line.off && (
              <StatusBadge
                size='sm'
                variant='warning'
                copyable={false}
                label={t('Paused')}
              />
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'success',
      header: t('Success in 24 hours'),
      cell: (row) => {
        const lineTotals = sumRouteHours(row.view.hourly)
        if (lineTotals.total === 0) {
          return <span className='text-muted-foreground'>—</span>
        }
        const lineRate = routeSuccessRate(lineTotals)
        return (
          <div className='flex flex-col gap-0.5'>
            <span
              className={cn(
                'text-body-lg leading-tight font-bold tabular-nums',
                rateTextClass(lineRate)
              )}
            >
              {formatPercent(lineRate)}
            </span>
            <span className='text-muted-foreground text-xs tabular-nums'>
              {t('{{successes}} / {{total}} succeeded', lineTotals)}
            </span>
          </div>
        )
      },
    },
    {
      id: 'hourly',
      header: t('By hour, oldest first'),
      cell: (row) => (
        <RouteHourlyBars
          details
          hours={row.view.hourly ?? []}
          label={t('Success of {{name}} by hour over 24 hours', {
            name: row.view.channel_name,
          })}
        />
      ),
    },
    {
      id: 'time',
      header: t('Average generation time'),
      cell: (row) => {
        const time = routeGenerationTime(row.view.hourly)
        if (!time) return <span className='text-muted-foreground'>—</span>
        const behind = Math.round(time.average) - Math.round(fastest ?? 0)
        return (
          <div className='flex flex-col gap-0.5'>
            <span className='flex flex-wrap items-center gap-x-2'>
              <span className='text-body-lg leading-tight font-bold tabular-nums'>
                {formatCardLatency(time.average * 1000, t)}
              </span>
              {timedLines > 1 && behind <= 0 && (
                <StatusBadge
                  size='sm'
                  variant='info'
                  copyable={false}
                  label={t('Fastest')}
                />
              )}
              {timedLines > 1 && behind > 0 && (
                <span className='text-warning text-xs'>
                  {t('{{time}} slower', {
                    time: formatCardLatency(behind * 1000, t),
                  })}
                </span>
              )}
            </span>
            <span className='text-muted-foreground text-xs tabular-nums'>
              {t('Slowest {{time}} · {{tasks}} finished tasks', {
                time: formatCardLatency(time.slowest * 1000, t),
                tasks: formatNumber(time.tasks),
              })}
            </span>
          </div>
        )
      },
    },
    {
      id: 'share',
      header: t('Share of requests'),
      cell: (row) => {
        const lineTotal = sumRouteHours(row.view.hourly).total
        if (totals.total === 0) {
          return <span className='text-muted-foreground'>—</span>
        }
        const share = Math.round((lineTotal / totals.total) * 100)
        return (
          <div className='flex items-center gap-2'>
            <Progress
              value={share}
              className='w-16'
              aria-label={t('Share of requests of {{name}}', {
                name: row.view.channel_name,
              })}
            />
            <span className='tabular-nums'>{formatPercent(share)}</span>
          </div>
        )
      },
    },
    ...(usedModes.has('tiered') ? [tierColumn] : []),
    ...(usedModes.has('weighted') || usedModes.has('tiered')
      ? [weightColumn]
      : []),
    {
      id: 'use',
      header: t('Use'),
      cell: (row) => (
        <Switch
          aria-label={t('Use {{name}}', { name: row.view.channel_name })}
          checked={!row.line.off}
          onCheckedChange={(checked) =>
            update(row.line.channel_id, { off: checked ? undefined : true })
          }
        />
      ),
    },
    {
      id: 'order',
      header: '',
      cell: (row) =>
        routeModeOfGroup(draft, orderGroup) === 'failover' && (
          <div className='flex gap-1'>
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={t('Move up')}
              disabled={row.index === 0}
              onClick={() => move(row.index, -1)}
            >
              <ArrowUp aria-hidden className='size-4' />
            </Button>
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={t('Move down')}
              disabled={row.index === rows.length - 1}
              onClick={() => move(row.index, 1)}
            >
              <ArrowDown aria-hidden className='size-4' />
            </Button>
          </div>
        ),
    },
  ]

  let marginText = '—'
  if (margins.min !== undefined && margins.max !== undefined) {
    const low = formatPercent(marginPercent(margins.min))
    const high = formatPercent(marginPercent(margins.max))
    marginText = low === high ? low : `${low} – ${high}`
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-slot='route-row'
      className={cn(
        'bg-card overflow-hidden rounded-lg border',
        open && 'border-brand/40'
      )}
    >
      <div
        className={cn(
          'hover:bg-muted/50 flex flex-wrap items-center gap-y-2 pr-4',
          ROUTE_ROW_GRID,
          ROUTE_ROW_GAP,
          open && 'bg-brand/5 hover:bg-brand/10'
        )}
      >
        <CollapsibleTrigger
          title={open ? t('Collapse') : t('Expand')}
          className={cn(
            // A pressed button shrinks; on a whole row that shifts every
            // column of text sideways.
            'group flex active:transform-none! min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-y-2 py-3 pl-4 text-left text-sm xl:col-span-7 xl:grid xl:grid-cols-subgrid',
            ROUTE_ROW_GAP
          )}
        >
          <span className='flex min-w-40 flex-1 items-center gap-3 xl:min-w-0'>
            <span className='bg-background group-hover:border-foreground/40 flex size-7 shrink-0 items-center justify-center rounded-md border'>
              <ChevronRight
                aria-hidden
                className='size-4 group-data-[panel-open]:rotate-90'
              />
            </span>
            <span
              className='truncate font-mono font-semibold'
              title={view.model_name}
            >
              {view.model_name}
            </span>
          </span>
          <span className='shrink-0'>
            <StatusBadge
              size='sm'
              variant='info'
              copyable={false}
              label={t(mode.label)}
            />
          </span>
          <span className='shrink-0'>
            {t('{{count}} lines', { count: rows.length })}
          </span>
          <span className='flex shrink-0 items-center gap-2 xl:min-w-0 xl:shrink'>
            <span
              className={cn(
                'w-14 font-semibold tabular-nums',
                rateTextClass(rate)
              )}
            >
              {Number.isNaN(rate) ? '—' : formatPercent(rate)}
            </span>
            <RouteHourlyBars
              hours={hours}
              label={t('Success of {{name}} by hour over 24 hours', {
                name: view.model_name,
              })}
              className='xl:max-w-64 xl:min-w-0 xl:flex-1'
            />
          </span>
          <span className='shrink-0 tabular-nums xl:text-right'>
            {formatNumber(totals.total)}
            <span className='text-muted-foreground xl:hidden'>
              {' '}
              {t('requests in 24 hours')}
            </span>
          </span>
          <span
            className={cn(
              'shrink-0 tabular-nums',
              margins.belowFloor > 0 && 'text-destructive font-semibold'
            )}
          >
            {marginText}
          </span>
          <span className='flex flex-wrap gap-1'>
            {margins.belowFloor > 0 && (
              <StatusBadge
                size='sm'
                variant='danger'
                copyable={false}
                label={t('{{count}} under minimum margin', {
                  count: margins.belowFloor,
                })}
              />
            )}
            {pausedCount > 0 && (
              <StatusBadge
                size='sm'
                variant='warning'
                copyable={false}
                label={t('{{count}} paused', { count: pausedCount })}
              />
            )}
            {disabledCount > 0 && (
              <StatusBadge
                size='sm'
                variant='neutral'
                copyable={false}
                label={t('{{count}} channels disabled', {
                  count: disabledCount,
                })}
              />
            )}
          </span>
        </CollapsibleTrigger>
        <span className='flex justify-end'>
          <Button
            variant='outline'
            size='sm'
            aria-label={t('Route settings of {{name}}', {
              name: view.model_name,
            })}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 aria-hidden className='size-4' />
            {t('Settings')}
          </Button>
        </span>
      </div>
      {settingsOpen && (
        <ModelRouteSettingsDialog
          modelName={view.model_name}
          route={draft}
          groups={groups}
          lines={byId}
          defaultMinMargin={props.defaultMinMargin}
          defaultRetryTimes={props.defaultRetryTimes}
          defaultMaxWait={props.defaultMaxWait}
          saving={props.saving}
          onSave={(route) => props.onSave(route, () => setSettingsOpen(false))}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {/* Tables slide their rows in on mount, which makes the text shake each
          time the row opens. */}
      <CollapsibleContent className='[&_tbody_tr]:animate-none!'>
        <div className='space-y-4 border-t px-4 py-4'>
          <div className='flex flex-wrap items-start justify-between gap-3'>
            <div className='text-muted-foreground min-w-0 flex-1 space-y-1 text-sm'>
              <p>{t(mode.hint)}</p>
              {dirty ? (
                <p>{t('Save to see the new order')}</p>
              ) : (
                [...orders].map(([text, orderGroups]) => (
                  <p key={text}>
                    {t('Order now for group {{group}}', {
                      group: orderGroups.join(', '),
                    })}
                    : <span className='text-foreground'>{text}</span>
                  </p>
                ))
              )}
              <p>
                {t('Minimum margin')}:{' '}
                <span className='text-foreground'>
                  {formatPercent(marginPercent(floor))}
                </span>{' '}
                {view.route.min_margin_percent === undefined
                  ? t('(follows the routing settings)')
                  : t('(set for this model)')}
                {' · '}
                {t('Refused for margin in 24 hours')}:{' '}
                <span className='text-foreground'>
                  {formatNumber(view.refusals_24h ?? 0)}
                </span>
              </p>
            </div>
            <Button
              size='sm'
              disabled={!dirty || props.saving}
              onClick={() => props.onSave(draft)}
            >
              {t('Save')}
            </Button>
          </div>
          <StaticDataTable
            tableClassName='text-sm'
            headerRowClassName='hover:bg-transparent'
            data={data}
            getRowKey={(row) => String(row.line.channel_id)}
            columns={columns}
          />
          <p className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs'>
            <LegendDot className='bg-uptime-up' label='≥ 95%' />
            <LegendDot className='bg-uptime-degraded' label='80% – 95%' />
            <LegendDot className='bg-uptime-down' label='< 80%' />
            <LegendDot
              className='bg-muted-foreground/20'
              label={t('No requests this hour')}
            />
          </p>
          <ModelRouteSpecTable
            specs={view.specs ?? []}
            lines={data.map((row) => row.view)}
            group={props.group}
            groupRatio={view.group_ratios?.[props.group] ?? 1}
            floor={floor}
            example={view.cost_example}
            cardsAlone={view.cards_alone}
          />
          {exclusive.length > 0 && (
            <p className='text-muted-foreground text-sm'>
              {t('Not routed, the only line of its group')}:{' '}
              {exclusive
                .map(
                  (line) => `${line.channel_name} (${line.groups.join(', ')})`
                )
                .join('; ')}
            </p>
          )}
          <div className='flex justify-center'>
            <Button
              variant='ghost'
              size='sm'
              className='text-muted-foreground'
              onClick={(event) => {
                setOpen(false)
                event.currentTarget
                  .closest('[data-slot="route-row"]')
                  ?.scrollIntoView({ block: 'nearest' })
              }}
            >
              <ChevronUp aria-hidden className='size-4' />
              {t('Collapse')}
            </Button>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function LegendDot(props: { className: string; label: string }) {
  return (
    <span className='flex items-center gap-1.5'>
      <span
        aria-hidden
        className={cn('size-2.5 rounded-[2px]', props.className)}
      />
      {props.label}
    </span>
  )
}
