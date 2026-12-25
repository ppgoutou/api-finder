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
import { getRouteApi, Link } from '@tanstack/react-router'
import { FlaskConical } from 'lucide-react'
import { useLayoutEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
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
import { useTheme } from '@/context/theme-provider'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import type { VideoCardBatch } from './api'
import { PoolModelCard } from './components/pool-model-card'
import { ProductCompare } from './components/product-compare'
import { ProductSwitch } from './components/product-switch'
import { VideoCard, type VideoCardModel } from './components/video-card'
import { VideoCardGuide } from './components/video-card-guide'
import { VideoCardHistory } from './components/video-card-history'
import { VideoCardPacks } from './components/video-card-packs'
import { VideoCardReturnNotice } from './components/video-card-return-notice'
import { useVideoCards } from './hooks/use-video-cards'
import { formatCardDate, nextExpiringBatch } from './lib/cards'
import { officialModelName } from './lib/model-card-art'
import { poolCardRange } from './lib/products'

const route = getRouteApi('/video-cards/')

const PAGE_CLASS =
  'relative mx-auto w-full max-w-7xl px-3 pt-20 pb-16 sm:px-6 sm:pt-24 xl:px-8'

/** Letters of the headline that fit on one line beside the card. */
const HEADLINE_FITS = 20

function Section(props: {
  id?: string
  title: string
  note: string
  children: ReactNode
}) {
  return (
    <section id={props.id} className='flex scroll-mt-24 flex-col gap-5'>
      <div className='flex flex-col gap-1'>
        <h2 className='text-heading-2 font-display'>{props.title}</h2>
        <p className='text-white/70'>{props.note}</p>
      </div>
      {props.children}
    </section>
  )
}

/** One figure about the viewer's own cards, small beside the page's headline. */
function CardFact(props: { label: string; value: string }) {
  return (
    <div className='flex items-baseline gap-1.5'>
      <dt className='text-caption text-white/65'>{props.label}</dt>
      <dd className='text-body-sm font-semibold tabular-nums'>{props.value}</dd>
    </div>
  )
}

function BatchRow(props: { batch: VideoCardBatch }) {
  const { t } = useTranslation()
  const { batch } = props
  const sources: Record<VideoCardBatch['source'], string> = {
    purchase: t('Bought'),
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
        {!!batch.bonus && (
          <Badge variant='secondary'>
            {t('{{count}} extra', { count: batch.bonus })}
          </Badge>
        )}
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
 * The page of the "Fun video cards" product, on a night stage of its own: the
 * card, the models it pays for, the packs on offer and how it differs from the
 * standard models, then the account's own cards. For accounts that take part in
 * the card pool, and for visitors once it is open to everyone.
 */
export function VideoCards() {
  const { t } = useTranslation()
  const { cards: returned } = route.useSearch()
  const navigate = route.useNavigate()
  const cards = useVideoCards()
  const signedIn = useAuthStore((state) => state.auth.user !== null)
  const studioModels = useStudioModels()
  const { setForcedTheme } = useTheme()
  // The product keeps its night look whatever theme the account picked.
  useLayoutEffect(() => {
    if (!cards.open) return
    setForcedTheme('dark')
    return () => setForcedTheme(null)
  }, [cards.open, setForcedTheme])

  if (cards.loading) {
    return (
      <PublicLayout showMainContainer={false}>
        <main className={PAGE_CLASS}>
          <Skeleton className='rounded-panel h-72 w-full' />
        </main>
      </PublicLayout>
    )
  }
  if (!cards.open) {
    return (
      <PublicLayout showMainContainer={false}>
        <main className={PAGE_CLASS}>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant='icon'>
                <FlaskConical aria-hidden />
              </EmptyMedia>
              <EmptyTitle>
                {cards.testing
                  ? t('Video cards are in internal testing')
                  : t('Your account does not need video cards')}
              </EmptyTitle>
              <EmptyDescription>
                {cards.testing
                  ? t(
                      'They are not available for your account yet. Everything else works as usual.'
                    )
                  : t(
                      'You keep paying for every model from your balance, at the prices on the pricing page.'
                    )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </main>
      </PublicLayout>
    )
  }

  const entries = cards.pool.map((item) => ({
    item,
    studio: studioModels.find((model) => model.name === item.model),
  }))
  const cardModels: VideoCardModel[] = entries.map((entry) => ({
    name: entry.item.model,
    label: officialModelName(entry.studio?.label ?? entry.item.model),
    icon: entry.studio?.icon,
  }))
  const expiring = nextExpiringBatch(cards.batches)
  const range = poolCardRange(cards.pool)
  const headline = [t('Popular video models'), t('Play all you like')]
  // Opens the studio on a model these cards pay for.
  const playable = entries.find(
    (entry) => entry.studio && !entry.studio.unavailable
  )

  return (
    <PublicLayout showMainContainer={false}>
      <div className='cards-stage night-surface min-h-svh text-white'>
        <main className={cn(PAGE_CLASS, 'flex flex-col gap-12 sm:gap-16')}>
          <div className='flex flex-col gap-6 sm:gap-10'>
            <ProductSwitch value='cards' />
            {returned && (
              <VideoCardReturnNotice
                status={returned}
                onRetry={() =>
                  document
                    .getElementById('video-card-packs')
                    ?.scrollIntoView({ behavior: 'smooth' })
                }
                onDismiss={() => void navigate({ search: {}, replace: true })}
              />
            )}
            <section className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-center lg:gap-14'>
              {/* As tall as the card beside it: top and bottom line up. */}
              <div className='flex flex-col items-start justify-between gap-4 max-lg:order-2 lg:gap-3 lg:self-stretch'>
                <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
                  <h1
                    className={cn(
                      'font-display flex flex-col',
                      // Longer languages keep to one line each as well.
                      headline.some((line) => line.length > HEADLINE_FITS)
                        ? 'text-heading-2'
                        : 'text-heading-1'
                    )}
                  >
                    <span className='holo-text'>{headline[0]}</span>
                    <span>{headline[1]}</span>
                  </h1>
                  {cards.testing && (
                    <Badge
                      variant='outline'
                      className='self-start border-white/30 text-white lg:mt-4'
                    >
                      <FlaskConical aria-hidden />
                      {t('Internal testing')}
                    </Badge>
                  )}
                </div>
                <p className='text-body max-w-xl text-white/75'>
                  {t(
                    'Buy a pack of video cards and use them on any model here, from {{count}} per video. Length costs nothing extra, and a failed video gives the cards back.',
                    { count: range?.min ?? 1 }
                  )}
                </p>
                {signedIn && (
                  <dl className='flex flex-wrap gap-x-5 gap-y-1'>
                    <CardFact
                      label={t('Your cards')}
                      value={t('{{count}} cards', { count: cards.cards })}
                    />
                    {cards.apiCards !== cards.cards && (
                      <CardFact
                        label={t('Usable through the API')}
                        value={t('{{count}} cards', { count: cards.apiCards })}
                      />
                    )}
                    {expiring && (
                      <CardFact
                        label={t('Next to expire')}
                        value={formatCardDate(expiring.expires_at)}
                      />
                    )}
                  </dl>
                )}
                <div className='flex flex-wrap gap-2.5'>
                  {cards.packs.length > 0 && (
                    <Button
                      size='lg'
                      className='text-night rounded-control bg-white font-semibold hover:bg-white/90'
                      nativeButton={false}
                      render={<a href='#video-card-packs' />}
                    >
                      {t('Get video cards')}
                    </Button>
                  )}
                  <Button
                    size='lg'
                    variant='outline'
                    className='rounded-control font-semibold'
                    nativeButton={false}
                    render={
                      <Link
                        to='/video-studio'
                        search={{ model: playable?.item.model }}
                      />
                    }
                  >
                    {t('Make a video')}
                  </Button>
                </div>
              </div>
              <div className='relative flex flex-col items-center gap-3'>
                <VideoCard
                  className='w-full max-w-md'
                  count={signedIn ? cards.cards : undefined}
                  expiresAt={expiring?.expires_at}
                  models={cardModels}
                  fewestCards={range?.min}
                  flippable
                />
                <p className='text-caption text-white/65 lg:absolute lg:top-full lg:mt-2.5'>
                  {t('Click the card to see its back')}
                </p>
              </div>
            </section>
          </div>

          <Section
            title={t('Models you can play now')}
            note={t(
              'Cards are charged by resolution. Length does not change the number.'
            )}
          >
            {entries.length === 0 ? (
              <p className='text-white/70'>
                {t('No model is in the pool yet.')}
              </p>
            ) : (
              <div className='grid grid-cols-4 gap-x-2 gap-y-5 sm:gap-x-4 sm:gap-y-7'>
                {entries.map((entry) => (
                  <PoolModelCard
                    key={entry.item.model}
                    item={entry.item}
                    studio={entry.studio}
                  />
                ))}
                {/* Fills the row's free place on wide screens. */}
                <aside
                  className={cn(
                    'rounded-card col-span-4 flex flex-col justify-center gap-2 border border-dashed border-white/30 p-5',
                    entries.length % 4 !== 0 && 'lg:col-span-1'
                  )}
                >
                  <h3 className='text-heading-3'>
                    {t('More models on the way')}
                  </h3>
                  <p className='text-body-sm text-white/75'>
                    {t(
                      'New models join this page as they come out. Cards are not tied to a model: the cards you hold work on every model listed here.'
                    )}
                  </p>
                </aside>
              </div>
            )}
          </Section>

          {cards.packs.length > 0 && (
            <Section
              id='video-card-packs'
              title={t('Get video cards')}
              note={t(
                'Paid for directly, not from your balance. They work on the site and through the API. No refunds.'
              )}
            >
              <VideoCardPacks className='sm:grid-cols-2 xl:grid-cols-4' />
            </Section>
          )}

          <Section
            title={t('How it differs from standard models')}
            note={t('The two are paid for separately and never mixed.')}
          >
            <ProductCompare pool={cards.pool} />
          </Section>

          <div className='flex flex-col gap-4 sm:gap-5'>
            {signedIn && (
              <>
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
              </>
            )}

            <VideoCardGuide validDays={cards.purchaseValidDays} />
          </div>
        </main>
      </div>
    </PublicLayout>
  )
}
