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
import {
  CalendarDays,
  Image,
  MessageCircle,
  Plus,
  RectangleEllipsis,
  Sparkles,
  Ticket,
  Video,
  Wallet,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SiteLogoMark } from '@/components/site-name-mark'
import { Button } from '@/components/ui/button'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { useVideoCards } from '../hooks/use-video-cards'
import { formatCardDate, nextExpiringBatch } from '../lib/cards'
import { cardCompanies, officialModelName } from '../lib/model-card-art'
import { CardGlyph } from './card-glyph'
import { CardWeaveLayer } from './card-weave'
import { FoilMark } from './foil-mark'

// Narrower on a phone, where two of them share a row.
const ACTION = 'font-semibold max-sm:gap-1.5 max-sm:px-3 max-sm:text-body'
const MAIN_ACTION = `${ACTION} bg-white hover:bg-white/90`
const OTHER_ACTION = `${ACTION} border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white dark:border-white/35 dark:bg-white/10 dark:hover:bg-white/20`

/** The frame both means of payment share: a card with the site's logo on it. */
function WalletCard(props: {
  id: string
  kind: 'balance' | 'cards'
  title: ReactNode
  children: ReactNode
}) {
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  return (
    <section
      aria-labelledby={props.id}
      className='wallet-card holo-edge holo-flow rounded-panel'
      data-kind={props.kind}
    >
      {props.kind === 'cards' && (
        <>
          <img
            className='wallet-card-media'
            src='/video-card/card-poster.jpg'
            alt=''
          />
          <div className='wallet-card-scrim' />
        </>
      )}
      <CardWeaveLayer plain={props.kind === 'balance'} />
      <div className='relative flex h-full flex-col gap-4 p-5 sm:gap-5 sm:p-6'>
        <div className='flex items-center justify-between gap-3'>
          <h2
            id={props.id}
            className='text-body-sm flex items-center gap-2 font-semibold'
          >
            {props.title}
          </h2>
          <SiteLogoMark name={systemName} variant='symbol' className='h-6.5' />
        </div>
        {props.children}
      </div>
      <div className='card-shine' />
    </section>
  )
}

/** Something the balance pays for, as an icon with its name. */
function Use(props: { icon: ReactNode; text: string }) {
  return (
    <span className='flex flex-auto flex-col items-center gap-1'>
      {props.icon}
      {props.text}
    </span>
  )
}

/** What a means of payment is not for, set apart and crossed out. */
function NotFor(props: { icon: ReactNode; text: string; note: string }) {
  return (
    <li className='flex shrink-0 border-s border-white/25 ps-3 sm:ps-5'>
      <span
        aria-hidden
        className='flex flex-col items-center gap-1 text-center max-sm:max-w-22'
      >
        <span className='struck-icon'>{props.icon}</span>
        {props.text}
      </span>
      <span className='sr-only'>{props.note}</span>
    </li>
  )
}

interface WalletProductsProps {
  quota?: number
  /** Opens the online top-up; left out while every gateway is off. */
  onTopUp?: () => void
  onRedeem: () => void
}

/**
 * The balance and the video cards side by side as two cards, each showing in
 * icons what it pays for. Renders nothing for an account outside the card pool.
 */
