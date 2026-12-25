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
import {
  Link01Icon,
  MoneyReceive02Icon,
  UserAdd01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { Footer } from '@/components/layout/components/footer'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AFFILIATE_CODE_TTL_MS } from '@/features/auth/lib/storage'
import type { AffiliateProgram } from '@/features/wallet/types'
import { formatQuota } from '@/lib/format'
import { trackSpotlight } from '@/lib/spotlight'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { useAffiliateProgram } from './api'
import { AffiliateHero } from './components/affiliate-hero'
import { Countdown } from './components/countdown'
import { EarningsCalculator } from './components/earnings-calculator'
import { AffiliatePromoRules } from './components/promo-rules'
import { PromoStickyBar } from './components/promo-sticky-bar'
import { usePromoName } from './hooks/use-promo'

const ATTRIBUTION_DAYS = Math.round(AFFILIATE_CODE_TTL_MS / 86_400_000)

const PANEL =
  'rounded-panel border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'

/** The public affiliate program page: commission, how it works and the rules. */
export function AffiliatePage() {
  const { t } = useTranslation()
  const { data: program, isLoading } = useAffiliateProgram()
  const partner = useAuthStore((state) => Boolean(state.auth.user?.partner))

  let content = (
    <div className='mx-auto max-w-4xl space-y-4 px-6 pt-32'>
      <Skeleton className='h-12 w-2/3' />
      <Skeleton className='h-40 w-full' />
    </div>
  )
  if (!isLoading && !(program && program.rebate_percent > 0)) {
    content = (
      <p className='px-6 pt-32 pb-24 text-center text-white/60'>
        {t('The affiliate program is not open right now.')}
      </p>
    )
  }
  if (program && program.rebate_percent > 0) {
    content = <AffiliateContent program={program} />
  }
  if (partner) {
    content = (
      <p className='px-6 pt-32 pb-24 text-center text-white/60'>
        {t(
          'Your account is on a partner price, so it does not take part in the affiliate program.'
        )}
      </p>
    )
  }
  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{ className: 'dark text-foreground' }}
    >
      <div className='dark bg-night relative isolate min-h-screen text-white'>
        {content}
        <Footer />
      </div>
    </PublicLayout>
  )
}

