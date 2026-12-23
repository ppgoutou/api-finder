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
import { Clapperboard, FlaskConical, Layers, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { TitledCard } from '@/components/ui/titled-card'
import type { StudioModel } from '@/features/video-studio/constants'
import { useStudioBalance } from '@/features/video-studio/hooks/use-studio-balance'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { getLobeIcon } from '@/lib/lobe-icon'

import type { VideoCardBatch, VideoCardPoolItem } from './api'
import { VideoCard, type VideoCardModel } from './components/video-card'
import { VideoCardHistory } from './components/video-card-history'
import { VideoCardPacks } from './components/video-card-packs'
import { useVideoCards } from './hooks/use-video-cards'
import {
  cardsForVideo,
  formatCardDate,
  lowestCardsForModel,
  nextExpiringBatch,
} from './lib/cards'

interface PoolEntry {
  item: VideoCardPoolItem
  /** The model as the studio offers it; missing while it is not on sale. */
  studio?: StudioModel
}

function PoolModelTile(props: { entry: PoolEntry }) {
  const { t } = useTranslation()
  const { item, studio } = props.entry
  const resolutions = (studio?.resolutions ?? []).filter(
    (resolution) => cardsForVideo([item], item.model, resolution) !== null
  )
  const lowest = lowestCardsForModel(item, studio?.resolutions ?? [])
  const costs = new Set(
    resolutions.map((resolution) =>
      cardsForVideo([item], item.model, resolution)
    )
  )
  const sameCost = costs.size <= 1
  let costLine = t('Not on offer right now')
  if (lowest !== null) {
    costLine = sameCost
      ? t('{{count}} cards per video', { count: lowest })
      : t('From {{count}} cards per video', { count: lowest })
  }
  const specs = [
    studio
      ? t('{{min}}–{{max}} s', {
          min: studio.duration[0],
          max: studio.duration[1],
        })
      : '',
    studio && sameCost ? resolutions.join(' / ') : '',
    studio?.referenceLimits?.image
      ? t('Up to {{count}} reference images', {
          count: studio.referenceLimits.image,
        })
      : '',
  ].filter(Boolean)

  return (
    <div className='bg-card rounded-card flex flex-col gap-3 border p-4'>
      <div className='flex items-center gap-3'>
        <span className='bg-muted rounded-control flex size-10 shrink-0 items-center justify-center'>
          {getLobeIcon(studio?.icon, 22)}
        </span>
        <div className='min-w-0'>
          <p className='truncate font-medium'>{studio?.label ?? item.model}</p>
          <p className='text-muted-foreground text-body-sm'>{costLine}</p>
        </div>
      </div>
      {!sameCost && (
        <ul className='flex flex-wrap gap-1.5'>
          {resolutions.map((resolution) => (
            <li key={resolution}>
              <Badge variant='secondary'>
                {t('{{resolution}} · {{count}} cards', {
                  resolution,
                  count: cardsForVideo([item], item.model, resolution) ?? 0,
                })}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {specs.length > 0 && (
        <p className='text-muted-foreground text-body-sm'>
          {specs.join(' · ')}
        </p>
      )}
      <Button
        variant='outline'
        size='sm'
        className='mt-auto self-start'
        disabled={!studio || studio.unavailable || lowest === null}
        nativeButton={false}
        render={<Link to='/video-studio' search={{ model: item.model }} />}
      >
        <Clapperboard aria-hidden />
        {t('Make a video with it')}
      </Button>
    </div>
  )
}

function BatchRow(props: { batch: VideoCardBatch }) {
  const { t } = useTranslation()
  const { batch } = props
  const sources: Record<VideoCardBatch['source'], string> = {
    exchange: t('Exchanged with balance'),
    gift: t('Gift'),
    admin: t('Granted by the site'),
  }
  return (
    <li className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5'>
      <span className='flex items-center gap-2'>
        <span className='font-medium tabular-nums'>
          {t('{{remaining}} of {{total}} cards left', {
            remaining: batch.remaining,
            total: batch.total,
          })}
        </span>
        <Badge variant='outline'>{sources[batch.source]}</Badge>
        {batch.web_only && (
          <Badge variant='secondary'>{t('Site only, not for API')}</Badge>
        )}
      </span>
      <span className='text-muted-foreground text-body-sm tabular-nums'>
        {t('Valid until {{date}}', { date: formatCardDate(batch.expires_at) })}
      </span>
    </li>
  )
}

/**
 * The video card plaza: the user's card, the models it pays for and the packs
 * that can be exchanged with wallet balance. Shown only to accounts that take
 * part in the card pool.
 */
export function VideoCards() {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const studioModels = useStudioModels()
  const balance = useStudioBalance(null)

  if (cards.loading) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Video cards')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <Skeleton className='rounded-panel h-72 w-full' />
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }
  if (!cards.open) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Video cards')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant='icon'>
                <FlaskConical aria-hidden />
              </EmptyMedia>
              <EmptyTitle>
                {t('Video cards are in internal testing')}
              </EmptyTitle>
              <EmptyDescription>
                {t(
                  'They are not available for your account yet. Everything else works as usual.'
                )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  const entries: PoolEntry[] = cards.pool.map((item) => ({
    item,
    studio: studioModels.find((model) => model.name === item.model),
  }))
  const cardModels: VideoCardModel[] = entries.map((entry) => ({
    name: entry.item.model,
    label: entry.studio?.label ?? entry.item.model,
    icon: entry.studio?.icon,
  }))
  const expiring = nextExpiringBatch(cards.batches)

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Video cards')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
          <section className='bg-night rounded-panel dark grid items-center gap-8 overflow-hidden p-6 text-white sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]'>
            <div className='flex flex-col items-start gap-4'>
              <Badge variant='outline' className='border-white/30 text-white'>
                <FlaskConical aria-hidden />
                {t('Internal testing')}
              </Badge>
              <h2 className='text-heading-2 font-display'>
                {t('One card, one video, any model in the pool')}
              </h2>
              <p className='text-body-lg text-white/70'>
                {t(
                  'Try every per-video model without doing the maths: each video takes the cards shown here, and a failed video gives them back.'
                )}
              </p>
              <dl className='flex flex-wrap gap-x-10 gap-y-3'>
                <div>
                  <dt className='text-caption text-white/60'>
                    {t('Cards you hold')}
                  </dt>
                  <dd className='text-heading-2 tabular-nums'>{cards.cards}</dd>
                </div>
                <div>
                  <dt className='text-caption text-white/60'>
                    {t('Usable through the API')}
                  </dt>
                  <dd className='text-heading-2 tabular-nums'>
                    {cards.apiCards}
                  </dd>
                </div>
                <div>
                  <dt className='text-caption text-white/60'>
                    {t('Next to expire')}
                  </dt>
                  <dd className='text-heading-2 tabular-nums'>
                    {expiring ? formatCardDate(expiring.expires_at) : '—'}
                  </dd>
                </div>
              </dl>
              <div className='flex flex-wrap gap-2'>
                <Button
                  variant='night'
                  size='lg'
                  nativeButton={false}
                  render={<Link to='/video-studio' />}
                >
                  <Sparkles aria-hidden />
                  {t('Make a video')}
                </Button>
                {cards.packs.length > 0 && (
                  <Button
                    variant='outline'
                    size='lg'
                    nativeButton={false}
                    render={<a href='#video-card-packs' />}
                  >
                    {t('Get video cards')}
                  </Button>
                )}
              </div>
            </div>
            <div className='flex flex-col items-center gap-3'>
              <VideoCard
                className='w-full max-w-md'
                count={cards.cards}
                expiresAt={expiring?.expires_at}
                models={cardModels}
                flippable
              />
              <p className='text-caption text-white/60'>
                {t('Click the card to see its back')}
              </p>
            </div>
          </section>

          <TitledCard
            title={t('Models in the pool')}
            description={t(
              'Each model shows how many cards one video takes. Length does not change the number.'
            )}
            icon={<Layers aria-hidden />}
            disableHoverEffect
            contentClassName='p-3 sm:p-5'
          >
            {entries.length === 0 ? (
              <p className='text-muted-foreground text-sm'>
                {t('No model is in the pool yet.')}
              </p>
            ) : (
              <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
                {entries.map((entry) => (
                  <PoolModelTile key={entry.item.model} entry={entry} />
                ))}
              </div>
            )}
          </TitledCard>

          {cards.packs.length > 0 && (
            <TitledCard
              title={t('Get video cards')}
              description={t(
                'Pay with your wallet balance {{balance}}. Cards work on the site and through the API.',
                {
                  balance: formatWorkCost(balance.quota ?? 0),
                }
              )}
              icon={<Sparkles aria-hidden />}
              disableHoverEffect
              contentClassName='p-3 sm:p-5'
            >
              <div id='video-card-packs' className='scroll-mt-24'>
                <VideoCardPacks className='sm:grid-cols-2 xl:grid-cols-4' />
              </div>
            </TitledCard>
          )}

          <TitledCard
            title={t('Your cards')}
            description={t(
              'The cards that expire first are used first. Gifted cards pay for videos made on the site only.'
            )}
            disableHoverEffect
            contentClassName='px-3 py-1 sm:px-5'
          >
            {cards.batches.length === 0 ? (
              <p className='text-muted-foreground py-3 text-sm'>
                {t('You have no video cards yet.')}
              </p>
            ) : (
              <ul className='divide-y'>
                {cards.batches.map((batch) => (
                  <BatchRow key={batch.id} batch={batch} />
                ))}
              </ul>
            )}
          </TitledCard>

          <VideoCardHistory />
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
