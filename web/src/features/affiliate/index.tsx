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
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AFFILIATE_CODE_TTL_MS } from '@/features/auth/lib/storage'
import type { AffiliateProgram } from '@/features/wallet/types'
import { formatQuota } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { useAffiliateProgram } from './api'
import {
  AffiliatePromoBanner,
  AffiliatePromoRules,
} from './components/promo-rules'
import { usePromoName } from './hooks/use-promo'

const ATTRIBUTION_DAYS = Math.round(AFFILIATE_CODE_TTL_MS / 86_400_000)

/** The public affiliate program page: commission, how it works and the rules. */
export function AffiliatePage() {
  const { t } = useTranslation()
  const { data: program, isLoading } = useAffiliateProgram()

  let content = (
    <div className='mx-auto max-w-4xl space-y-4 px-6 pt-16'>
      <Skeleton className='h-12 w-2/3' />
      <Skeleton className='h-40 w-full' />
    </div>
  )
  if (!isLoading && !(program && program.rebate_percent > 0)) {
    content = (
      <p className='text-muted-foreground px-6 pt-24 pb-24 text-center'>
        {t('The affiliate program is not open right now.')}
      </p>
    )
  }
  if (program && program.rebate_percent > 0) {
    content = <AffiliateContent program={program} />
  }
  return <PublicLayout>{content}</PublicLayout>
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

  const primaryCta = signedIn ? (
    <Button size='lg' render={<Link to='/wallet' />}>
      {t('Get my referral link')}
    </Button>
  ) : (
    <Button size='lg' render={<Link to='/sign-up' />}>
      {t('Join for free')}
    </Button>
  )

  return (
    <div className='mx-auto max-w-5xl px-6 pt-10 pb-20 md:pt-16'>
      <section className='mx-auto max-w-3xl text-center'>
        <span className='text-eyebrow text-brand-hover dark:text-brand-on-dark uppercase'>
          {promoActive ? promoName : t('Affiliate program')}
        </span>
        <h1 className='text-page-title mt-3 md:text-5xl'>
          {t('Promote {{name}}, earn {{percent}}% commission', {
            name: siteName,
            percent,
          })}
        </h1>
        <p className='text-muted-foreground text-body-lg mt-4'>{rateSummary}</p>
        <div className='mt-8 flex flex-wrap justify-center gap-3'>
          {primaryCta}
        </div>
        {promoActive ? <AffiliatePromoBanner program={program} /> : null}
      </section>

      <section aria-labelledby='affiliate-steps' className='mt-16'>
        <h2 id='affiliate-steps' className='text-heading-2 text-center'>
          {t('How it works')}
        </h2>
        <ol className='mt-8 grid gap-4 md:grid-cols-3'>
          {steps.map((step, index) => (
            <li key={step.title}>
              <Card className='h-full'>
                <CardContent className='p-6'>
                  <div className='flex items-center gap-3'>
                    <span className='bg-brand-soft text-brand-hover dark:text-brand-on-dark flex size-10 items-center justify-center rounded-full'>
                      <HugeiconsIcon
                        icon={step.icon}
                        className='size-5'
                        aria-hidden
                      />
                    </span>
                    <span className='text-muted-foreground text-caption tabular-nums'>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className='text-heading-3 mt-4'>{step.title}</h3>
                  <p className='text-muted-foreground mt-2 text-sm'>
                    {step.text}
                  </p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby='affiliate-details' className='mt-16'>
        <h2 id='affiliate-details' className='text-heading-2 text-center'>
          {t('Commission details')}
        </h2>
        <dl className='mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardContent className='p-6'>
                <dd className='font-display text-4xl font-bold tabular-nums'>
                  {stat.value}
                </dd>
                <dt className='text-muted-foreground mt-2 text-sm'>
                  {stat.label}
                </dt>
              </CardContent>
            </Card>
          ))}
        </dl>
        <p className='text-muted-foreground mx-auto mt-6 max-w-3xl text-center text-sm'>
          {payoutText}
        </p>
      </section>

      {promoActive ? <AffiliatePromoRules program={program} /> : null}

      <section
        aria-labelledby='affiliate-faq'
        className='mx-auto mt-16 max-w-3xl'
      >
        <h2 id='affiliate-faq' className='text-heading-2 text-center'>
          {t('Frequently asked questions')}
        </h2>
        <Accordion defaultValue={['join']} className='mt-8'>
          {faqs.map((item) => (
            <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger className='py-5 text-base'>
                {item.question}
              </AccordionTrigger>
              <AccordionContent className='text-muted-foreground pb-5 leading-relaxed'>
                {item.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section className='bg-brand-soft rounded-panel mt-16 px-6 py-12 text-center'>
        <h2 className='text-heading-2'>{t('Ready to start?')}</h2>
        <div className='mt-6 flex justify-center'>{primaryCta}</div>
      </section>
    </div>
  )
}
