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
import { useQuery } from '@tanstack/react-query'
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
import {
  getVideoCardCosts,
  VIDEO_CARD_COSTS_QUERY_KEY,
  type VideoCardCosts,
} from '@/features/video-cards/api'
import { formatLogQuota, formatPercent } from '@/lib/format'

/** What one card costs over the videos with a known cost, or null without any. */
function costPerCard(
  rows: Array<{ costed_cards: number; supply_quota: number }>
): number | null {
  const cards = rows.reduce((sum, row) => sum + row.costed_cards, 0)
  if (cards <= 0) return null
  return rows.reduce((sum, row) => sum + row.supply_quota, 0) / cards
}

function CostTable(props: { costs: VideoCardCosts }) {
  const { t } = useTranslation()
  const models = [...new Set(props.costs.models.map((row) => row.model_name))]
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('Model')}</TableHead>
          <TableHead>{t('Resolution')}</TableHead>
          <TableHead className='text-end'>{t('Videos')}</TableHead>
          <TableHead className='text-end'>{t('Cards used')}</TableHead>
          <TableHead className='text-end'>{t('Supply cost')}</TableHead>
          <TableHead className='text-end'>{t('Cost per card')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {models.map((model) => {
          const rows = props.costs.models.filter(
            (row) => row.model_name === model
          )
          return rows.map((row, index) => {
            const perCard = costPerCard([row])
            return (
              <TableRow key={`${model}:${row.resolution}`}>
                {index === 0 && (
                  <TableCell rowSpan={rows.length} className='align-top'>
                    {model}
                  </TableCell>
                )}
                <TableCell>{row.resolution || '-'}</TableCell>
                <TableCell className='text-end'>{row.tasks}</TableCell>
                <TableCell className='text-end'>{row.cards}</TableCell>
                <TableCell className='text-end'>
                  {perCard == null
                    ? t('Unknown')
                    : formatLogQuota(row.supply_quota)}
                </TableCell>
                <TableCell className='text-end'>
                  {perCard == null ? '-' : formatLogQuota(perCard)}
                </TableCell>
              </TableRow>
            )
          })
        })}
      </TableBody>
    </Table>
  )
}

/**
 * What cards cost the site per model and resolution, and what each saved pack
 * would earn at the average cost of a card.
 */
export function VideoCardCostOverview() {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: VIDEO_CARD_COSTS_QUERY_KEY,
    queryFn: getVideoCardCosts,
  })
  if (query.isPending) return <Skeleton className='h-20 w-full' />

  const costs = query.data?.success ? query.data.data : undefined
  if (!costs) {
    return <p className='text-destructive text-sm'>{t('Failed to load')}</p>
  }
  if (costs.models.length === 0) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('No video has been paid for with cards yet.')}
      </p>
    )
  }

  const average = costPerCard(costs.models)
  const uncosted = costs.models.reduce(
    (sum, row) => sum + row.cards - row.costed_cards,
    0
  )
  return (
    <div className='flex flex-col gap-3'>
      <CostTable costs={costs} />
      <div className='text-muted-foreground flex flex-col gap-1 text-sm tabular-nums'>
        {average != null && (
          <p>
            {t('Average cost of a card over the last {{days}} days: {{cost}}', {
              days: costs.days,
              cost: formatLogQuota(average),
            })}
          </p>
        )}
        {uncosted > 0 && (
          <p>
            {t('{{count}} cards went to videos whose cost is not known', {
              count: uncosted,
            })}
          </p>
        )}
        {average != null &&
          costs.packs.map((pack) => (
            <p key={pack.cards}>
              {t(
                'Pack of {{cards}} for ${{price}}: {{perCard}} a card, gross margin about {{percent}}',
                {
                  cards: pack.cards,
                  price: pack.price_usd,
                  perCard: formatLogQuota(pack.quota / pack.cards),
                  percent: formatPercent(
                    (1 - (average * pack.cards) / pack.quota) * 100
                  ),
                }
              )}
            </p>
          ))}
      </div>
    </div>
  )
}
