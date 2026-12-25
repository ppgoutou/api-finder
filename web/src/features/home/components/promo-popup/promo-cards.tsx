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
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { MouseEventHandler, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { buttonVariants } from '@/components/ui/button'
import { useAffiliateProgram } from '@/features/affiliate/api'
import { Countdown } from '@/features/affiliate/components/countdown'
import {
  useEndLabels,
  usePromoName,
} from '@/features/affiliate/hooks/use-promo'
import {
  getVipBenefits,
  getVipSavingPercent,
  getVipUpgradeRule,
  useMembership,
  useVipCompare,
} from '@/features/membership'
import { useModelDisplayName } from '@/features/pricing/hooks'
import { CardGlyph } from '@/features/video-cards/components/card-glyph'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { packBonus } from '@/features/video-cards/lib/card-purchase'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'
import { poolCardRange } from '@/features/video-cards/lib/products'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import type { AffiliateProgram } from '@/features/wallet/types'
import { toIntlLocale } from '@/i18n/languages'
import { trackEvent } from '@/lib/analytics'
import { formatQuota } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  getPromoBonusShare,
  getPromoDescriptionSize,
  getPromoPriceRatio,
  getPromoModelGroups,
  PROMO_DEFAULT_HREF,
  type PromoCard,
  type PromoSingleModel,
  type PromoTextSize,
} from '../../lib/promo-popup'
import {
  getLowestCardQuota,
  getPromoCardSeries,
} from '../../lib/promo-video-cards'
import { getPriceDiscount } from '../../lib/video-home'

type PromoCardProps = {
  card: PromoCard
  /** Runs when a link in the card is followed. */
  onNavigate?: MouseEventHandler<HTMLAnchorElement>
  /** The model's animated cover from the model square, behind the header. */
  cover?: string
}

const CARD_CLASS = 'flex h-[484px] flex-col max-sm:h-[404px]'
const MEDIA_CLASS =
  'flex shrink-0 flex-col px-8 py-7 text-white max-sm:px-5 max-sm:py-5'
const BODY_CLASS =
  'flex min-h-0 flex-1 flex-col px-8 py-6 max-sm:px-5 max-sm:py-4'
const DEAL_PILL_CLASS =
  'rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-400'
const SALE_TEXT_CLASS = 'text-amber-700 dark:text-amber-400'
// Titles keep the admin's line breaks and fill each line before wrapping.
const TITLE_CLASS = 'whitespace-pre-line text-pretty'
const DESCRIPTION_SIZE_CLASS: Record<PromoTextSize, string> = {
  large: 'text-lg leading-8 max-sm:text-base max-sm:leading-7',
  medium: 'text-base leading-7 max-sm:text-body-lg max-sm:leading-6',
  small: 'text-sm leading-[22px]',
}

function useEndDateLabel(endsAt: string): string {
  const { i18n, t } = useTranslation()
  if (!endsAt) return ''
  const [year, month, day] = endsAt.split('-').map(Number)
  const date = new Date(year, month - 1, day).toLocaleDateString(
    toIntlLocale(i18n.resolvedLanguage || i18n.language),
    { month: 'short', day: 'numeric' }
  )
  return t('Ends {{date}}', { date })
}

