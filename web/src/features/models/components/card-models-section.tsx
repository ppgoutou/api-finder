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
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { FormNavigationGuard } from '@/features/system-settings/components/form-navigation-guard'
import type { VideoCardSettings } from '@/features/video-cards/api'
import { CardCurrencyToggle } from '@/features/video-cards/components/card-currency-toggle'
import { PoolResolutionCells } from '@/features/video-cards/components/pool-resolution-cells'
import { useCardMoney } from '@/features/video-cards/hooks/use-card-money'
import {
  saveVideoCardPool,
  useCardPrices,
  useRefreshVideoCards,
  useVideoCardSettings,
} from '@/features/video-cards/hooks/use-video-card-settings'
import {
  type CardPrices,
  mayKeepForTesters,
  offersCards,
  poolItem,
  poolRow,
  type PoolRow,
  rangeText,
} from '@/features/video-cards/lib/card-pool'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'
import { handleServerError } from '@/lib/handle-server-error'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getModelLines, getModels, getVendors } from '../api'
import { useModelDiagnosis } from '../hooks/use-model-diagnosis'
import { modelsQueryKeys, vendorsQueryKeys } from '../lib'
import { openIssues } from '../lib/diagnosis'
import { routeModeLabel } from '../lib/route-modes'
import type { GetModelsParams, Model, ModelLinesView } from '../types'
import { ModelAvailabilityToggle } from './model-availability-toggle'
import { ModelLinesPanel } from './model-lines-panel'
import { useModels } from './models-provider'

const COLUMNS = 8

const LIST_PARAMS: GetModelsParams = {
  include_channel_models: true,
  fold_merged: true,
  video_cards: 'only',
  p: 1,
  page_size: 200,
}

/** Card counts changed but not saved, by model and then by resolution. */
type Edits = Record<string, Record<string, number>>

function editedRow(row: PoolRow, edits: Edits): PoolRow {
  const changes = edits[row.model]
  if (!changes) return row
  return {
    ...row,
    entries: row.entries.map((entry) => ({
      ...entry,
      cards: changes[entry.resolution] ?? entry.cards,
    })),
  }
}

/** What a card brings in, and the packs that set it. */
function CardPriceStrip(props: {
  settings: VideoCardSettings
  prices: CardPrices
}) {
  const { t } = useTranslation()
  const money = useCardMoney(props.prices.cnyPerUsd)
  const values = props.prices.sales.map((sale) => sale.usd)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const packs = props.settings.packs
    .map((pack) =>
      t('{{price}} for {{count}} cards', {
        // Packs are mostly whole amounts, which read better without cents.
        price: money.fromUsd(pack.price_usd).replace(/\.00$/, ''),
        count: pack.cards,
      })
    )
    .join(' · ')
  return (
    <div className='bg-muted/50 rounded-control flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 text-sm'>
      {values.length === 0 ? (
        <span>{t('No pack is on sale, so margins cannot be worked out')}</span>
      ) : (
        <span>
          <span className='font-semibold tabular-nums'>
            {t('A card brings in {{amount}}', {
              amount: rangeText(money.fromUsd(low), money.fromUsd(high)),
            })}
          </span>
          <span className='text-muted-foreground ms-3'>
            {t('{{packs}}, extra cards counted', { packs })}
          </span>
        </span>
      )}
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
        <CardCurrencyToggle cnyPerUsd={props.prices.cnyPerUsd} />
        <Button
          variant='link'
          size='sm'
          className='h-auto p-0'
          render={
            <Link
              to='/system-settings/billing/$section'
              params={{ section: 'video-cards' }}
            />
          }
        >
          {t('Change pack prices')}
        </Button>
      </div>
    </div>
  )
}

