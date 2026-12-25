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
  Plus,
  RectangleEllipsis,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import {
  BalanceCard,
  type BalanceOutlook,
  type BalanceVip,
} from '@/features/wallet/components/balance-card'
import {
  WALLET_CARD_ACTION,
  WALLET_CARD_MAIN_ACTION,
  WalletCard,
  WalletCardFigure,
  WalletCardNotFor,
  WalletCardPair,
} from '@/features/wallet/components/wallet-card'
import { cn } from '@/lib/utils'

import { useVideoCards } from '../hooks/use-video-cards'
import { formatCardDate, nextExpiringBatch } from '../lib/cards'
import { cardCompanies, officialModelName } from '../lib/model-card-art'
import { CardGlyph } from './card-glyph'
import { FoilMark } from './foil-mark'

interface WalletProductsProps {
  quota?: number
  /** Said on the balance card when nothing below repeats it. */
  outlook?: BalanceOutlook
  /** Makes the balance card a VIP member's. */
  vip?: BalanceVip
  /** Opens the online top-up; left out while every gateway is off. */
  onTopUp?: () => void
  onRedeem: () => void
  /** Shows the packs on this page; left out while none is on offer. */
  onGetCards?: () => void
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
  // Official names come with the studio's models; none is read out before.
  const names = new Set(
    studioModels.length === 0 ? [] : models.map((model) => model.name)
  )
  // The number stands out from the word around it, wherever a language puts it.
  const [before, after] = t('{{count}} cards', { count: cards.cards }).split(
    String(cards.cards)
  )

  return (
    <WalletCardPair>
      <BalanceCard
        quota={props.quota ?? 0}
        outlook={props.outlook}
        vip={props.vip}
        onTopUp={props.onTopUp}
        onRedeem={props.onRedeem}
        notFor={
          <WalletCardNotFor
            icon={<RectangleEllipsis />}
            text={t('Fun video cards')}
            note={t('Does not pay for fun video card models')}
          />
        }
      />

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
        <WalletCardFigure
          note={
            expiring && (
              <>
                <CalendarDays className='size-4' aria-hidden />
                <span aria-hidden>{formatCardDate(expiring.expires_at)}</span>
                <span className='sr-only'>
                  {t('{{count}} of them expire on {{date}}', {
                    count: expiring.remaining,
                    date: formatCardDate(expiring.expires_at),
                  })}
                </span>
              </>
            )
          }
        >
          {before}
          <span className='wallet-card-amount card-foil card-emboss'>
            {cards.cards}
          </span>
          {after}
        </WalletCardFigure>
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
          <WalletCardNotFor
            icon={<Wallet />}
            text={t('Balance')}
            note={t(
              'Does not pay for standard models and cannot be turned into balance'
            )}
          />
        </ul>
        <div className='mt-auto flex flex-wrap gap-2.5'>
          {props.onGetCards && (
            <Button
              size='xl'
              className={cn(WALLET_CARD_MAIN_ACTION, 'text-night')}
              onClick={props.onGetCards}
            >
              <Plus aria-hidden />
              {t('Get cards')}
            </Button>
          )}
          <Button
            size='xl'
            variant='outline'
            className={WALLET_CARD_ACTION}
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
    </WalletCardPair>
  )
}