function PromoLink(props: {
  href: string
  variant?: 'default' | 'outline'
  onNavigate?: MouseEventHandler<HTMLAnchorElement>
  children: ReactNode
}) {
  const external = props.href.startsWith('https://')
  return (
    <a
      href={props.href}
      onClick={props.onNavigate}
      className={cn(
        buttonVariants({ variant: props.variant ?? 'default' }),
        'h-11.5 min-w-0 flex-1 rounded-xl text-body-lg'
      )}
      {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {props.children}
    </a>
  )
}

/**
 * The model square's animated cover behind a dark card header, darkened on
 * the text side so the copy stays readable. The header must be `isolate`.
 */
function PromoCover(props: { src?: string }) {
  if (!props.src) return null
  return (
    <>
      <img
        src={props.src}
        alt=''
        aria-hidden
        decoding='async'
        data-slot='promo-cover'
        className='absolute inset-0 -z-10 size-full object-cover'
      />
      <div
        aria-hidden
        className='from-ink/90 via-ink/60 to-ink/5 absolute inset-0 -z-10 bg-linear-to-r'
      />
    </>
  )
}

function PromoCopy(props: { card: PromoCard }) {
  return (
    <>
      {props.card.title && (
        <h3
          className={cn(
            'line-clamp-2 text-[22px] leading-[30px] font-bold max-sm:text-lg',
            TITLE_CLASS
          )}
        >
          {props.card.title}
        </h3>
      )}
      {props.card.description && (
        <p className='text-muted-foreground mt-2 line-clamp-2 text-sm leading-[22px] whitespace-pre-line'>
          {props.card.description}
        </p>
      )}
    </>
  )
}

function ModelPromoCard(props: PromoCardProps) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const card = props.card
  const endLabel = useEndDateLabel(card.endsAt)
  const ratio = getPromoPriceRatio(card.salePrice, card.originalPrice)
  return (
    <article className={CARD_CLASS}>
      <div
        className={cn(
          MEDIA_CLASS,
          'bg-ink relative isolate h-[248px] overflow-hidden max-sm:h-[196px]'
        )}
      >
        <PromoCover src={props.cover} />
        <div className='flex items-center gap-2 pr-10 sm:pr-8'>
          <span className={DEAL_PILL_CLASS}>{t('Limited-time price')}</span>
          {endLabel && (
            <span className='text-body-sm text-white/70'>{endLabel}</span>
          )}
        </div>
        <div className='mt-4 flex min-w-0 items-center gap-3 max-sm:mt-3'>
          {card.icon && (
            <span className='shrink-0' aria-hidden>
              {getLobeIcon(card.icon, 36)}
            </span>
          )}
          <p className='min-w-0 truncate font-mono text-[40px] leading-12 font-semibold tracking-tight max-sm:text-[28px] max-sm:leading-9'>
            {displayName(card.modelName)}
          </p>
        </div>
        {ratio === null ? (
          <p className='mt-auto text-[32px] leading-10 font-bold text-amber-400'>
            {card.salePrice}
            <span className='text-sm font-normal'> {card.unit}</span>
          </p>
        ) : (
          <div className='mt-auto grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3'>
            <span className='text-body-sm font-semibold text-amber-400'>
              {t('Sale')}
            </span>
            <span className='block h-2.5 rounded-full bg-white/10'>
              <span
                className='block h-2.5 rounded-full bg-amber-400'
                style={{ width: `${ratio * 100}%` }}
              />
            </span>
            <span className='text-right text-lg font-bold text-amber-400'>
              {card.salePrice}
              <span className='text-xs font-normal'> {card.unit}</span>
            </span>
            <span className='text-body-sm text-white/70'>{t('Original')}</span>
            <span className='block h-2.5 rounded-full bg-white/30' />
            <span className='text-right text-sm text-white/70 line-through'>
              {card.originalPrice} {card.unit}
            </span>
          </div>
        )}
      </div>
      <div className={BODY_CLASS}>
        <PromoCopy card={card} />
        <div className='mt-auto flex gap-3'>
          <PromoLink
            href={card.href || PROMO_DEFAULT_HREF.model}
            onNavigate={props.onNavigate}
          >
            {t('Try now')}
          </PromoLink>
          <PromoLink
            href='/pricing'
            variant='outline'
            onNavigate={props.onNavigate}
          >
            {t('View all prices')}
          </PromoLink>
        </div>
      </div>
    </article>
  )
}

