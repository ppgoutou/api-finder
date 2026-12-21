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
import { ArrowRight, Snowflake, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { HolidayLights, HolidaySnow } from '@/components/holiday-decor'
import { NewYearFireworks } from '@/components/new-year-fireworks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { useVipPriceContext } from '@/features/pricing/hooks/use-vip-price-context'
import { formatTaskUsageUnitPrice } from '@/features/pricing/lib/dynamic-price'
import {
  getModelDurationRange,
  VIDEO_PRICE_FRACTION_DIGITS,
} from '@/features/pricing/lib/video-pricing'
import { handoffFromPrompt } from '@/features/video-studio/lib/prompt-handoff'
import { useActiveHoliday } from '@/hooks/use-holiday-theme'
import { useStatus } from '@/hooks/use-status'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { useHeroClip } from '../../hooks/use-hero-clip'
import { useSeedancePricing } from '../../hooks/use-seedance-pricing'
import { lowestHeroPrice } from '../../lib/hero-price'
import { newYearCountdown } from '../../lib/new-year-countdown'
import { NewYearCountdown } from '../new-year-countdown'
import { ShowcaseVideo } from '../showcase-video'

interface VideoHeroProps {
  isAuthenticated?: boolean
}

export function VideoHero(props: VideoHeroProps) {
  const { t, i18n } = useTranslation()
  // Chinese and Japanese headlines are short enough to sit on one line on
  // wide screens; other languages wrap onto two lines.
  const isCjk = /^(zh|ja)/i.test(i18n.resolvedLanguage || i18n.language || '')
  const { bestDiscount } = useSeedancePricing()
  const pricing = usePricingData()
  const vipPrices = useVipPriceContext()
  const heroPrice = lowestHeroPrice(pricing.models, vipPrices)
  const heroPriceText = heroPrice
    ? formatTaskUsageUnitPrice(heroPrice.secondPrice, {
        tokenUnit: 'M',
        showRechargePrice: false,
        priceRate: pricing.priceRate,
        usdExchangeRate: pricing.usdExchangeRate,
        fractionDigits: VIDEO_PRICE_FRACTION_DIGITS,
      })
    : null
  const giftOpen = useStatus().status?.welcome_gift_open === true
  const holiday = useActiveHoliday()
  const christmas = holiday.theme === 'christmas'
  const newYear = holiday.theme === 'new_year'
  const usualHero = useHeroClip()
  // A video set for the holiday plays instead of the usual clip and its copy.
  const hero = holiday.video
    ? { title: '', prompt: '', spec: '', video: holiday.video, poster: '' }
    : usualHero
  const startTarget = props.isAuthenticated ? '/video-studio' : '/sign-up'
  // Guests sign up first and are then sent on to the page.
  const startSearch = props.isAuthenticated ? {} : { redirect: '/video-studio' }
  const setHandoff = useStudioHandoff((state) => state.set)

  let ctaLabel = t('Sign up free and start creating')
  if (giftOpen) ctaLabel = t('Sign up and open your welcome gift')
  if (props.isAuthenticated) ctaLabel = t('Open AI Studio')

  // The longest clip any model on sale can make, so the fact follows the
  // catalog instead of one model.
  const longestClip = pricing.models.reduce(
    (longest, model) =>
      model.unavailable
        ? longest
        : Math.max(longest, getModelDurationRange(model)?.[1] ?? 0),
    0
  )
  const facts = [
    t('Up to 4K resolution'),
    longestClip > 0
      ? t('Up to {{seconds}} seconds per clip', { seconds: longestClip })
      : t('4–30 seconds per clip'),
    t('Text, image or reference-video input'),
    t('Top up by card, USDT or code, use instantly'),
  ]

  return (
    <section className='cinema-shutter bg-ink relative z-10 flex min-h-[100svh] flex-col justify-end overflow-hidden text-white'>
      {/* The clip fills the first screen; the copy sits on top of it. */}
      <div className='absolute inset-0'>
        <ShowcaseVideo
          key={hero.video}
          src={hero.video}
          poster={hero.poster}
          label={hero.title || t('Video preview')}
          eager
          soundToggle
          allowControls={false}
          className='cinema-push'
          soundToggleClassName='top-24 right-4 z-[3] md:right-6'
        />
      </div>
      {/* Shade so the header and copy stay readable over any frame. */}
      <div
        aria-hidden
        className='from-ink/80 pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b to-transparent'
      />
      <div
        aria-hidden
        className='from-ink via-ink/70 pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t to-transparent'
      />
      <div
        aria-hidden
        className='from-ink/60 pointer-events-none absolute inset-y-0 left-0 hidden w-2/3 bg-gradient-to-r to-transparent md:block'
      />

      {christmas && <HolidaySnow className='z-[2]' />}
      {newYear && <NewYearFireworks className='z-[2]' />}

      {/*
        The copy block scales as one piece: its base font size follows the
        smaller of the viewport width and height, and every size inside is in
        em. Phones and laptops keep the 16px layout; larger screens grow it so
        the copy still covers about a third to half of the first screen.
      */}
      <div className='relative z-[3] mx-auto flex w-full max-w-7xl flex-col items-start gap-[1em] px-6 pt-36 pb-[2em] text-[length:clamp(1rem,min(1.15vw,2svh),1.75rem)] md:px-8 md:pb-[2.5em]'>
        {/*
          The eyebrow announces the newest model, so it sits in a lit pill
          with a NEW tag and the model name in the headline's shimmer.
        */}
        {newYear && (
          <NewYearCountdown className='landing-animate-fade-up opacity-0 xl:absolute xl:right-8 xl:bottom-[2.5em]' />
        )}
        <p
          className={cn(
            'landing-animate-fade-up inline-flex flex-wrap items-center gap-[0.6em] rounded-full border border-white/25 bg-white/10 py-[0.4em] pr-[1.1em] pl-[0.45em] text-[0.875em] leading-[1.3] font-medium text-white/85 opacity-0 shadow-[0_0_24px_rgba(103,232,249,0.25)] backdrop-blur-md',
            newYear && 'newyear-pill'
          )}
        >
          <Badge className='bg-brand h-auto rounded-full px-[0.7em] py-[0.2em] text-[0.8em] font-bold tracking-[0.08em] text-white uppercase'>
            {t('New')}
          </Badge>
          {christmas && (
            <Snowflake
              className='holiday-announcement-icon size-[1.1em]'
              aria-hidden
            />
          )}
          {newYear && (
            <Sparkles className='newyear-icon size-[1.1em]' aria-hidden />
          )}
          {!christmas && !newYear && (
            <span
              className='cinema-rec size-[0.55em] rounded-full'
              aria-hidden
            />
          )}
          <span>
            <strong
              className={cn(
                'cinema-shimmer font-display text-[1.15em] font-bold tracking-wide',
                christmas && 'holiday-shimmer',
                newYear && 'newyear-shimmer'
              )}
            >
              Seedance 2.6
            </strong>{' '}
            {t('is live · up to 30 seconds per clip')}
          </span>
        </p>
        <h1
          className={cn(
            'landing-animate-fade-up font-display tracking-tight text-balance uppercase opacity-0',
            isCjk
              ? 'text-[clamp(2.5rem,min(9vw,9svh),4.5em)] leading-[1.1] lg:w-max'
              : 'text-[clamp(2.25rem,min(6vw,8.5svh),3.5em)] max-w-[14em] leading-[1.02] font-bold'
          )}
          style={{ animationDelay: '60ms' }}
        >
          <span className={cn('block', isCjk && 'lg:inline')}>
            {newYear
              ? t('{{year}}, turn one sentence into', {
                  year: newYearCountdown(new Date()).year,
                })
              : t('Turn one sentence into')}
          </span>{' '}
          <span
            className={cn(
              'cinema-shimmer block',
              christmas && 'holiday-shimmer',
              newYear && 'newyear-shimmer',
              isCjk && 'lg:inline'
            )}
          >
            {t('cinematic video')}
          </span>
        </h1>
        <p
          className='landing-animate-fade-up max-w-[36em] text-[0.875em] leading-relaxed text-white/55 opacity-0'
          style={{ animationDelay: '120ms' }}
        >
          {t(
            'AI video from a prompt, an image or a reference clip, billed by the second.'
          )}
          {heroPrice && heroPriceText && (
            <>
              {' '}
              <strong className='font-semibold text-white/85'>
                {heroPrice.vip
                  ? t('VIP from {{price}} per second.', {
                      price: heroPriceText,
                    })
                  : t('From {{price}} per second.', { price: heroPriceText })}
              </strong>
            </>
          )}
          {bestDiscount && (
            <>
              {' '}
              <strong className='font-semibold text-white/85'>
                {t('{{percentOff}}% off official prices', bestDiscount)}
              </strong>
            </>
          )}
        </p>
        <div
          className='landing-animate-fade-up mt-[0.25em] flex flex-wrap items-center gap-[0.75em] opacity-0'
          style={{ animationDelay: '180ms' }}
        >
          <Button
            className={cn(
              'cinema-glow group h-[3em] rounded-[0.75em] px-[1.5em] text-[1em] font-semibold',
              christmas && 'holiday-glow',
              newYear && 'newyear-cta'
            )}
            render={
              <Link
                to={startTarget}
                search={startSearch}
                onClick={() =>
                  trackEvent('home_cta_click', {
                    placement: 'hero',
                    signed_in: !!props.isAuthenticated,
                  })
                }
              />
            }
          >
            {ctaLabel}
            <ArrowRight
              className='ml-[0.375em] size-[1em] transition-transform duration-200 group-hover:translate-x-0.5'
              aria-hidden
            />
          </Button>
          <Button
            variant='ghost'
            className='h-[3em] rounded-[0.75em] px-[1em] text-[0.875em] text-white/65 hover:bg-white/5 hover:text-white'
            render={<a href='#pricing' />}
          >
            {t('View Pricing')}
          </Button>
        </div>
        {/* Short screens drop the fact line so the copy stays under half. */}
        <ul className='flex flex-wrap gap-x-[1.8em] gap-y-[0.5em] font-mono text-[0.6875em] leading-[1.3] font-medium tracking-wide text-white/35 uppercase [@media(max-height:720px)]:hidden'>
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        {hero.prompt && (
          <div className='mt-[0.25em] flex w-full max-w-[48em] flex-wrap items-center gap-x-[1em] gap-y-[0.33em] border-t border-white/10 pt-[1em] text-[0.75em]'>
            <span className='font-mono text-[0.917em] font-medium tracking-wide text-white/40 uppercase'>
              {t('Prompt used')}
            </span>
            <span className='min-w-0 flex-[1_1_18em] truncate text-white/50'>
              {hero.prompt}
            </span>
            <Link
              to={startTarget}
              search={startSearch}
              onClick={() =>
                setHandoff(handoffFromPrompt(hero.prompt, hero.spec))
              }
              className='hover:text-brand-on-dark font-medium text-white/75'
            >
              {t('Try this prompt')} →
            </Link>
          </div>
        )}
      </div>
      {christmas && <HolidayLights className='bottom-1 z-[3]' />}
    </section>
  )
}
