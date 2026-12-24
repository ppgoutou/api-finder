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
import { Link } from '@tanstack/react-router'
import { PackagePlus, Ticket, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getModels } from '../api'
import { modelsQueryKeys } from '../lib'
import type { GetModelsParams, ModelListView } from '../types'

const COUNT_PARAMS: GetModelsParams = {
  include_channel_models: true,
  fold_merged: true,
  p: 1,
  page_size: 1,
}

/** How many models are paid from the balance, or with video cards. */
function useModelCount(videoCards: 'only' | 'exclude'): number | undefined {
  const params = { ...COUNT_PARAMS, video_cards: videoCards }
  return useQuery({
    queryKey: modelsQueryKeys.list(params),
    queryFn: async () => requireServerSuccess(await getModels(params)),
  }).data?.data?.total
}

/**
 * The models section's lists, told apart by what pays: the balance or video
 * cards, and the new models a supplier declares that are not on sale yet.
 */
export function ModelKindNav(props: {
  view: ModelListView | undefined
  newModels: number
}) {
  const { t } = useTranslation()
  const standard = useModelCount('exclude')
  const cards = useModelCount('only')
  const tiles: Array<{
    view: ModelListView | undefined
    icon: ReactNode
    title: string
    note: string
    count: number | undefined
  }> = [
    {
      view: undefined,
      icon: <Wallet aria-hidden />,
      title: t('Standard models'),
      note: t('Paid from the balance; set the price'),
      count: standard,
    },
    {
      view: 'cards',
      icon: <Ticket aria-hidden />,
      title: t('Video card models'),
      note: t('Paid with video cards; set how many'),
      count: cards,
    },
    {
      view: 'onboarding',
      icon: <PackagePlus aria-hidden />,
      title: t('Waiting to go live'),
      note: t('New at the suppliers, not on sale yet'),
      count: props.newModels,
    },
  ]
  return (
    <nav
      aria-label={t('Models by payment')}
      className='grid shrink-0 grid-cols-3 gap-2 sm:gap-3'
    >
      {tiles.map((tile) => {
        const active = tile.view === props.view
        return (
          <Link
            key={tile.title}
            to='/models/$section'
            params={{ section: 'metadata' }}
            search={{ view: tile.view }}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-card focus-visible:ring-ring/50 flex min-w-0 items-center gap-3 border px-3 py-2.5 outline-none focus-visible:ring-3 sm:px-4 [&_svg]:size-5 [&_svg]:shrink-0 max-sm:[&_svg]:hidden',
              active
                ? 'border-primary bg-primary/5 text-primary ring-primary ring-1'
                : 'text-muted-foreground hover:bg-muted/50'
            )}
          >
            {tile.icon}
            <span className='min-w-0'>
              <span className='text-foreground block text-sm font-semibold'>
                {tile.title}
                {tile.count !== undefined && (
                  <span className='text-muted-foreground ms-1.5 font-medium tabular-nums'>
                    {tile.count}
                  </span>
                )}
              </span>
              <span className='text-muted-foreground block truncate text-xs max-sm:hidden'>
                {tile.note}
              </span>
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
