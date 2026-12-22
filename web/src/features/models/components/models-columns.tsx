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
import type { ColumnDef } from '@tanstack/react-table'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { BadgeListCell, TruncatedCell } from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'
import {
  useCanEditModelPricing,
  type ModelPricingConfig,
} from '@/features/model-pricing/api'
import { modelPricingDisplay } from '@/features/model-pricing/pricing'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { formatTimestampToDate } from '@/lib/format'
import {
  ADMIN_PREVIEW_LANGUAGE,
  selectLanguageBlock,
} from '@/lib/language-blocks'
import { getLobeIcon } from '@/lib/lobe-icon'

import { getNameRuleConfig } from '../constants'
import { formatEndpointsDisplay } from '../lib'
import { getModelChannelState } from '../lib/model-utils'
import { routeModeLabel } from '../lib/route-modes'
import {
  MODEL_STATUS,
  type Model,
  type ModelLinesView,
  type Vendor,
} from '../types'
import { DataTableRowActions } from './data-table-row-actions'
import { DescriptionCell } from './description-cell'
import { ModelAvailabilityToggle } from './model-availability-toggle'
import { ModelSquareSwitch } from './model-square-switch'
import { useModels } from './models-provider'

const EMPTY_VENDORS: Vendor[] = []

/** The supplier lines of the models on the page, and which rows show them. */
export type ModelLinesState = {
  lines?: Record<string, ModelLinesView>
  expanded: ReadonlySet<string>
  onToggle: (modelName: string) => void
}

const NO_LINES: ModelLinesState = {
  expanded: new Set(),
  onToggle: () => {},
}

