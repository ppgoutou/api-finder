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
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { pauseModelLine, removeModelLine } from '../api'
import { modelsQueryKeys } from '../lib'
import type { ModelLineView, ModelLinesView } from '../types'

type PendingAction = {
  kind: 'pause' | 'remove'
  line: ModelLineView
  resumeWhenHealthy?: boolean
}

/**
 * The supplier lines behind one model, shown under its row on the model
 * list: what each supplier calls it, what it costs, how it did lately and
 * where it stands in the order, with pause and take-down. Admin only: it
 * shows supply prices.
 */
export function ModelLinesPanel(props: {
  modelName: string
  view?: ModelLinesView
  loading?: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const [busy, setBusy] = useState<number | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)

  if (!props.view) {
    return (
      <p className='text-muted-foreground px-3 py-2 text-sm'>
        {props.loading ? t('Loading...') : t('No supplier line')}
      </p>
    )
  }
  const lines = props.view.lines
  if (lines.length === 0) {
    return (
      <p className='text-muted-foreground px-3 py-2 text-sm'>
        {t('No supplier line')}
      </p>
    )
  }
  const serving = lines.filter((line) => line.position > 0)
  const isLastServing = (line: ModelLineView) =>
    serving.length === 1 && serving[0].channel_id === line.channel_id

  const run = async (
    line: ModelLineView,
    action: () => Promise<{ success: boolean; message?: string }>
  ) => {
    setBusy(line.channel_id)
    try {
      const response = await action()
      if (!response.success) handleServerError(response)
      await queryClient.invalidateQueries({ queryKey: modelsQueryKeys.all })
    } catch (error: unknown) {
      handleServerError(error)
    } finally {
      setBusy(null)
      setPending(null)
    }
  }
  const setPaused = (
    line: ModelLineView,
    paused: boolean,
    resumeWhenHealthy = false
  ) =>
    run(line, () =>
      pauseModelLine({
        model_name: props.modelName,
        channel_id: line.channel_id,
        paused,
        ...(paused && resumeWhenHealthy ? { resume_when_healthy: true } : {}),
      })
    )
  const askPause = (line: ModelLineView, resumeWhenHealthy: boolean) => {
    if (isLastServing(line)) {
      setPending({ kind: 'pause', line, resumeWhenHealthy })
    } else {
      void setPaused(line, true, resumeWhenHealthy)
    }
  }
  const remove = (line: ModelLineView) =>
    run(line, () =>
      removeModelLine({
        model_name: props.modelName,
        channel_id: line.channel_id,
      })
    )

  const statusOf = (line: ModelLineView) => {
    if (!line.enabled) {
      return (
        <StatusBadge
          size='sm'
          variant='neutral'
          label={t('Channel disabled')}
          copyable={false}
        />
      )
    }
    if (line.paused) {
      return (
        <StatusBadge
          size='sm'
          variant='neutral'
          label={
            line.resume_when_healthy
              ? t('Paused until the supplier recovers')
              : t('Paused')
          }
          copyable={false}
        />
      )
    }
    if (!line.routable) {
      return (
        <StatusBadge
          size='sm'
          variant='neutral'
          label={t('Not routed')}
          copyable={false}
        />
      )
    }
    return (
      <StatusBadge
        size='sm'
        variant='success'
        label={t('Routing')}
        copyable={false}
      />
    )
  }

  const columns: StaticDataTableColumn<ModelLineView>[] = [
    {
      id: 'line',
      header: t('Supplier line'),
      cell: (line) => (
        <div className='min-w-0'>
          <span className='font-medium'>{line.channel_name}</span>
          <span className='text-muted-foreground ml-2 text-xs'>
            {t('Channel {{id}}', { id: line.channel_id })}
            {line.routable && line.position === 1 && ` · ${t('Primary')}`}
            {line.routable &&
              line.position > 1 &&
              ` · ${t('Backup {{n}}', { n: line.position - 1 })}`}
          </span>
          <div className='text-muted-foreground text-xs'>
            {t('Groups: {{groups}}', { groups: line.groups.join(', ') })}
          </div>
        </div>
      ),
    },
    {
      id: 'upstream',
      header: t('Supplier model name'),
      cellClassName: 'font-mono text-xs',
      cell: (line) => line.upstream_model,
    },
    {
      id: 'cost',
      header: t('Reference cost'),
      cellClassName: 'font-mono',
      cell: (line) =>
        line.cost === undefined
          ? '—'
          : `${symbol}${(line.cost * rate).toFixed(4)}`,
    },
    {
      id: 'success',
      header: t('Recent success'),
      cell: (line) => {
        if (line.success.total === 0) return '—'
        const value = Number(
          ((line.success.successes / line.success.total) * 100).toFixed(1)
        )
        return `${formatPercent(value)} (${line.success.successes}/${line.success.total})`
      },
    },
    {
      id: 'status',
      header: t('Status'),
      cell: statusOf,
    },
    {
      id: 'actions',
      header: t('Actions'),
      cell: (line) => (
        <div className='flex items-center gap-1'>
          {/* A line alone in its groups has no other line to pass to. */}
          {(line.routable || line.paused) && (
            <Button
              variant='ghost'
              size='sm'
              disabled={busy !== null}
              onClick={() => {
                if (line.paused) {
                  void setPaused(line, false)
                } else {
                  askPause(line, false)
                }
              }}
            >
              {line.paused ? t('Resume routing') : t('Pause routing')}
            </Button>
          )}
          {/* The supplier says when its model is healthy again. */}
          {line.routable && !line.paused && line.health_reported && (
            <Button
              variant='ghost'
              size='sm'
              disabled={busy !== null}
              onClick={() => askPause(line, true)}
            >
              {t('Pause until the supplier recovers')}
            </Button>
          )}
          <Button
            variant='ghost'
            size='sm'
            className='text-destructive'
            disabled={busy !== null}
            onClick={() => setPending({ kind: 'remove', line })}
          >
            {t('Take down')}
          </Button>
        </div>
      ),
    },
  ]

  const target = pending?.line
  const lastLine = target ? isLastServing(target) : false
  let desc = ''
  if (pending?.kind === 'pause') {
    desc = t(
      'This is the only line serving the model. While it is paused, calls to the model fail.'
    )
  } else if (pending?.kind === 'remove') {
    desc = lastLine
      ? t(
          'The model is removed from this channel. It is the only line serving the model, so calls to the model fail until a channel serves it again.'
        )
      : t(
          'The model is removed from this channel. Add it to the channel again to bring the line back.'
        )
  }

  return (
    <>
      <StaticDataTable
        className='bg-muted/40'
        data={lines}
        columns={columns}
        getRowKey={(line) => line.channel_id}
        getRowClassName={(line) =>
          line.position === 0 ? 'opacity-60' : undefined
        }
      />
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && busy === null) setPending(null)
        }}
        title={
          pending?.kind === 'pause'
            ? t('Pause {{line}} for {{model}}?', {
                line: target?.channel_name,
                model: props.modelName,
              })
            : t('Take {{model}} off {{line}}?', {
                line: target?.channel_name,
                model: props.modelName,
              })
        }
        desc={desc}
        confirmText={
          pending?.kind === 'pause' ? t('Pause routing') : t('Take down')
        }
        destructive
        isLoading={busy !== null}
        handleConfirm={() => {
          if (!target) return
          if (pending?.kind === 'pause') {
            void setPaused(target, true, pending.resumeWhenHealthy)
          } else {
            void remove(target)
          }
        }}
      />
    </>
  )
}