/** The rows of one model: a row per resolution, its other cells spanning all. */
function CardModelRows(props: {
  row: PoolRow
  /** The vendor's name of the model. */
  name: string
  metadata?: Model
  icon: ReactNode
  lines?: ModelLinesView
  linesLoading: boolean
  /** Open diagnosis issues of the model. */
  issues: number
  prices: CardPrices
  changes: Record<string, number> | undefined
  onChange: (resolution: string, cards: number) => void
  onRemove: () => void
  /**
   * Missing for a model customers already buy, and once video cards are open
   * to everyone, when it has no effect.
   */
  onTestersOnly?: (testersOnly: boolean) => void
}) {
  const { t } = useTranslation()
  const { setCurrentRow, setOpen } = useModels()
  const [linesOpen, setLinesOpen] = useState(false)
  const { metadata, name, row } = props
  const count = props.lines?.lines.length ?? 0
  const orders = (props.lines?.lines ?? []).reduce(
    (sum, line) => ({
      successes: sum.successes + line.success.successes,
      total: sum.total + line.success.total,
    }),
    { successes: 0, total: 0 }
  )
  const span = row.entries.length
  const cardsSet = row.entries.some((entry) => entry.cards > 0)
  return (
    <>
      {row.entries.map((entry, index) => (
        // The model's cells span several rows, so a hover tint would cut
        // them up.
        <TableRow
          key={entry.resolution}
          className={cn(
            'hover:[background-color:transparent] has-aria-expanded:[background-color:transparent]',
            index < span - 1 && 'border-border/50'
          )}
        >
          {index === 0 && (
            <TableCell rowSpan={span} className='py-3 align-top'>
              <div className='flex items-start gap-2.5'>
                <span className='mt-0.5 flex size-6 shrink-0 items-center justify-center'>
                  {props.icon}
                </span>
                <div className='flex min-w-0 flex-col items-start gap-0.5'>
                  <span className='font-medium'>{name}</span>
                  <Button
                    variant='link'
                    className='text-muted-foreground h-auto p-0 font-mono text-xs'
                    render={
                      <Link
                        to='/models/detail/$modelName'
                        params={{ modelName: row.model }}
                      />
                    }
                  >
                    {row.model}
                  </Button>
                  {!cardsSet && (
                    <Badge variant='outline'>
                      {t('Cards per video not set yet')}
                    </Badge>
                  )}
                  {!row.offered && cardsSet && (
                    <Badge variant='destructive'>
                      {t('No longer sold per video')}
                    </Badge>
                  )}
                  {props.issues > 0 && (
                    <Button
                      variant='link'
                      className='text-warning h-auto p-0 text-xs'
                      render={
                        <Link
                          to='/models/$section'
                          params={{ section: 'diagnosis' }}
                          search={{ issue_model: row.model }}
                        />
                      }
                    >
                      {t('{{count}} issues to handle', { count: props.issues })}
                    </Button>
                  )}
                </div>
              </div>
            </TableCell>
          )}
          <PoolResolutionCells
            row={row}
            entry={entry}
            prices={props.prices}
            edited={props.changes?.[entry.resolution] !== undefined}
            onChange={(cards) => props.onChange(entry.resolution, cards)}
          />
          {index === 0 && (
            <>
              <TableCell rowSpan={span} className='py-3 align-top'>
                {count > 0 && props.lines ? (
                  <Button
                    variant='ghost'
                    className='-ms-2 h-auto items-start gap-1 px-2 py-1 text-start font-normal'
                    aria-expanded={linesOpen}
                    aria-label={t('Supplier lines of {{model}}', {
                      model: row.model,
                    })}
                    onClick={() => setLinesOpen((open) => !open)}
                  >
                    {linesOpen ? (
                      <ChevronDown className='mt-0.5' />
                    ) : (
                      <ChevronRight className='mt-0.5' />
                    )}
                    <span>
                      <span className='block'>
                        {count === 1
                          ? t('One line')
                          : t('{{count}} lines', { count })}
                      </span>
                      <span className='text-muted-foreground block text-xs'>
                        {count === 1
                          ? t('No backup line')
                          : t(routeModeLabel(props.lines.mode))}
                      </span>
                      {orders.total > 0 && (
                        <span className='text-muted-foreground block text-xs'>
                          {t('{{percent}}% of {{count}} orders succeeded', {
                            percent: Math.round(
                              (orders.successes / orders.total) * 100
                            ),
                            count: orders.total,
                          })}
                        </span>
                      )}
                    </span>
                  </Button>
                ) : (
                  <span className='text-muted-foreground'>-</span>
                )}
              </TableCell>
              <TableCell rowSpan={span} className='py-3 align-top'>
                {metadata && <ModelAvailabilityToggle model={metadata} />}
                {props.onTestersOnly && (
                  <div className='mt-2 flex items-center gap-2'>
                    <Switch
                      size='sm'
                      aria-label={t('Keep {{name}} for testers only', {
                        name: row.model,
                      })}
                      checked={row.testersOnly === true}
                      onCheckedChange={props.onTestersOnly}
                    />
                    <span aria-hidden className='text-muted-foreground text-xs'>
                      {t('Testers only for now')}
                    </span>
                  </div>
                )}
              </TableCell>
              <TableCell rowSpan={span} className='py-2 align-top'>
                <div className='-ms-2 flex'>
                  {metadata && (
                    <Button
                      variant='ghost'
                      size='sm'
                      onClick={() => {
                        setCurrentRow(metadata)
                        setOpen('update-model')
                      }}
                    >
                      {t('Edit')}
                    </Button>
                  )}
                  <Button
                    variant='ghost'
                    size='sm'
                    className='text-destructive hover:text-destructive'
                    aria-label={t('Move {{name}} out', { name: row.model })}
                    onClick={props.onRemove}
                  >
                    {t('Move out')}
                  </Button>
                </div>
              </TableCell>
            </>
          )}
        </TableRow>
      ))}
      {linesOpen && (
        <TableRow className='hover:[background-color:transparent]'>
          <TableCell colSpan={COLUMNS} className='p-0 ps-10 pb-2'>
            <ModelLinesPanel
              modelName={row.model}
              view={props.lines}
              loading={props.linesLoading}
            />
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

/**
 * The models paid with video cards: what each resolution costs at the
 * suppliers, how many cards a video takes and the margin that leaves.
 */
export function CardModelsSection() {
  const { t } = useTranslation()
  const query = useVideoCardSettings(true)
  const prices = useCardPrices(query.data)
  const refresh = useRefreshVideoCards()
  const [edits, setEdits] = useState<Edits>({})
  const [removing, setRemoving] = useState<{
    model: string
    name: string
    testersOnly: boolean
  } | null>(null)
  const [visibility, setVisibility] = useState<{
    model: string
    name: string
    testersOnly: boolean
  } | null>(null)
  const [openingAll, setOpeningAll] = useState(false)
  const diagnosis = useModelDiagnosis()

  const metadataQuery = useQuery({
    queryKey: modelsQueryKeys.list(LIST_PARAMS),
    queryFn: async () => requireServerSuccess(await getModels(LIST_PARAMS)),
  })
  const vendorsQuery = useQuery({
    queryKey: vendorsQueryKeys.list(),
    queryFn: async () =>
      requireServerSuccess(await getVendors({ page_size: 1000 })),
  })
  const settings = query.data
  const names = useMemo(
    () => (settings?.pool ?? []).map((item) => item.model),
    [settings]
  )
  const linesQuery = useQuery({
    queryKey: modelsQueryKeys.lines(names),
    queryFn: async () =>
      requireServerSuccess(await getModelLines(names)).data ?? {},
    enabled: names.length > 0,
  })

  const rows = (settings?.pool ?? []).map((item) =>
    poolRow(item, settings?.models ?? [])
  )
  const changed = rows.reduce(
    (sum, row) => sum + Object.keys(edits[row.model] ?? {}).length,
    0
  )

  const save = useMutation({
    mutationFn: async () => {
      await saveVideoCardPool((pool) =>
        pool.map((item) => {
          if (!edits[item.model]) return item
          const row = poolRow(item, settings?.models ?? [])
          return poolItem(editedRow(row, edits)) ?? item
        })
      )
    },
    onSuccess: () => {
      toast.success(t('Cards per video saved'))
      setEdits({})
      refresh()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })
  const remove = useMutation({
    mutationFn: async (name: string) => {
      await saveVideoCardPool((pool) =>
        pool.filter((item) => item.model !== name)
      )
    },
    onSuccess: (_result, name) => {
      toast.success(t('Moved to the standard models'))
      setEdits((current) => {
        const { [name]: _removed, ...rest } = current
        return rest
      })
      setRemoving(null)
      refresh()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })

  const changeVisibility = useMutation({
    mutationFn: async (change: { model: string; testersOnly: boolean }) => {
      await saveVideoCardPool((pool) =>
        pool.map((item) =>
          item.model === change.model
            ? { ...item, testers_only: change.testersOnly }
            : item
        )
      )
    },
    onSuccess: (_result, change) => {
      toast.success(
        change.testersOnly
          ? t('Only testers see it now')
          : t('Everyone sees it now')
      )
      setVisibility(null)
      refresh()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })

  const openAll = useMutation({
    mutationFn: async (models: string[]) => {
      await saveVideoCardPool((pool) =>
        pool.map((item) =>
          models.includes(item.model) ? { ...item, testers_only: false } : item
        )
      )
    },
    onSuccess: () => {
      toast.success(t('Everyone sees them now'))
      setOpeningAll(false)
      refresh()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })

  if (query.isPending) return <LoadingState />
  if (!settings) {
    return (
      <ErrorState
        description={query.error?.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        bordered
        title={t('No model is paid with video cards yet')}
        description={t('Add one that is priced per video.')}
      />
    )
  }

  // A model that joined before its cards were set may wait; one that had some
  // must keep some.
  const emptied = rows.find((row) => {
    const waiting = settings.pool.some(
      (item) => item.model === row.model && !offersCards(item)
    )
    return !waiting && !poolItem(editedRow(row, edits))
  })
  const setCards = (row: PoolRow, resolution: string, cards: number) => {
    const saved = row.entries.find((entry) => entry.resolution === resolution)
    setEdits((current) => {
      const { [resolution]: _old, ...others } = current[row.model] ?? {}
      const next =
        saved?.cards === cards ? others : { ...others, [resolution]: cards }
      return { ...current, [row.model]: next }
    })
  }
  const iconOf = (metadata: Model | undefined, name: string) => {
    const vendor = vendorsQuery.data?.data?.items.find(
      (candidate) => candidate.id === metadata?.vendor_id
    )
    return getLobeIcon(metadata?.icon || vendor?.icon || name[0], 24)
  }
  const issues = openIssues(diagnosis.data?.issues)
  const issuesOf = (name: string) =>
    issues.filter((issue) => issue.model_name === name).length
  // Tested and ready: kept for testers, with its cards set.
  const ready = settings.open_to_all
    ? []
    : rows.filter(
        (row) =>
          row.testersOnly === true &&
          row.entries.some((entry) => entry.cards > 0)
      )
  const overview = [
    t('{{count}} models', { count: rows.length }),
    t('{{count}} for testers only', {
      count: rows.filter((row) => row.testersOnly === true).length,
    }),
    t('{{count}} without cards set', {
      count: rows.filter((row) =>
        row.entries.every((entry) => entry.cards <= 0)
      ).length,
    }),
    t('{{count}} with issues to handle', {
      count: rows.filter((row) => issuesOf(row.model) > 0).length,
    }),
  ].join(' · ')
  let status = t('Cards per video are saved')
  if (changed > 0) status = t('{{count}} changes not saved', { count: changed })
  if (emptied) {
    status = t('{{model}} needs at least one resolution on offer', {
      model: emptied.model,
    })
  }

  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <CardPriceStrip settings={settings} prices={prices} />
      <div className='flex shrink-0 flex-wrap items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>{overview}</p>
        {ready.length > 0 && (
          <Button
            variant='outline'
            size='sm'
            disabled={changed > 0}
            onClick={() => setOpeningAll(true)}
          >
            {t('Open {{count}} tested models to everyone', {
              count: ready.length,
            })}
          </Button>
        )}
      </div>
      <div className='rounded-card min-h-0 overflow-auto border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Model')}</TableHead>
              <TableHead>{t('Resolution')}</TableHead>
              <TableHead className='text-end'>{t('Supply cost')}</TableHead>
              <TableHead className='ps-8'>{t('Cards per video')}</TableHead>
              <TableHead>{t('Margin range')}</TableHead>
              <TableHead>{t('Lines')}</TableHead>
              <TableHead>{t('Status')}</TableHead>
              <TableHead>{t('Actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const metadata = metadataQuery.data?.data?.items.find(
                (model) => model.model_name === row.model
              )
              const label = metadata?.display_name || row.offered?.display_name
              const name = label ? officialModelName(label) : row.model
              return (
                <CardModelRows
                  key={row.model}
                  row={editedRow(row, edits)}
                  name={name}
                  metadata={metadata}
                  icon={iconOf(metadata, row.model)}
                  lines={linesQuery.data?.[row.model]}
                  linesLoading={linesQuery.isLoading}
                  issues={issuesOf(row.model)}
                  prices={prices}
                  changes={edits[row.model]}
                  onChange={(resolution, cards) =>
                    setCards(row, resolution, cards)
                  }
                  onRemove={() =>
                    setRemoving({
                      model: row.model,
                      name,
                      testersOnly:
                        !settings.open_to_all && row.testersOnly === true,
                    })
                  }
                  onTestersOnly={
                    !settings.open_to_all && mayKeepForTesters(row)
                      ? (testersOnly) =>
                          setVisibility({ model: row.model, name, testersOnly })
                      : undefined
                  }
                />
              )
            })}
          </TableBody>
        </Table>
      </div>
      <div
        className={cn(
          'rounded-control flex shrink-0 flex-wrap items-center justify-between gap-3 border px-4 py-2.5',
          changed > 0 && 'border-primary bg-primary/5'
        )}
      >
        <p
          role='status'
          className={cn('text-sm font-medium', emptied && 'text-destructive')}
        >
          {status}
        </p>
        <div className='flex gap-2'>
          <Button
            variant='outline'
            size='sm'
            disabled={changed === 0 || save.isPending}
            onClick={() => setEdits({})}
          >
            {t('Undo')}
          </Button>
          <Button
            size='sm'
            disabled={changed === 0 || !!emptied || save.isPending}
            onClick={() => save.mutate()}
          >
            {t('Save cards per video')}
          </Button>
        </div>
      </div>
      <FormNavigationGuard when={changed > 0} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null)
        }}
        title={t('Move {{name}} out of the video card models?', {
          name: removing?.name ?? '',
        })}
        desc={
          <ul className='flex list-disc flex-col gap-1.5 ps-5'>
            {removing?.testersOnly && (
              <li>
                {t(
                  'Only testers see it now. Once moved out, everyone sees it and can buy it at its price.'
                )}
              </li>
            )}
            <li>
              {t(
                'Customers who use video cards will pay for it from the balance, at its price.'
              )}
            </li>
            <li>
              {t(
                'It goes back to the standard models. Its supply lines and price stay the same.'
              )}
            </li>
            <li>
              {t(
                'Cards customers hold are kept and still pay for the other video card models.'
              )}
            </li>
            <li>
              {t(
                'Its cards per video are cleared and must be set again if it comes back.'
              )}
            </li>
          </ul>
        }
        confirmText={t('Move out')}
        destructive
        isLoading={remove.isPending}
        handleConfirm={() => {
          if (removing) remove.mutate(removing.model)
        }}
      />
      <ConfirmDialog
        open={openingAll}
        onOpenChange={(open) => {
          if (!open && !openAll.isPending) setOpeningAll(false)
        }}
        title={t('Show {{count}} models to everyone now?', {
          count: ready.length,
        })}
        desc={
          <div className='flex flex-col gap-2'>
            <p>{ready.map((row) => row.model).join(', ')}</p>
            <p>
              {t(
                'Until video cards open to everyone, customers who are not testers see it at its price and pay for it from the balance.'
              )}
            </p>
          </div>
        }
        confirmText={t('Show to everyone')}
        isLoading={openAll.isPending}
        handleConfirm={() => openAll.mutate(ready.map((row) => row.model))}
      />
      <ConfirmDialog
        open={visibility !== null}
        onOpenChange={(open) => {
          if (!open && !changeVisibility.isPending) setVisibility(null)
        }}
        title={
          visibility?.testersOnly
            ? t('Keep {{name}} for testers only?', { name: visibility.name })
            : t('Show {{name}} to everyone now?', {
                name: visibility?.name ?? '',
              })
        }
        desc={
          visibility?.testersOnly
            ? t(
                'Everyone else stops seeing it at once, and their requests for it are refused, through the API too.'
              )
            : t(
                'Until video cards open to everyone, customers who are not testers see it at its price and pay for it from the balance.'
              )
        }
        confirmText={
          visibility?.testersOnly ? t('Testers only') : t('Show to everyone')
        }
        isLoading={changeVisibility.isPending}
        handleConfirm={() => {
          if (visibility) changeVisibility.mutate(visibility)
        }}
      />
    </div>
  )
}