export function useModelsColumns(
  vendors: Vendor[] = EMPTY_VENDORS,
  pricing?: ModelPricingConfig,
  pricingState?: 'loading' | 'error',
  linesState: ModelLinesState = NO_LINES
): ColumnDef<Model>[] {
  const { t } = useTranslation()
  const canPrice = useCanEditModelPricing()
  const { setCurrentRow, setOpen } = useModels()
  const vendorMap = useMemo(
    () => new Map(vendors.map((vendor) => [vendor.id, vendor])),
    [vendors]
  )
  const priceMap = useMemo(
    () =>
      new Map(pricing?.entries.map((entry) => [entry.model_name, entry]) ?? []),
    [pricing]
  )
  return useMemo<ColumnDef<Model>[]>(() => {
    const rules = getNameRuleConfig(t)
    return [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={table.getIsSomePageRowsSelected()}
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(Boolean(value))
            }
            aria-label={t('Select all')}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(Boolean(value))}
            aria-label={t('Select {{name}}', { name: row.original.model_name })}
          />
        ),
        size: 40,
        enableSorting: false,
        enableHiding: false,
      },
      {
        accessorKey: 'model_name',
        header: t('Model'),
        size: 340,
        minSize: 250,
        enableHiding: false,
        meta: { mobileTitle: true },
        cell: ({ row }) => {
          const model = row.original
          const vendor = vendorMap.get(model.vendor_id ?? 0)
          const iconKey = model.icon || vendor?.icon || model.model_name[0]
          const hasLines = (model.bound_channels?.length ?? 0) > 0
          const open = linesState.expanded.has(model.model_name)
          return (
            <div className='flex max-w-[340px] min-w-0 items-start gap-2 py-1'>
              <Button
                variant='ghost'
                size='icon'
                className='mt-0.5 size-6 shrink-0'
                disabled={!hasLines}
                aria-expanded={hasLines ? open : undefined}
                aria-label={t('Supplier lines of {{model}}', {
                  model: model.model_name,
                })}
                onClick={() => linesState.onToggle(model.model_name)}
              >
                {open ? <ChevronDown /> : <ChevronRight />}
              </Button>
              <span className='mt-1 flex size-6 shrink-0 items-center justify-center'>
                {getLobeIcon(iconKey, 24)}
              </span>
              <div className='min-w-0 flex-1'>
                {model.display_name && (
                  <p
                    className='truncate text-sm font-medium'
                    title={t('Display name')}
                  >
                    {model.display_name}
                  </p>
                )}
                <div className='flex min-w-0 items-center gap-1'>
                  <Button
                    variant='link'
                    className={
                      model.display_name
                        ? 'text-muted-foreground h-auto min-w-0 shrink justify-start p-0 font-mono text-xs'
                        : 'text-foreground h-auto min-w-0 shrink justify-start p-0 font-mono text-sm'
                    }
                    title={model.model_name}
                    render={
                      <Link
                        to='/models/detail/$modelName'
                        params={{ modelName: model.model_name }}
                      />
                    }
                  >
                    <span className='truncate'>{model.model_name}</span>
                  </Button>
                  <CopyButton
                    value={model.model_name}
                    className='size-6 shrink-0'
                  />
                </div>
                <div className='text-muted-foreground mt-1 flex min-w-0 items-center gap-2 text-xs'>
                  <span className='truncate' title={vendor?.name}>
                    {model.id > 0
                      ? (vendor?.name ?? t('No vendor'))
                      : t('Missing metadata')}
                  </span>
                  {model.name_rule !== 0 && (
                    <span className='shrink-0'>
                      {rules[model.name_rule as 0 | 1 | 2 | 3]?.label} ·{' '}
                      {model.matched_count ?? 0}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        },
      },
      {
        id: 'pricing',
        header: t('Pricing'),
        meta: { label: t('Pricing') },
        size: 225,
        enableSorting: false,
        cell: ({ row }) => {
          if (!canPrice) {
            return (
              <span className='text-muted-foreground text-xs'>
                {t('Super admin')}
              </span>
            )
          }
          if (row.original.name_rule !== 0) {
            return (
              <span className='text-muted-foreground text-xs'>
                {t('Per matched model')}
              </span>
            )
          }
          if (pricingState) {
            return (
              <span className='text-muted-foreground text-xs'>
                {pricingState === 'error'
                  ? t('Failed to load model pricing')
                  : t('Loading...')}
              </span>
            )
          }
          const entry = priceMap.get(row.original.model_name)
          return (
            <Button
              variant='ghost'
              className='h-auto w-full max-w-full min-w-0 justify-start px-0 py-1 text-left font-normal hover:bg-transparent'
              aria-label={t('View pricing for {{model}}', {
                model: row.original.model_name,
              })}
              onClick={() => {
                setCurrentRow(row.original)
                setOpen('price-model')
              }}
            >
              <ModelPriceCell
                model={modelPricingDisplay(
                  entry ?? {
                    model_name: row.original.model_name,
                    effective: {},
                  }
                )}
                options={{ tokenUnit: 'M' }}
                showExpression={false}
              />
            </Button>
          )
        },
      },
      {
        id: 'lines',
        header: t('Lines'),
        size: 140,
        enableSorting: false,
        meta: { mobileHidden: true, label: t('Lines') },
        cell: ({ row }) => {
          const view = linesState.lines?.[row.original.model_name]
          const count =
            view?.lines.length ?? row.original.bound_channels?.length ?? 0
          if (count === 0) {
            return <span className='text-muted-foreground'>—</span>
          }
          const paused = view?.lines.filter((line) => line.paused).length ?? 0
          const routable =
            view?.lines.filter((line) => line.routable).length ?? 0
          const merged = row.original.merged_from?.length ?? 0
          return (
            <div className='min-w-0 text-sm'>
              <span className='font-medium'>
                {count === 1 ? t('One line') : t('{{count}} lines', { count })}
              </span>
              {count > 1 && view && (
                <span className='text-muted-foreground'>
                  {' · '}
                  {/* Lines in different groups never stand in for each other. */}
                  {routable > 1
                    ? t(routeModeLabel(view.mode))
                    : t('Each in its own group')}
                </span>
              )}
              {paused > 0 && (
                <div className='text-warning text-xs'>
                  {t('{{count}} paused', { count: paused })}
                </div>
              )}
              {merged > 0 && (
                <div className='text-muted-foreground text-xs'>
                  {t('{{count}} old names', { count: merged })}
                </div>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: 'square_state',
        header: t('Model square visibility'),
        size: 140,
        enableSorting: false,
        meta: { mobileBadge: true },
        cell: ({ row }) => <ModelSquareSwitch model={row.original} />,
      },
      {
        id: 'connections',
        header: t('Channels and groups'),
        size: 180,
        enableSorting: false,
        cell: ({ row }) => {
          const state = getModelChannelState(row.original)
          return (
            <div className='min-w-0 text-sm'>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      tabIndex={0}
                      title={t(state.description)}
                      aria-description={t(state.description)}
                      className='block whitespace-normal sm:truncate'
                    />
                  }
                >
                  {t('Channels {{channels}} · Groups {{groups}}', {
                    channels: row.original.bound_channels?.length ?? 0,
                    groups: row.original.enable_groups?.length ?? 0,
                  })}
                </TooltipTrigger>
                <TooltipContent role='tooltip'>
                  {t(state.description)}
                </TooltipContent>
              </Tooltip>
            </div>
          )
        },
      },
      {
        id: 'availability',
        header: t('Status'),
        size: 130,
        enableSorting: false,
        meta: { mobileHidden: true },
        cell: ({ row }) => <ModelAvailabilityToggle model={row.original} />,
      },
      {
        accessorKey: 'sync_official',
        header: () => (
          <TruncatedCell className='max-w-[120px]'>
            {t('Sync policy')}
          </TruncatedCell>
        ),
        size: 145,
        enableSorting: false,
        meta: { mobileHidden: true, label: t('Sync policy') },
        cell: ({ row }) => (
          <TruncatedCell className='text-muted-foreground max-w-[120px] text-sm'>
            {row.original.id > 0 &&
              (row.original.sync_official
                ? t('Allow updates')
                : t('Keep local'))}
            {!row.original.id && '—'}
          </TruncatedCell>
        ),
      },
      {
        id: 'actions',
        header: t('Actions'),
        enableSorting: false,
        enableHiding: false,
        size: canPrice ? 170 : 105,
        cell: ({ row }) => <DataTableRowActions row={row} />,
      },
      {
        accessorKey: 'status',
        header: t('Display policy'),
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => {
          if (row.original.status === MODEL_STATUS.UNAVAILABLE) {
            return (
              <StatusBadge
                variant='warning'
                label={t('Temporarily unavailable')}
                title={row.original.unavailable_reason || undefined}
                copyable={false}
              />
            )
          }
          return row.original.status === MODEL_STATUS.ENABLED
            ? t('Allowed')
            : t('Not listed')
        },
      },
      {
        accessorKey: 'id',
        header: t('ID'),
        cell: ({ row }) => row.original.id || '—',
        size: 65,
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'vendor_id',
        header: t('Vendor'),
        size: 150,
        enableSorting: false,
        cell: ({ row }) => (
          <TruncatedCell>
            {vendorMap.get(row.original.vendor_id ?? 0)?.name ?? '—'}
          </TruncatedCell>
        ),
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'name_rule',
        header: t('Match Type'),
        size: 100,
        enableSorting: false,
        cell: ({ row }) =>
          rules[row.original.name_rule as 0 | 1 | 2 | 3]?.label,
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'description',
        header: t('Description'),
        size: 180,
        enableSorting: false,
        cell: ({ row }) => (
          <DescriptionCell
            modelName={row.original.model_name}
            description={selectLanguageBlock(
              row.original.description ?? '',
              ADMIN_PREVIEW_LANGUAGE
            )}
          />
        ),
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'endpoints',
        header: t('Custom endpoints'),
        size: 180,
        enableSorting: false,
        cell: ({ row }) => (
          <BadgeListCell
            expandable
            expandLabel={t('Supported endpoints')}
            items={formatEndpointsDisplay(row.original.endpoints ?? '').map(
              (endpoint) => (
                <StatusBadge
                  key={endpoint}
                  label={endpoint}
                  variant='neutral'
                />
              )
            )}
          />
        ),
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'created_time',
        header: t('Created'),
        size: 160,
        cell: ({ row }) =>
          row.original.id
            ? formatTimestampToDate(row.original.created_time)
            : '—',
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'updated_time',
        header: t('Updated'),
        size: 160,
        cell: ({ row }) =>
          row.original.id
            ? formatTimestampToDate(row.original.updated_time)
            : '—',
        meta: { mobileHidden: true },
      },
    ]
  }, [
    t,
    canPrice,
    vendorMap,
    priceMap,
    pricingState,
    linesState,
    setCurrentRow,
    setOpen,
  ])
}