function AffiliateContent(props: { program: AffiliateProgram }) {
  const { t } = useTranslation()
  const signedIn = useAuthStore((state) => Boolean(state.auth.user?.id))
  const siteName = useSystemConfigStore((state) => state.config.systemName)
  const program = props.program
  const promoName = usePromoName(program)
  const promoActive = program.promo_ends_at > 0
  const percent = program.rebate_percent
  const windowDays = program.window_days
  const laterPercent = program.later_percent

  let rateSummary = t(
    'Earn {{percent}}% of every top-up and redemption code by the users you refer.',
    { percent }
  )
  if (windowDays > 0 && laterPercent > 0) {
    rateSummary = t(
      "Earn {{percent}}% of every top-up and redemption code in a referred user's first {{days}} days, then {{later}}% of each one for as long as they stay.",
      { percent, days: windowDays, later: laterPercent }
    )
  } else if (windowDays > 0) {
    rateSummary = t(
      "Earn {{percent}}% of every top-up and redemption code in a referred user's first {{days}} days.",
      { percent, days: windowDays }
    )
  }

  const payoutText = program.withdraw_enabled
    ? t(
        'Commission reaches your commission balance {{days}} days after it is earned. Move it to your balance at any time, or withdraw it as cash once it reaches {{min}}.',
        {
          days: program.hold_days,
          min: formatQuota(program.withdraw_min_quota),
        }
      )
    : t(
        'Commission reaches your balance {{days}} days after it is earned, ready to spend on any model.',
        { days: program.hold_days }
      )

  const steps = [
    {
      icon: UserAdd01Icon,
      title: t('Sign up'),
      text: t(
        'Create a free account. Your referral link and code are ready on the Wallet page right away, no review needed.'
      ),
    },
    {
      icon: Link01Icon,
      title: t('Share your link'),
      text: t(
        'Share the link with your audience, or have friends enter your invitation code when they sign up.'
      ),
    },
    {
      icon: MoneyReceive02Icon,
      title: t('Earn commission'),
      text: rateSummary,
    },
  ]

  const stats = [
    {
      value: `${percent}%`,
      label:
        windowDays > 0
          ? t('Commission in the first {{days}} days', { days: windowDays })
          : t('Commission rate'),
    },
    ...(windowDays > 0 && laterPercent > 0
      ? [
          {
            value: `${laterPercent}%`,
            label: t('Commission after that, for life'),
          },
        ]
      : []),
    {
      value: t('{{days}} days', { days: ATTRIBUTION_DAYS }),
      label: t('Referral window after a click'),
    },
    {
      value: t('{{days}} days', { days: program.hold_days }),
      label: t('Until commission arrives'),
    },
  ]

  const faqs = [
    {
      id: 'join',
      question: t('How do I join?'),
      answer: t(
        'Sign up for free and open the Wallet page: your referral link and invitation code are there. There is no application or review.'
      ),
    },
    {
      id: 'calculate',
      question: t('How is commission calculated?'),
      answer: t(
        '{{rate}} It counts what the referred user actually pays in online top-ups, plus redemption codes they use. A refunded or disputed payment takes its commission back.',
        { rate: rateSummary }
      ),
    },
    {
      id: 'window',
      question: t('What is the referral window?'),
      answer: t(
        'After someone opens your link, the referral is kept in their browser for {{days}} days. If they sign up within that time, they become your referral for good. They can also type your invitation code on the sign-up page.',
        { days: ATTRIBUTION_DAYS }
      ),
    },
    {
      id: 'payout',
      question: t('How and when is commission paid?'),
      answer: program.withdraw_enabled
        ? t(
            '{{payout}} Cash withdrawals are paid by hand to Alipay, WeChat Pay, USDT (TRC-20) or PayPal.',
            { payout: payoutText }
          )
        : payoutText,
    },
    {
      id: 'ads',
      question: t('Can I run search ads?'),
      answer: t(
        'Yes, but not on our brand: do not bid on "{{name}}" or any variant of it, including combinations such as "{{name}} coupon" or "{{name}} review", misspellings and translations, whether the ad leads to us or to your own page. Commission from such traffic is void and the account may be removed from the program.',
        { name: siteName }
      ),
    },
    {
      id: 'self',
      question: t('Can I refer my own accounts?'),
      answer: t(
        'No. Commission from your own or duplicate accounts, or from fake sign-ups, is void, and we may take back commission already paid.'
      ),
    },
  ]

  const ctaLabel = signedIn ? t('Get my referral link') : t('Join for free')
  const ctaTarget = signedIn ? '/referrals' : '/sign-up'
  const primaryCta = (
    <Button
      size='xl'
      className='cinema-glow bg-destructive hover:bg-destructive/90 text-white'
      render={<Link to={ctaTarget} />}
    >
      {ctaLabel}
    </Button>
  )
  const perks = [
    t('Free to join, no review'),
    t('Link ready right after sign-up'),
    program.withdraw_enabled
      ? t('Cash out from {{min}}', {
          min: formatQuota(program.withdraw_min_quota),
        })
      : t('Spend it on any model'),
  ]

  return (
    <>
      <AffiliateHero
        program={program}
        siteName={siteName}
        eyebrow={promoActive ? promoName : t('Affiliate program')}
        rateSummary={rateSummary}
        primaryCta={primaryCta}
        perks={perks}
      />

      <section className='px-6'>
        <dl
          className={cn(
            PANEL,
            'mx-auto grid max-w-5xl grid-cols-2 divide-white/10 md:grid-cols-4 md:divide-x'
          )}
        >
          {stats.map((stat) => (
            <div
              key={stat.label}
              className='flex flex-col-reverse items-center gap-1 p-6 text-center'
            >
              <dt className='text-sm text-white/55'>{stat.label}</dt>
              <dd className='font-display text-3xl font-bold text-white md:text-4xl'>
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className='mx-auto mt-4 max-w-3xl text-center text-sm text-white/50'>
          {payoutText}
        </p>
      </section>

      <section
        aria-labelledby='affiliate-steps'
        className='px-6 py-16 md:py-20'
      >
        <div className='mx-auto max-w-5xl'>
          <h2
            id='affiliate-steps'
            className='cinema-reveal text-heading-2 text-center text-white'
          >
            {t('How it works')}
          </h2>
          <ol
            onPointerMove={trackSpotlight}
            className='spotlight-group mt-10 grid gap-4 md:grid-cols-3'
          >
            {steps.map((step, index) => (
              <li
                key={step.title}
                className={cn(
                  PANEL,
                  'spotlight-card cinema-reveal relative overflow-hidden p-6'
                )}
              >
                <span
                  aria-hidden
                  className='font-display pointer-events-none absolute -top-4 right-2 text-8xl font-bold text-white/[0.05]'
                >
                  {index + 1}
                </span>
                <span className='bg-destructive/15 text-destructive flex size-11 items-center justify-center rounded-full'>
                  <HugeiconsIcon
                    icon={step.icon}
                    className='size-5'
                    aria-hidden
                  />
                </span>
                <h3 className='text-heading-3 mt-5 text-white'>{step.title}</h3>
                <p className='mt-2 text-sm leading-relaxed text-white/60'>
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <EarningsCalculator program={program} />

      {promoActive ? <AffiliatePromoRules program={program} /> : null}

      <section aria-labelledby='affiliate-faq' className='px-6 py-16 md:py-20'>
        <div className='mx-auto max-w-3xl'>
          <h2
            id='affiliate-faq'
            className='cinema-reveal text-heading-2 text-center text-white'
          >
            {t('Frequently asked questions')}
          </h2>
          <Accordion
            defaultValue={['join']}
            className={cn(PANEL, 'mt-10 px-6')}
          >
            {faqs.map((item) => (
              <AccordionItem
                key={item.id}
                value={item.id}
                className='border-white/10'
              >
                <AccordionTrigger className='py-5 text-base text-white'>
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className='pb-5 leading-relaxed text-white/60'>
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <section className='px-6 pt-8 pb-24 md:pb-32'>
        <div className='border-destructive/35 rounded-panel bg-night-raised relative mx-auto flex max-w-5xl flex-col items-center gap-5 overflow-hidden border px-6 py-14 text-center shadow-[0_0_100px_-30px_rgba(239,68,68,0.55)]'>
          <div
            aria-hidden
            className='pointer-events-none absolute inset-0 bg-[radial-gradient(80%_90%_at_50%_0%,rgba(239,68,68,0.25),transparent_65%)]'
          />
          {promoActive ? <div aria-hidden className='affiliate-snow' /> : null}
          <h2 className='text-heading-2 relative text-white md:text-4xl'>
            {promoActive
              ? t('Lock in {{percent}}% before it ends', { percent })
              : t('Ready to start?')}
          </h2>
          {promoActive ? (
            <Countdown
              endsAt={program.promo_ends_at}
              size='sm'
              className='text-warning relative text-2xl md:text-3xl'
            />
          ) : null}
          <div className='relative'>{primaryCta}</div>
        </div>
      </section>

      {promoActive ? (
        <PromoStickyBar
          endsAt={program.promo_ends_at}
          percent={percent}
          cta={
            <Button
              size='sm'
              className='bg-destructive hover:bg-destructive/90 rounded-full text-white'
              render={<Link to={ctaTarget} />}
            >
              {ctaLabel}
            </Button>
          }
        />
      ) : null}
    </>
  )
}
