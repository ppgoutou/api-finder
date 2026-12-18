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
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { TitledCard } from '@/components/ui/titled-card'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { ROUTE_MODES } from '../lib/route-modes'
import type {
  ModelRoute,
  ModelRouteGroup,
  ModelRouteLine,
  ModelRouteLineView,
  ModelRouteMode,
  ModelRouteView,
} from '../types'

/** The select value of the default mode, which the route stores as ''. */
const DEFAULT_MODE = 'default'

/** The select value of a group that follows the model's route. */
const FOLLOW_ROUTE = 'follow'

const MODES = ROUTE_MODES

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
  }
}

/**
 * One model's route: the mode the admin picks, its supplier lines with what
 * each costs and how it did lately, and the order attempts use them now.
 * Admin only: it shows supply prices.
 */
export function ModelRouteCard(props: {
  view: ModelRouteView
  saving: boolean
  /** The routing settings' margin floor, which a blank model floor follows. */
  defaultMinMargin?: number
  onSave: (route: ModelRoute) => void
}) {
  const { t } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const [draft, setDraft] = useState(() => draftOf(props.view))
  const [savedFrom, setSavedFrom] = useState(props.view)
  if (savedFrom !== props.view) {
    // A refreshed route replaces the draft.
    setSavedFrom(props.view)
    setDraft(draftOf(props.view))
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(props.view))
  const byId = new Map(props.view.lines.map((line) => [line.channel_id, line]))
  const rows = draft.lines
  const mode = MODES.find((item) => item.value === draft.mode) ?? MODES[0]
  const routed = draft.mode !== ''

  const groups = props.view.orders.map((item) => item.group)
  const setGroupRoute = (group: string, rule?: ModelRouteGroup) =>
    setDraft((current) => {
      const next = { ...current.group_routes }
      if (rule) next[group] = rule
      else delete next[group]
      return {
        ...current,
        group_routes: Object.keys(next).length ? next : undefined,
      }
    })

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
  const exclusive = props.view.lines.filter((line) => !line.routable)

  type Row = { line: ModelRouteLine; view: ModelRouteLineView; index: number }
  const data: Row[] = rows.flatMap((line, index) => {
    const view = byId.get(line.channel_id)
    return view ? [{ line, view, index }] : []
  })
  const columns: StaticDataTableColumn<Row>[] = [
    {
      id: 'line',
      header: t('Supplier line'),
      cell: (row) => (
        <div className='space-y-1'>
          <div className='font-medium'>{row.view.channel_name}</div>
          <div className='text-muted-foreground text-xs'>
            {t('Groups: {{groups}}', { groups: row.view.groups.join(', ') })}
          </div>
          {!row.view.enabled && (
            <StatusBadge
              size='sm'
              variant='neutral'
              label={t('Channel disabled')}
            />
          )}
        </div>
      ),
    },
    {
      id: 'cost',
      header: t('Reference cost'),
      cellClassName: 'font-mono',
      cell: (row) =>
        row.view.cost === undefined
          ? '—'
          : `${symbol}${(row.view.cost * rate).toFixed(4)}`,
    },
    {
      id: 'success',
      header: t('Recent success'),
      cellClassName: 'font-mono',
      cell: (row) => {
        const success = row.view.success
        if (success.total === 0) return '—'
        const value = Number(
          ((success.successes / success.total) * 100).toFixed(1)
        )
        return `${formatPercent(value)} (${success.successes}/${success.total})`
      },
    },
    {
      id: 'weight',
      header: draft.mode === 'weighted' ? t('Weight') : t('Channel priority'),
      cell: (row) =>
        draft.mode === 'weighted' ? (
          <Input
            type='number'
            min={0}
            className='h-8 w-20'
            aria-label={t('Weight')}
            value={row.line.weight ?? 0}
            onChange={(event) =>
              update(row.line.channel_id, {
                weight: Math.max(
                  0,
                  Math.floor(Number(event.target.value) || 0)
                ),
              })
            }
          />
        ) : (
          <span className='font-mono'>{row.view.priority}</span>
        ),
    },
    {
      id: 'use',
      header: t('Use'),
      cell: (row) => (
        <Switch
          aria-label={t('Use {{name}}', { name: row.view.channel_name })}
          disabled={!routed}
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
        draft.mode === 'failover' && (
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

  return (
    <TitledCard
      title={props.view.model_name}
      titleClassName='font-mono'
      description={
        props.view.cost_example
          ? t('Reference cost is for: {{example}}', {
              example: props.view.cost_example,
            })
          : undefined
      }
      action={
        <div className='flex items-center gap-2'>
          <Select
            value={draft.mode === '' ? DEFAULT_MODE : draft.mode}
            items={MODES.map((item) => ({
              value: item.value === '' ? DEFAULT_MODE : item.value,
              label: t(item.label),
            }))}
            onValueChange={(value) => {
              if (!value) return
              setDraft((current) => ({
                ...current,
                mode: (value === DEFAULT_MODE ? '' : value) as ModelRouteMode,
              }))
            }}
          >
            <SelectTrigger className='w-52' aria-label={t('Route mode')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODES.map((item) => (
                <SelectItem
                  key={item.value || DEFAULT_MODE}
                  value={item.value || DEFAULT_MODE}
                >
                  {t(item.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size='sm'
            disabled={!dirty || props.saving}
            onClick={() => props.onSave(draft)}
          >
            {t('Save')}
          </Button>
        </div>
      }
    >
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>{t(mode.hint)}</p>
        {routed && (
          <div className='flex flex-wrap items-center gap-2 text-sm'>
            <span>{t('Minimum margin for this model (%)')}</span>
            <Input
              type='number'
              min={0}
              max={90}
              className='h-8 w-24'
              aria-label={t('Minimum margin for this model (%)')}
              placeholder={
                props.defaultMinMargin === undefined
                  ? undefined
                  : String(props.defaultMinMargin)
              }
              value={draft.min_margin_percent ?? ''}
              onChange={(event) => {
                const raw = event.target.value.trim()
                setDraft((current) => ({
                  ...current,
                  min_margin_percent:
                    raw === ''
                      ? undefined
                      : Math.min(90, Math.max(0, Math.floor(Number(raw) || 0))),
                }))
              }}
            />
            <span className='text-muted-foreground'>
              {t('Blank follows the routing settings')}
            </span>
          </div>
        )}
        <StaticDataTable
          tableClassName='text-sm'
          headerRowClassName='hover:bg-transparent'
          data={data}
          getRowKey={(row) => String(row.line.channel_id)}
          columns={columns}
        />
        {dirty ? (
          <p className='text-muted-foreground text-sm'>
            {t('Save to see the new order')}
          </p>
        ) : (
          props.view.orders.map((item) => (
            <p key={item.group} className='text-sm'>
              <span className='text-muted-foreground'>
                {t('Order now for group {{group}}', { group: item.group })}
                :{' '}
              </span>
              {item.order
                .map((tier) => tier.map(lineName).join(' / '))
                .join(' → ') || t('No line available')}
            </p>
          ))
        )}
        {groups.length > 1 && (
          <div className='space-y-2'>
            <p className='text-sm font-medium'>{t('Route by group')}</p>
            {groups.map((group) => {
              const rule = draft.group_routes?.[group]
              let selected = FOLLOW_ROUTE
              if (rule) selected = rule.mode === '' ? DEFAULT_MODE : rule.mode
              const groupLines = rows.filter((line) =>
                byId.get(line.channel_id)?.groups.includes(group)
              )
              return (
                <div
                  key={group}
                  className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 py-2 text-sm'
                >
                  <span className='font-mono'>{group}</span>
                  <Select
                    value={selected}
                    items={[
                      { value: FOLLOW_ROUTE, label: t('Same as the route') },
                      ...MODES.map((item) => ({
                        value: item.value === '' ? DEFAULT_MODE : item.value,
                        label: t(item.label),
                      })),
                    ]}
                    onValueChange={(value) => {
                      if (!value) return
                      if (value === FOLLOW_ROUTE) {
                        setGroupRoute(group)
                        return
                      }
                      setGroupRoute(group, {
                        mode: (value === DEFAULT_MODE
                          ? ''
                          : value) as ModelRouteMode,
                        off: rule?.off,
                      })
                    }}
                  >
                    <SelectTrigger
                      className='h-8 w-52'
                      aria-label={t('Route mode of group {{group}}', {
                        group,
                      })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FOLLOW_ROUTE}>
                        {t('Same as the route')}
                      </SelectItem>
                      {MODES.map((item) => (
                        <SelectItem
                          key={item.value || DEFAULT_MODE}
                          value={item.value || DEFAULT_MODE}
                        >
                          {t(item.label)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {rule &&
                    groupLines.map((line) => {
                      const name =
                        byId.get(line.channel_id)?.channel_name ??
                        `#${line.channel_id}`
                      return (
                        <span
                          key={line.channel_id}
                          className='flex items-center gap-1.5'
                        >
                          <Switch
                            aria-label={t('Use {{name}} in group {{group}}', {
                              name,
                              group,
                            })}
                            disabled={line.off}
                            checked={
                              !line.off && !rule.off?.includes(line.channel_id)
                            }
                            onCheckedChange={(checked) =>
                              setGroupRoute(group, {
                                ...rule,
                                off: checked
                                  ? rule.off?.filter(
                                      (id) => id !== line.channel_id
                                    )
                                  : [...(rule.off ?? []), line.channel_id],
                              })
                            }
                          />
                          {name}
                        </span>
                      )
                    })}
                </div>
              )
            })}
          </div>
        )}
        {exclusive.length > 0 && (
          <p className='text-muted-foreground text-sm'>
            {t('Not routed, the only line of its group')}:{' '}
            {exclusive
              .map((line) => `${line.channel_name} (${line.groups.join(', ')})`)
              .join('; ')}
          </p>
        )}
      </div>
    </TitledCard>
  )
}