export function WalletProducts(props: WalletProductsProps) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const studioModels = useStudioModels()
  if (!cards.open) return null

  const expiring = nextExpiringBatch(cards.batches)
  const models = cards.pool.map((item) => {
    const studio = studioModels.find((model) => model.name === item.model)
    return {
      // Two lines of one model, such as a fast one, share its official name.
      name: officialModelName(studio?.label ?? item.model),
      icon: studio?.icon,
    }
  })
  const names = new Set(models.map((model) => model.name))
  // The number stands out from the word around it, wherever a language puts it.
  const [before, after] = t('{{count}} cards', { count: cards.cards }).split(
    String(cards.cards)
  )

  return (
    <div className='grid gap-4 md:grid-cols-2'>
      <WalletCard
        id='wallet-balance'
        kind='balance'
        title={
          <>
            <Wallet className='size-5' aria-hidden />
            {t('Balance')}
          </>
        }
      >
        <p className='wallet-card-amount tabular-nums'>
          {formatQuota(props.quota ?? 0)}
        </p>
        <ul className='wallet-card-strip'>
          <li className='flex flex-1'>
            <span aria-hidden className='flex flex-1 gap-2'>
              <Use icon={<Video />} text={t('Video')} />
              <Use icon={<Image />} text={t('Image')} />
              <Use icon={<MessageCircle />} text={t('Chat')} />
            </span>
            <span className='sr-only'>
              {t('Standard models: video, image and chat')}
            </span>
          </li>
          <NotFor
            icon={<RectangleEllipsis />}
            text={t('Fun video cards')}
            note={t('Does not pay for fun video card models')}
          />
        </ul>
        <div className='mt-auto flex flex-wrap gap-2.5'>
          {props.onTopUp && (
            <Button
              size='xl'
              className={cn(MAIN_ACTION, 'text-brand')}
              onClick={props.onTopUp}
            >
              <Plus aria-hidden />
              {t('Top up')}
            </Button>
          )}
          <Button
            size='xl'
            variant='outline'
            className={OTHER_ACTION}
            onClick={props.onRedeem}
          >
            <Ticket aria-hidden />
            {t('Use a code')}
          </Button>
        </div>
      </WalletCard>

      <WalletCard
        id='wallet-video-cards'
        kind='cards'
        title={
          <>
            <CardGlyph className='h-4.5 w-6.5' />
            {t('Fun video cards')}
          </>
        }
      >
        <div className='flex flex-wrap items-end justify-between gap-x-4 gap-y-1'>
          <p className='text-body-lg font-semibold tabular-nums'>
            {before}
            <span className='wallet-card-amount card-foil card-emboss'>
              {cards.cards}
            </span>
            {after}
          </p>
          {expiring && (
            <p className='text-body-sm flex items-center gap-1.5 tabular-nums'>
              <CalendarDays className='size-4' aria-hidden />
              <span aria-hidden>{formatCardDate(expiring.expires_at)}</span>
              <span className='sr-only'>
                {t('{{count}} of them expire on {{date}}', {
                  count: expiring.remaining,
                  date: formatCardDate(expiring.expires_at),
                })}
              </span>
            </p>
          )}
        </div>
        <ul className='wallet-card-strip'>
          {names.size > 0 && (
            <li className='flex min-w-0 flex-1 items-center justify-between'>
              {cardCompanies(models.map((model) => model.icon))
                .slice(0, 6)
                .map((brand) => (
                  <FoilMark key={brand.logo} brand={brand} />
                ))}
              <span className='sr-only'>
                {t('Fun video card models: {{models}}', {
                  models: [...names].join(' · '),
                })}
              </span>
            </li>
          )}
          <NotFor
            icon={<Wallet />}
            text={t('Balance')}
            note={t(
              'Does not pay for standard models and cannot be turned into balance'
            )}
          />
        </ul>
        <div className='mt-auto flex flex-wrap gap-2.5'>
          <Button
            size='xl'
            className={cn(MAIN_ACTION, 'text-night')}
            nativeButton={false}
            render={<Link to='/video-cards' hash='video-card-packs' />}
          >
            <Plus aria-hidden />
            {t('Get cards')}
          </Button>
          <Button
            size='xl'
            variant='outline'
            className={OTHER_ACTION}
            nativeButton={false}
            render={
              <Link
                to='/video-studio'
                search={{ model: cards.pool[0]?.model }}
              />
            }
          >
            <Sparkles aria-hidden />
            {t('Make a video')}
          </Button>
        </div>
      </WalletCard>
    </div>
  )
}
