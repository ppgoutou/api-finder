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
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { PublicLayout } from '@/components/layout'
import { Footer } from '@/components/layout/components/footer'
import { LoadingState } from '@/components/loading-state'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { trackEvent } from '@/lib/analytics'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { FreeVideoOffer } from './components/free-video-offer'
import { KitGuide } from './components/kit-guide'
import { KitHero } from './components/kit-hero'
import { KitInside } from './components/kit-inside'
import { KitUnlock } from './components/kit-unlock'
import { useKitGuide, useKitState, useKitSteps } from './hooks/use-kit-access'
import { KIT_X_HANDLE } from './lib/kit-access'
import { KIT_PANEL } from './lib/styles'

/** Visitors who are not signed in: the kit is per account. */
function SignInToUnlock() {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        KIT_PANEL,
        'flex flex-col items-center gap-4 p-8 text-center'
      )}
    >
      <span className='flex size-12 items-center justify-center rounded-full bg-white/10 text-white'>
        <Lock className='size-5' aria-hidden />
      </span>
      <h3 className='text-heading-3 text-white'>
        {t('Sign up free to unlock the kit')}
      </h3>
      <p className='max-w-md text-sm text-white/60'>
        {t(
          'The kit is saved to your account. Sign up or sign in, then verify a post and follow us on X.'
        )}
      </p>
      <div className='flex flex-wrap justify-center gap-3'>
        <Button
          size='lg'
          className='from-destructive to-vip-to bg-gradient-to-r text-white hover:opacity-90'
          nativeButton={false}
          render={<Link to='/sign-up' search={{ redirect: '/ugc-kit' }} />}
          onClick={() =>
            trackEvent('ugc_kit_cta_click', { placement: 'unlock-sign-up' })
          }
        >
          {t('Sign up free')}
        </Button>
        <Button
          size='lg'
          variant='outline'
          className='border-white/20 bg-white/5 text-white hover:bg-white/10'
          nativeButton={false}
          render={<Link to='/sign-in' search={{ redirect: '/ugc-kit' }} />}
        >
          {t('Sign in')}
        </Button>
      </div>
    </div>
  )
}

/** The unlock steps, or the guide once the server has opened it. */
function KitAccess() {
  const kit = useKitState()
  const steps = useKitSteps()
  const [opening, setOpening] = useState(false)
  const stage = kit.data?.stage ?? 0
  const guide = useKitGuide(stage >= 3 || (opening && stage === 2))

  if (kit.isPending) return <LoadingState />
  if (kit.isError) return <ErrorState onRetry={() => void kit.refetch()} />
  if (stage >= 3 && guide.data) {
    return (
      <KitGuide
        guide={guide.data}
        done={kit.data.done}
        onDoneChange={(done) => steps.saveDone.mutate(done)}
      />
    )
  }
  if (stage >= 3) {
    return guide.isError ? (
      <ErrorState onRetry={() => void guide.refetch()} />
    ) : (
      <LoadingState />
    )
  }
  return (
    <KitUnlock
      state={kit.data}
      opening={guide.isFetching}
      openError={guide.isError ? getServerErrorMessage(guide.error) : undefined}
      onOpenKit={() => {
        if (opening) void guide.refetch()
        else setOpening(true)
      }}
    />
  )
}

/**
 * The public AI UGC video kit page: what it is, the unlock steps (verified
 * on the server, per account), the guide once open, and the free-video offer.
 */
export function UgcKitPage() {
  const { t } = useTranslation()
  const signedIn = useAuthStore((state) => Boolean(state.auth.user?.id))
  const kit = useKitState(signedIn)
  const unlocked = (kit.data?.stage ?? 0) >= 3
  const handle = `@${KIT_X_HANDLE}`

  useEffect(() => {
    trackEvent('ugc_kit_view', { signed_in: signedIn })
    // One view per visit; signing in on this page is not a new view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const primaryCta = (
    <Button
      size='xl'
      className='cinema-glow from-destructive to-vip-to bg-gradient-to-r text-white hover:opacity-90'
      nativeButton={false}
      render={<a href='#unlock' />}
      onClick={() => trackEvent('ugc_kit_cta_click', { placement: 'unlock' })}
    >
      {unlocked ? t('Go to the guide') : t('Unlock the free kit')}
    </Button>
  )
  const freeVideoCta = (
    <Button
      size='xl'
      variant='outline'
      className='border-white/20 bg-white/5 text-white hover:bg-white/10'
      nativeButton={false}
      render={<a href='#free-video' />}
      onClick={() =>
        trackEvent('ugc_kit_cta_click', { placement: 'free-video' })
      }
    >
      {t('Get a free video')}
    </Button>
  )

  const faqs = [
    {
      id: 'free',
      question: t('Is the kit really free?'),
      answer: t(
        'Yes. Verify a post from {{handle}} and follow us on X, and the whole guide opens. You only pay for the videos you generate.',
        { handle }
      ),
    },
    {
      id: 'models',
      question: t('Which models does it use?'),
      answer: t(
        'Banana Pro and Seedream 5.5 for images, Seedance 2.5 and Seedance 2.0 Fast for video. Each prompt opens in the studio with its model already picked.'
      ),
    },
    {
      id: 'free-video',
      question: t('How do I get the free video?'),
      answer: t(
        'Sign up, then message {{handle}} on X with your username. We add one free video generation to your account.',
        { handle }
      ),
    },
    {
      id: 'skills',
      question: t('Do I need editing skills?'),
      answer: t(
        'No. The guide walks through every shot, and the last step shows how to cut them together in any phone editor.'
      ),
    },
  ]

  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{ className: 'dark text-foreground' }}
    >
      <div className='dark bg-night relative isolate min-h-screen text-white'>
        <KitHero primaryCta={primaryCta} secondaryCta={freeVideoCta} />

        <KitInside unlocked={unlocked} />

        <section
          id='unlock'
          aria-labelledby='ugc-kit-access'
          className='scroll-mt-24 px-6 py-16 md:py-20'
        >
          <div className='mx-auto max-w-3xl'>
            <h2
              id='ugc-kit-access'
              className='cinema-reveal text-heading-2 mb-8 text-center text-white'
            >
              {unlocked ? t('Your kit') : t('Unlock it in three steps')}
            </h2>
            {signedIn ? <KitAccess /> : <SignInToUnlock />}
          </div>
        </section>

        <FreeVideoOffer />

        <section aria-labelledby='ugc-kit-faq' className='px-6 py-16 md:py-20'>
          <div className='mx-auto max-w-3xl'>
            <h2
              id='ugc-kit-faq'
              className='cinema-reveal text-heading-2 text-center text-white'
            >
              {t('Frequently asked questions')}
            </h2>
            <Accordion
              defaultValue={['free']}
              className={cn(KIT_PANEL, 'mt-10 px-6')}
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
          <div className='rounded-panel bg-night-raised border-destructive/35 relative mx-auto flex max-w-5xl flex-col items-center gap-5 overflow-hidden border px-6 py-14 text-center shadow-[0_0_100px_-30px_rgba(244,63,94,0.55)]'>
            <div
              aria-hidden
              className='pointer-events-none absolute inset-0 bg-[radial-gradient(80%_90%_at_50%_0%,rgba(244,63,94,0.22),transparent_65%)]'
            />
            <h2 className='text-heading-2 relative text-white md:text-4xl'>
              {t('Your first AI UGC video starts here')}
            </h2>
            <div className='relative flex flex-wrap justify-center gap-3'>
              {primaryCta}
              {freeVideoCta}
            </div>
          </div>
        </section>

        <Footer />
      </div>
    </PublicLayout>
  )
}