function RechargePromoCard(props: PromoCardProps) {
  const { t } = useTranslation()
  const card = props.card
  const endLabel = useEndDateLabel(card.endsAt)
  const headline = card.tiers[0]
  const bonusShare = headline ? getPromoBonusShare(headline) : null
  return (
    <article className={CARD_CLASS}>
      <div className={cn(MEDIA_CLASS, 'bg-brand')}>
        <div className='flex items-center gap-2 pr-10 sm:pr-8'>
          <span className='text-brand-hover rounded-full bg-white px-2.5 py-1 text-xs font-semibold'>
            {t('Top-up offer')}
          </span>
          {endLabel && <span className='text-body-sm'>{endLabel}</span>}
        </div>
        {/* The admin's title wins; otherwise the first tier is the headline. */}
        {(card.title || headline) && (
          <h3
            className={cn(
              'mt-4 line-clamp-3 text-[32px] leading-10 font-bold max-sm:mt-3 max-sm:text-[24px] max-sm:leading-8',
              TITLE_CLASS
            )}
          >
            {card.title || t('Pay {{pay}}, get {{bonus}} free', headline)}
          </h3>
        )}
        {bonusShare !== null && (
          <div className='mt-6 max-sm:mt-4'>
            <div className='flex h-3 gap-1'>
              <span className='flex-1 rounded-l-full rounded-r-sm bg-white' />
              <span
                className='rounded-l-sm rounded-r-full bg-amber-400'
                style={{ width: `max(${bonusShare * 100}%, 12px)` }}
              />
            </div>
            <div className='text-body-sm mt-2 flex justify-between'>
              <span>{t('Top-up amount')}</span>
              <span className='font-semibold'>{t('Bonus')}</span>
            </div>
          </div>
        )}
      </div>
      <div className={BODY_CLASS}>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {card.tiers.length > 1 && (
            <ul className='grid grid-cols-3 gap-2.5'>
              {card.tiers.map((tier) => (
                <li
                  key={`${tier.pay}-${tier.bonus}`}
                  className='bg-surface-muted dark:bg-muted min-w-0 rounded-xl p-3 max-sm:p-2'
                >
                  <p className='truncate text-base font-bold max-sm:text-sm'>
                    {tier.pay}
                  </p>
                  <p className='text-brand-hover dark:text-brand-on-dark text-body-sm mt-0.5 truncate'>
                    {t('+{{bonus}} free', { bonus: tier.bonus })}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {card.description && (
            <p
              className={cn(
                'text-muted-foreground whitespace-pre-line',
                // Tier tiles take the room, so a description beside them stays small.
                DESCRIPTION_SIZE_CLASS[
                  card.tiers.length > 1
                    ? 'small'
                    : getPromoDescriptionSize(card.description)
                ],
                card.tiers.length > 1 && 'mt-3.5'
              )}
            >
              {card.description}
            </p>
          )}
        </div>
        <div className='mt-4 flex shrink-0'>
          <PromoLink
            href={card.href || PROMO_DEFAULT_HREF.recharge}
            onNavigate={props.onNavigate}
          >
            {t('Top up now')}
          </PromoLink>
        </div>
      </div>
    </article>
  )
}

/** The deals of one model: the model once, then a tile per price option. */
function SingleModelDeals(props: {
  model: PromoSingleModel
  href: string
  onNavigate?: MouseEventHandler<HTMLAnchorElement>
}) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const model = props.model
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2'>
      <div className='bg-surface-muted dark:bg-muted flex min-w-0 shrink-0 items-center gap-3 rounded-xl px-4 py-3 max-sm:px-3 max-sm:py-2'>
        {model.icon && (
          <span className='shrink-0' aria-hidden>
            {getLobeIcon(model.icon, 28)}
          </span>
        )}
        <span className='min-w-0 flex-1 truncate font-mono text-base font-semibold'>
          {displayName(model.modelName)}
        </span>
        <span className='text-muted-foreground shrink-0 text-xs'>
          {t('{{count}} price options', { count: model.tiles.length })}
        </span>
      </div>
      <ul className='grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-2'>
        {model.tiles.map((tile) => {
          const ratio = getPromoPriceRatio(tile.salePrice, tile.originalPrice)
          return (
            <li
              key={`${tile.label}:${tile.unit}:${tile.salePrice}`}
              className='flex min-h-0'
            >
              <a
                href={props.href}
                onClick={props.onNavigate}
                className={cn(
                  'bg-surface-muted dark:bg-muted hover:ring-brand/40 relative flex min-w-0 flex-1 flex-col justify-center rounded-xl px-4 ring-1 ring-transparent transition-shadow max-sm:px-3',
                  tile.lowest && 'ring-2 ring-amber-400 hover:ring-amber-400'
                )}
              >
                {tile.lowest && (
                  <span className='text-ink absolute top-2 right-2 rounded-md bg-amber-400 px-1.5 text-[11px] font-bold'>
                    {t('Lowest')}
                  </span>
                )}
                {tile.label && (
                  <span className='text-muted-foreground text-body-sm truncate font-semibold'>
                    {tile.label}
                  </span>
                )}
                <span className='flex min-w-0 items-baseline gap-1 whitespace-nowrap'>
                  <span
                    className={cn(
                      'text-[30px] leading-[38px] font-bold max-sm:text-2xl max-sm:leading-8',
                      SALE_TEXT_CLASS
                    )}
                  >
                    {tile.salePrice}
                  </span>
                  {tile.unit && (
                    <span className='text-muted-foreground text-body-sm'>
                      {tile.unit}
                    </span>
                  )}
                </span>
                {ratio !== null && (
                  <span className='text-muted-foreground truncate text-xs line-through'>
                    {tile.originalPrice}
                  </span>
                )}
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * The deals of several models: each model named once, its price options
 * side by side under the name.
 */
function ModelGroupDeals(props: {
  groups: PromoSingleModel[]
  href: string
  onNavigate?: MouseEventHandler<HTMLAnchorElement>
}) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  return (
    <ul className='flex min-h-0 flex-1 flex-col gap-2'>
      {props.groups.map((group) => (
        <li
          key={group.modelName}
          data-slot='promo-model-group'
          className='bg-surface-muted dark:bg-muted flex min-h-0 flex-1 flex-col justify-center gap-1.5 rounded-xl px-4 py-2.5 max-sm:px-3 max-sm:py-2'
        >
          <span className='flex min-w-0 items-center gap-2'>
            {group.icon && (
              <span className='shrink-0' aria-hidden>
                {getLobeIcon(group.icon, 20)}
              </span>
            )}
            <span className='min-w-0 truncate font-mono text-sm font-semibold'>
              {displayName(group.modelName)}
            </span>
          </span>
          <span
            className='grid gap-2'
            style={{
              gridTemplateColumns: `repeat(${group.tiles.length}, minmax(0, 1fr))`,
            }}
          >
            {group.tiles.map((tile) => {
              const ratio = getPromoPriceRatio(
                tile.salePrice,
                tile.originalPrice
              )
              return (
                <a
                  key={`${tile.label}:${tile.unit}:${tile.salePrice}`}
                  href={props.href}
                  onClick={props.onNavigate}
                  className={cn(
                    'bg-background dark:bg-card hover:ring-brand/40 relative flex min-w-0 flex-col rounded-lg px-3 py-1.5 ring-1 ring-transparent transition-shadow max-sm:px-2',
                    tile.lowest && 'ring-2 ring-amber-400 hover:ring-amber-400'
                  )}
                >
                  {tile.label && (
                    <span className='text-muted-foreground truncate text-xs font-semibold'>
                      {tile.label}
                      {tile.lowest && (
                        <span className='text-ink ml-1.5 rounded bg-amber-400 px-1 text-[10px] font-bold'>
                          {t('Lowest')}
                        </span>
                      )}
                    </span>
                  )}
                  <span className='flex min-w-0 items-baseline gap-1 whitespace-nowrap'>
                    <span
                      className={cn(
                        'text-xl leading-7 font-bold max-sm:text-lg max-sm:leading-6',
                        SALE_TEXT_CLASS
                      )}
                    >
                      {tile.salePrice}
                    </span>
                    {tile.unit && (
                      <span className='text-muted-foreground truncate text-xs'>
                        {tile.unit}
                      </span>
                    )}
                  </span>
                  {ratio !== null && (
                    <span className='text-muted-foreground truncate text-[11px] line-through'>
                      {tile.originalPrice}
                    </span>
                  )}
                </a>
              )
            })}
          </span>
        </li>
      ))}
    </ul>
  )
}

function ListPromoCard(props: PromoCardProps) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const card = props.card
  const endLabel = useEndDateLabel(card.endsAt)
  const href = card.href || PROMO_DEFAULT_HREF.list
  // A model with several price options is named once, its options beside it.
  const groups = getPromoModelGroups(card)
  const single = groups?.length === 1 ? groups[0] : null
  // Up to two models get large price tiles; more share the height in slim rows.
  const roomy = single !== null || card.deals.length <= 2
  return (
    <article className={CARD_CLASS}>
      <div
        className={cn(
          MEDIA_CLASS,
          'bg-ink relative isolate overflow-hidden py-5 max-sm:py-4',
          // A cover gets a taller header, so the art shows above the copy.
          props.cover && 'min-h-[168px] max-sm:min-h-[136px]'
        )}
      >
        <PromoCover src={props.cover} />
        <div className='flex items-center gap-2 pr-10 sm:pr-8'>
          <span className={DEAL_PILL_CLASS}>{t('Limited-time deals')}</span>
          {endLabel && (
            <span className='text-body-sm text-white/70'>{endLabel}</span>
          )}
        </div>
        <h3
          className={cn(
            'mt-2.5 line-clamp-2 text-2xl leading-8 font-bold max-sm:mt-1.5 max-sm:text-lg max-sm:leading-7',
            TITLE_CLASS
          )}
        >
          {card.title || t('These models are on sale')}
        </h3>
        {card.description && (
          <p
            className={cn(
              'mt-1.5 line-clamp-2 whitespace-pre-line text-sm leading-[22px] text-white/75 max-sm:mt-1 max-sm:text-xs max-sm:leading-[18px]',
              !roomy && 'max-sm:line-clamp-1'
            )}
          >
            {card.description}
          </p>
        )}
      </div>
      <div className='flex min-h-0 flex-1 flex-col gap-3 px-8 pt-4 pb-6 max-sm:gap-2 max-sm:px-4 max-sm:pt-3 max-sm:pb-4'>
        {single && (
          <SingleModelDeals
            model={single}
            href={href}
            onNavigate={props.onNavigate}
          />
        )}
        {groups && !single && (
          <ModelGroupDeals
            groups={groups}
            href={href}
            onNavigate={props.onNavigate}
          />
        )}
        {!groups && (
          <ul className='flex min-h-0 flex-1 flex-col gap-2'>
            {card.deals.map((deal) => {
              const ratio = getPromoPriceRatio(
                deal.salePrice,
                deal.originalPrice
              )
              const discount = ratio === null ? null : getPriceDiscount(ratio)
              return (
                <li
                  key={`${deal.modelName}:${deal.priceOption}`}
                  className='flex max-h-40 min-h-0 flex-1'
                >
                  <a
                    href={href}
                    onClick={props.onNavigate}
                    className='bg-surface-muted dark:bg-muted hover:ring-brand/40 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-4 ring-1 ring-transparent transition-shadow max-sm:px-3'
                  >
                    {deal.icon && (
                      <span className='shrink-0' aria-hidden>
                        {getLobeIcon(deal.icon, roomy ? 32 : 20)}
                      </span>
                    )}
                    <span className='min-w-0 flex-1'>
                      <span
                        className={cn(
                          'block truncate font-mono font-semibold',
                          roomy ? 'text-base max-sm:text-sm' : 'text-sm'
                        )}
                      >
                        {displayName(deal.modelName)}
                      </span>
                      {(discount || ratio !== null) && (
                        <span
                          className={cn(
                            'flex items-center gap-2',
                            roomy ? 'mt-2' : 'mt-0.5'
                          )}
                        >
                          {discount && (
                            <span
                              className={cn(
                                'text-ink rounded-md bg-amber-400 font-bold whitespace-nowrap',
                                roomy
                                  ? 'px-2 py-0.5 text-sm'
                                  : 'px-1.5 text-[11px]'
                              )}
                            >
                              {t('{{percentOff}}% off', discount)}
                            </span>
                          )}
                          {ratio !== null && (
                            <span className='text-muted-foreground truncate text-xs line-through'>
                              {deal.originalPrice}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className='shrink-0 text-right'>
                      <span
                        className={cn(
                          'block font-bold whitespace-nowrap',
                          SALE_TEXT_CLASS,
                          roomy
                            ? 'text-[32px] leading-10 max-sm:text-2xl max-sm:leading-8'
                            : 'text-lg leading-6'
                        )}
                      >
                        {deal.salePrice}
                      </span>
                      {deal.unit && (
                        <span
                          className={cn(
                            'text-muted-foreground block whitespace-nowrap',
                            roomy ? 'text-xs' : 'text-[11px]'
                          )}
                        >
                          {deal.unit}
                        </span>
                      )}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
        <div className='flex shrink-0'>
          <PromoLink href={href} onNavigate={props.onNavigate}>
            {t('View all deals')}
          </PromoLink>
        </div>
      </div>
    </article>
  )
}

/**
 * Invites standard members to VIP with the program's own benefits; the
 * admin's title and description replace the default copy.
 */
function VipPromoCard(props: PromoCardProps) {
  const { t } = useTranslation()
  const card = props.card
  const { data: info } = useMembership()
  const openCompare = useVipCompare((state) => state.openCompare)
  const endLabel = useEndDateLabel(card.endsAt)
  if (!info?.enabled) return null
  const savingPercent = getVipSavingPercent(info)
  const rule = getVipUpgradeRule(info, t)
  const benefits = getVipBenefits(info, t).slice(0, 4)
  let headline = t('Become VIP and pay less')
  if (savingPercent > 0) {
    headline = t('Save {{percent}}% on every model as a VIP', {
      percent: savingPercent,
    })
  }
  return (
    <article className={CARD_CLASS}>
      <div className={cn(MEDIA_CLASS, 'bg-linear-135 from-vip-from to-vip-to')}>
        <div className='flex items-center gap-2 pr-10 sm:pr-8'>
          <span className='text-vip-to-hover rounded-full bg-white px-2.5 py-1 text-xs font-semibold'>
            {t('VIP membership')}
          </span>
          {endLabel && <span className='text-body-sm'>{endLabel}</span>}
        </div>
        <h3
          className={cn(
            'mt-4 line-clamp-3 text-[32px] leading-10 font-bold max-sm:mt-3 max-sm:text-[24px] max-sm:leading-8',
            TITLE_CLASS
          )}
        >
          {card.title || headline}
        </h3>
        {rule && <p className='mt-2 text-sm text-white/95'>{rule}</p>}
      </div>
      <div className={BODY_CLASS}>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {card.description ? (
            <p
              className={cn(
                'text-muted-foreground whitespace-pre-line',
                DESCRIPTION_SIZE_CLASS[
                  getPromoDescriptionSize(card.description)
                ]
              )}
            >
              {card.description}
            </p>
          ) : (
            <ul className='grid gap-2.5'>
              {benefits.map((benefit) => (
                <li key={benefit.id} className='flex items-center gap-2'>
                  <HugeiconsIcon
                    icon={CheckmarkCircle02Icon}
                    className='text-vip size-4 shrink-0'
                    aria-hidden
                  />
                  <span className='font-medium'>{benefit.title}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className='mt-4 flex shrink-0 gap-3'>
          <PromoLink
            href={card.href || PROMO_DEFAULT_HREF.vip}
            onNavigate={(event) => {
              trackEvent('vip_cta_click', {
                placement: 'promo-popup',
                target: 'vip-page',
              })
              props.onNavigate?.(event)
            }}
          >
            {t('Learn about VIP')}
          </PromoLink>
          <button
            type='button'
            onClick={() => openCompare('promo-popup')}
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'h-11.5 min-w-0 flex-1 rounded-xl text-body-lg'
            )}
          >
            {t('Compare benefits')}
          </button>
        </div>
      </div>
    </article>
  )
}

/**
 * The referral program with its live terms: the rate, the promotion's end
 * and a countdown; the admin's title and description replace the default
 * copy.
 */
function AffiliatePromoCard(props: PromoCardProps) {
  const { data: program } = useAffiliateProgram()
  if (!program || program.rebate_percent <= 0) return null
  return <AffiliatePromoCardBody {...props} program={program} />
}

function AffiliatePromoCardBody(
  props: PromoCardProps & { program: AffiliateProgram }
) {
  const { t } = useTranslation()
  const card = props.card
  const program = props.program
  const promoActive = program.promo_ends_at > 0
  const promoName = usePromoName(program)
  const labels = useEndLabels(program.promo_ends_at)
  const signedIn = useAuthStore((state) => Boolean(state.auth.user?.id))

  const points = [
    promoActive
      ? t('Payments made by {{time}} earn {{percent}}%', {
          time: labels.endTime,
          percent: program.rebate_percent,
        })
      : t('{{percent}}% of every top-up and redemption code', {
          percent: program.rebate_percent,
        }),
    program.later_percent > 0
      ? t('{{later}}% of every payment after that, for life', {
          later: program.later_percent,
        })
      : t('Free to join, no review'),
    program.withdraw_enabled
      ? t('Cash out from {{min}}', {
          min: formatQuota(program.withdraw_min_quota),
        })
      : t('Spend it on any model'),
  ]

  return (
    <article className={CARD_CLASS}>
      <div
        className={cn(MEDIA_CLASS, 'bg-linear-135 from-destructive to-warning')}
      >
        <div className='flex flex-wrap items-center gap-2 pr-10 sm:pr-8'>
          <span className='text-destructive rounded-full bg-white px-2.5 py-1 text-xs font-semibold'>
            {t('Referral rebate')}
          </span>
          {promoActive && (
            <span className='text-body-sm font-semibold'>{promoName}</span>
          )}
        </div>
        <h3
          className={cn(
            'mt-4 line-clamp-3 text-[32px] leading-10 font-bold max-sm:mt-3 max-sm:text-[24px] max-sm:leading-8',
            TITLE_CLASS
          )}
        >
          {card.title ||
            t('Invite friends, earn {{percent}}% commission', {
              percent: program.rebate_percent,
            })}
        </h3>
        {promoActive && (
          <p className='mt-2 flex flex-wrap items-center gap-x-2 text-sm text-white/95'>
            <span>{t('Ends in')}</span>
            <Countdown endsAt={program.promo_ends_at} size='sm' />
          </p>
        )}
      </div>
      <div className={BODY_CLASS}>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {card.description ? (
            <p
              className={cn(
                'text-muted-foreground whitespace-pre-line',
                DESCRIPTION_SIZE_CLASS[
                  getPromoDescriptionSize(card.description)
                ]
              )}
            >
              {card.description}
            </p>
          ) : (
            <>
              {promoActive && program.later_percent > 0 && (
                <div className='mb-5 grid grid-cols-2 gap-3 max-sm:hidden'>
                  <div className='border-destructive/40 bg-destructive/10 rounded-card border px-4 py-3'>
                    <div className='text-destructive font-display text-3xl font-bold max-sm:text-2xl'>
                      {program.rebate_percent}%
                    </div>
                    <div className='text-muted-foreground text-sm'>
                      {t('Before it ends')}
                    </div>
                  </div>
                  <div className='bg-muted/50 rounded-card px-4 py-3'>
                    <div className='text-muted-foreground font-display text-3xl font-bold max-sm:text-2xl'>
                      {program.later_percent}%
                    </div>
                    <div className='text-muted-foreground text-sm'>
                      {t('After the promotion')}
                    </div>
                  </div>
                </div>
              )}
              <ul className='grid gap-2.5'>
                {points.map((point) => (
                  <li key={point} className='flex items-center gap-2'>
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      className='text-destructive size-4 shrink-0'
                      aria-hidden
                    />
                    <span className='font-medium'>{point}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className='mt-4 flex shrink-0 gap-3'>
          <PromoLink
            href={card.href || PROMO_DEFAULT_HREF.affiliate}
            onNavigate={props.onNavigate}
          >
            {t('See the offer')}
          </PromoLink>
          <PromoLink
            href={signedIn ? '/wallet' : '/sign-up'}
            variant='outline'
            onNavigate={props.onNavigate}
          >
            {signedIn ? t('Get my referral link') : t('Join for free')}
          </PromoLink>
        </div>
      </div>
    </article>
  )
}

/** The picture printed on the video card itself. */
const VIDEO_CARD_POSTER = '/video-card/card-poster.jpg'
/** Packs that fit side by side under the header. */
const VIDEO_CARD_PACKS = 4

/**
 * The video cards with their live offer: how many models one card plays, by
 * series, and the packs with the extra cards they bring; the admin's title
 * and description replace the default copy.
 */
function VideoCardsPromoCard(props: PromoCardProps) {
  const { t } = useTranslation()
  const card = props.card
  const cards = useVideoCards()
  const studioModels = useStudioModels()
  const signedIn = useAuthStore((state) => Boolean(state.auth.user?.id))
  const endLabel = useEndDateLabel(card.endsAt)
  if (!cards.open || cards.pool.length === 0 || cards.packs.length === 0) {
    return null
  }

  // Official names come with the studio's models; the row waits for them.
  const series =
    studioModels.length === 0
      ? []
      : getPromoCardSeries(
          cards.pool.map((item) => {
            const studio = studioModels.find(
              (model) => model.name === item.model
            )
            return {
              label: officialModelName(studio?.label ?? item.model),
              icon: studio?.icon,
            }
          })
        )
  const fewest = poolCardRange(cards.pool)?.min ?? 1
  const cardQuota = getLowestCardQuota(cards.packs)
  const usdt = cards.payMethods.includes('usdt')
  const packs = cards.packs.slice(0, VIDEO_CARD_PACKS)
  const firstPaymentExtra = packs.some((pack) => (pack.new_user_bonus ?? 0) > 0)
  const usdtExtra = usdt && packs.some((pack) => (pack.usdt_bonus ?? 0) > 0)
  let extraNote = ''
  if (firstPaymentExtra && usdtExtra) {
    extraNote = t('Extra cards on your first payment and with USDT')
  } else if (firstPaymentExtra) {
    extraNote = t('Extra cards on your first payment')
  } else if (usdtExtra) {
    extraNote = t('Extra cards when you pay with USDT')
  }
  const facts = [
    t('From {{count}} per video', { count: fewest }),
    ...(cardQuota === null
      ? []
      : [t('From {{price}} per card', { price: formatWorkCost(cardQuota) })]),
  ]

  return (
    <article className={CARD_CLASS}>
      <div
        className={cn(
          MEDIA_CLASS,
          'bg-night relative isolate overflow-hidden py-6 max-sm:py-4'
        )}
      >
        <PromoCover src={VIDEO_CARD_POSTER} />
        <div className='flex items-center gap-2 pr-10 sm:pr-8'>
          <span className='flex items-center gap-1.5 rounded-full bg-white/12 py-1 pr-2.5 pl-1.5 text-xs font-semibold'>
            <CardGlyph bright className='size-4' />
            {t('Fun video cards')}
          </span>
          {endLabel && (
            <span className='text-body-sm text-white/70'>{endLabel}</span>
          )}
        </div>
        <h3
          className={cn(
            'holo-text mt-3 line-clamp-2 text-[28px] leading-9 font-bold max-sm:mt-2 max-sm:text-xl max-sm:leading-7',
            TITLE_CLASS
          )}
        >
          {card.title ||
            t('One card plays {{count}} video models', {
              count: cards.pool.length,
            })}
        </h3>
        <p className='mt-1.5 flex flex-wrap gap-x-2 text-sm text-white/85 max-sm:text-xs'>
          {facts.map((fact, index) => (
            <span key={fact} className='whitespace-nowrap'>
              {index > 0 && (
                <span aria-hidden className='mr-2 text-white/40'>
                  ·
                </span>
              )}
              {fact}
            </span>
          ))}
        </p>
        <ul
          data-slot='promo-card-series'
          aria-label={t('Supported models')}
          className='mt-4 flex max-h-[68px] flex-wrap gap-2 overflow-hidden max-sm:mt-2.5 max-sm:max-h-[84px] max-sm:gap-1.5'
        >
          {series.map((item) => (
            <li
              key={item.name}
              className='flex h-[30px] items-center gap-1.5 rounded-full bg-white/10 pr-3 pl-1 text-xs font-medium ring-1 ring-white/15 max-sm:h-6 max-sm:gap-1 max-sm:pr-2 max-sm:pl-0.5 max-sm:text-[11px]'
            >
              {item.icon && (
                <span
                  aria-hidden
                  className='flex size-[22px] shrink-0 items-center justify-center rounded-full bg-white max-sm:size-[18px]'
                >
                  {getLobeIcon(item.icon, 14)}
                </span>
              )}
              <span className={cn('whitespace-nowrap', !item.icon && 'pl-2')}>
                {item.name}
              </span>
              {item.count > 1 && (
                <span className='text-white/60 tabular-nums'>
                  ×{item.count}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className='flex min-h-0 flex-1 flex-col px-8 pt-4 pb-6 max-sm:px-4 max-sm:pt-3 max-sm:pb-4'>
        {extraNote && (
          <p
            className={cn(
              'mb-2 truncate text-xs font-semibold max-sm:mb-1.5',
              SALE_TEXT_CLASS
            )}
          >
            {extraNote}
          </p>
        )}
        <ul
          data-slot='promo-card-packs'
          className='grid max-h-28 min-h-0 flex-1 gap-2 max-sm:gap-1.5'
          style={{
            gridTemplateColumns: `repeat(${packs.length}, minmax(0, 1fr))`,
          }}
        >
          {packs.map((pack) => {
            const extra = packBonus(pack, usdt ? 'usdt' : undefined)
            return (
              <li
                key={pack.cards}
                className={cn(
                  'bg-surface-muted dark:bg-muted relative flex min-w-0 flex-col items-center justify-center rounded-xl px-1 py-2 text-center ring-1 ring-transparent',
                  pack.recommended && 'ring-brand ring-2'
                )}
              >
                {pack.recommended && (
                  <span className='bg-brand absolute -top-2 rounded-full px-1.5 text-[10px] leading-4 font-semibold whitespace-nowrap text-white'>
                    {t('Recommended')}
                  </span>
                )}
                <span className='w-full truncate text-xl leading-7 font-bold tabular-nums max-sm:text-base max-sm:leading-6'>
                  {t('{{count}} cards', { count: pack.cards })}
                </span>
                <span className='text-muted-foreground w-full truncate text-xs tabular-nums'>
                  {formatWorkCost(pack.quota)}
                </span>
                {extra > 0 && (
                  <span
                    className={cn(
                      'mt-1 w-full truncate text-xs font-semibold tabular-nums max-sm:mt-0.5 max-sm:text-[11px]',
                      SALE_TEXT_CLASS
                    )}
                  >
                    {t('+{{count}} extra', { count: extra })}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
        <p className='text-muted-foreground mt-3 line-clamp-2 text-xs leading-[18px] whitespace-pre-line max-sm:hidden'>
          {card.description ||
            [
              t('Length costs nothing extra'),
              t('Failed videos give the cards back'),
            ].join(' · ')}
        </p>
        <div className='mt-auto flex shrink-0 gap-3 pt-4 max-sm:pt-3'>
          <PromoLink
            href={
              card.href ||
              (signedIn ? '/wallet?buy=cards' : PROMO_DEFAULT_HREF.video_cards)
            }
            onNavigate={props.onNavigate}
          >
            {t('Get video cards')}
          </PromoLink>
          <PromoLink
            href={PROMO_DEFAULT_HREF.video_cards}
            variant='outline'
            onNavigate={props.onNavigate}
          >
            {t('See all card models')}
          </PromoLink>
        </div>
      </div>
    </article>
  )
}

export function PromoCardView(props: PromoCardProps) {
  if (props.card.kind === 'video_cards') {
    return <VideoCardsPromoCard {...props} />
  }
  if (props.card.kind === 'affiliate') return <AffiliatePromoCard {...props} />
  if (props.card.kind === 'vip') return <VipPromoCard {...props} />
  if (props.card.kind === 'model') return <ModelPromoCard {...props} />
  if (props.card.kind === 'recharge') return <RechargePromoCard {...props} />
  return <ListPromoCard {...props} />
}
