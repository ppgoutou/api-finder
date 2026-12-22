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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { previewModelReprice, setPriceMarkup } from '../../api'
import { useIssueMoney } from '../../hooks/use-issue-money'
import { useRefreshDiagnosis } from '../../hooks/use-model-diagnosis'
import { marginText, type RepriceRow } from '../../lib/diagnosis'
import { modelsQueryKeys } from '../../lib/query-keys'

/**
 * Shows what raising a model's price to its margin floor does to every group
 * and option, and saves it only when confirmed.
 */
export function RepriceDialog(props: {
  modelName: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const refresh = useRefreshDiagnosis()
  const money = useIssueMoney()
  const preview = useQuery({
    queryKey: [...modelsQueryKeys.diagnosis(), 'reprice', props.modelName],
    queryFn: async () =>
      requireServerSuccess(await previewModelReprice(props.modelName)).data,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const proposal = preview.data
  const save = useMutation({
    mutationFn: async () => {
      if (!proposal) return
      requireServerSuccess(
        await setPriceMarkup(
          proposal.per_request
            ? {
                model_name: proposal.model_name,
                per_request: proposal.per_request,
              }
            : { model_name: proposal.model_name, tiers: proposal.tiers }
        )
      )
    },
    onSuccess: async () => {
      toast.success(t('Price raised'))
      props.onClose()
      await client.invalidateQueries({ queryKey: ['model-pricing'] })
      await client.invalidateQueries({
        queryKey: modelsQueryKeys.upstreamPrices(),
      })
      await refresh()
    },
  })

  const columns: StaticDataTableColumn<RepriceRow>[] = [
    { id: 'group', header: t('User group'), cell: (row) => row.group },
    {
      id: 'spec',
      header: t('Option'),
      cell: (row) => row.spec || t('All requests'),
    },
    {
      id: 'price',
      header: t('Price'),
      cellClassName: 'font-mono',
      cell: (row) => `${money(row.price_before)} → ${money(row.price_after)}`,
    },
    {
      id: 'margin',
      header: t('Margin'),
      cellClassName: 'tabular-nums',
      cell: (row) => (
        <span>
          <span
            className={cn(
              row.margin_before < (proposal?.floor ?? 0) - 1e-6 &&
                'text-destructive'
            )}
          >
            {marginText(row.margin_before)}
          </span>
          {` → ${marginText(row.margin_after)}`}
        </span>
      ),
    },
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={t('Raise the price of {{model}}', { model: props.modelName })}
      description={t(
        'Only options under the {{floor}} floor change. New requests pay the new price once you confirm.',
        { floor: marginText(proposal?.floor ?? 0) }
      )}
      contentClassName='sm:max-w-3xl'
      footer={
        <>
          <Button
            variant='outline'
            disabled={save.isPending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={!proposal || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? t('Saving...') : t('Confirm new price')}
          </Button>
        </>
      }
    >
      {preview.isLoading && <LoadingState />}
      {preview.isError && (
        <ErrorState
          description={preview.error?.message}
          onRetry={() => void preview.refetch()}
        />
      )}
      {proposal && (
        <StaticDataTable
          columns={columns}
          data={proposal.rows}
          getRowKey={(row) => `${row.group}/${row.spec}`}
        />
      )}
    </Dialog>
  )
}
