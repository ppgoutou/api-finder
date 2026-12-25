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
import { useTranslation } from 'react-i18next'

import { Spinner } from '@/components/ui/spinner'
import type { StudioModel } from '@/features/video-studio/constants'
import { cn } from '@/lib/utils'

import type { VideoCardPoolItem } from '../api'
import { PoolModelCard, PoolModelCardSkeleton } from './pool-model-card'

interface PoolModelGridProps {
  pool: VideoCardPoolItem[]
  /** The studio's models; empty while they are loading. */
  studioModels: StudioModel[]
}

/**
 * The models of the pool as cards. They keep their places as blanks until the
 * studio's models are in: without those a card has no official name, and would
 * read as not on offer.
 */
export function PoolModelGrid(props: PoolModelGridProps) {
  const { t } = useTranslation()
  if (props.pool.length === 0) {
    return <p className='text-white/70'>{t('No model is in the pool yet.')}</p>
  }

  const loading = props.studioModels.length === 0
  return (
    <div
      className='grid grid-cols-4 gap-x-2 gap-y-6 sm:gap-x-5 sm:gap-y-9 xl:gap-x-8 xl:gap-y-12 2xl:gap-x-10 2xl:gap-y-14'
      aria-busy={loading}
    >
      {loading && (
        <span role='status' className='sr-only'>
          {t('Loading...')}
        </span>
      )}
      {props.pool.map((item) =>
        loading ? (
          <PoolModelCardSkeleton key={item.model} />
        ) : (
          <PoolModelCard
            key={item.model}
            item={item}
            studio={props.studioModels.find(
              (model) => model.name === item.model
            )}
          />
        )
      )}
      {/* Fills the row's free place on wide screens. */}
      <aside
        className={cn(
          'pool-more rounded-card col-span-4 flex flex-col justify-center gap-2 border border-dashed border-white/30 p-5',
          props.pool.length % 4 !== 0 && 'lg:col-span-1'
        )}
      >
        <Spinner
          className='mb-1 size-7 text-white/80'
          role='presentation'
          aria-hidden
        />
        <h3 className='text-heading-3 flex items-baseline gap-1.5'>
          {t('More models on the way')}
          <span className='pool-more-dots' aria-hidden>
            <span />
            <span />
            <span />
          </span>
        </h3>
        <p className='text-body-sm text-white/75'>
          {t(
            'New models join this page as they come out. Cards are not tied to a model: the cards you hold work on every model listed here.'
          )}
        </p>
      </aside>
    </div>
  )
}
