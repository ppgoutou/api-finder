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
import { Gift, MessageCircle, Sparkles, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { KIT_X_HANDLE, KIT_X_PROFILE_URL } from '../lib/kit-access'
import { KIT_PANEL } from '../lib/styles'

/** Where sign-up and sign-in bring the visitor back to: this section. */
const BACK_HERE = '/ugc-kit#free-video'
/** Shown in the message, marked as an example, until the visitor signs in. */
const SAMPLE_USERNAME = 'lily_ugc'

/**
 * The offer: message us on X with your username for one free video. Signed
 * in, the message already holds the username and the X button copies it.
 */
export function FreeVideoOffer() {
  const { t } = useTranslation()
  const username = useAuthStore((state) => state.auth.user?.username)
  const handle = `@${KIT_X_HANDLE}`
  const { copyToClipboard } = useCopyToClipboard({
    successMessage: t('Message copied. Paste it in the DM.'),
  })
  const message = t(
    "Hi {{handle}}! I'd like my free video. My username: {{username}}",
    { handle, username: username || SAMPLE_USERNAME }
  )
  const steps = [
    {
      icon: UserPlus,
      title: username ? t('Account ready') : t('Sign up free'),
      text: username
        ? t('You are signed in as {{username}}.', { username })
        : t('Create a free account.'),
    },
    {
      icon: MessageCircle,
      title: t('Message us on X'),
      text: t('Send {{handle}} a DM with your username.', { handle }),
    },
    {
      icon: Sparkles,
      title: t('Create your video'),
      text: t('We add one free video generation to your account.'),
    },
  ]

  return (
    <section
      id='free-video'
      aria-labelledby='ugc-kit-free-video'
      className='scroll-mt-24 px-6 py-16 md:py-20'
    >
      <div className='rounded-panel bg-night-raised border-vip-to/40 relative mx-auto max-w-5xl overflow-hidden border px-6 py-12 shadow-[0_0_100px_-30px_rgba(217,70,239,0.55)] md:px-12'>
        <div
          aria-hidden
          className='pointer-events-none absolute inset-0 bg-[radial-gradient(70%_80%_at_50%_0%,rgba(217,70,239,0.22),transparent_65%)]'
        />
        <div className='relative flex flex-col items-center text-center'>
          <span className='from-destructive to-vip-to shadow-vip-to/30 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg'>
            <Gift className='size-7' aria-hidden />
          </span>
          <h2
            id='ugc-kit-free-video'
            className='text-heading-2 mt-6 text-white md:text-4xl'
          >
            {t('Get one free video on us')}
          </h2>
          <p className='mt-3 max-w-2xl text-white/65'>
            {t(
              "Message {{handle}} on X with your username and we'll add one free video generation to your account.",
              { handle }
            )}
          </p>
        </div>

        <ol className='relative mt-10 grid gap-4 md:grid-cols-3'>
          {steps.map((step, index) => (
            <li key={step.title} className={cn(KIT_PANEL, 'p-5')}>
              <span className='flex items-center gap-3'>
                <span className='flex size-9 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white'>
                  {index + 1}
                </span>
                <step.icon className='text-vip-to size-5' aria-hidden />
              </span>
              <h3 className='mt-4 font-semibold text-white'>{step.title}</h3>
              <p className='mt-1 text-sm text-white/60'>{step.text}</p>
            </li>
          ))}
        </ol>

        <div className={cn(KIT_PANEL, 'relative mt-6 p-4')}>
          <div className='flex items-center justify-between gap-3'>
            <span className='flex items-center gap-2 text-sm text-white/50'>
              {t('Message to send')}
              {!username && (
                <Badge
                  variant='outline'
                  className='border-white/20 text-white/60'
                >
                  {t('Example')}
                </Badge>
              )}
            </span>
            {username ? (
              <CopyButton
                value={message}
                size='sm'
                variant='ghost'
                className='text-white/80 hover:text-white'
                aria-label={t('Copy message')}
              >
                {t('Copy')}
              </CopyButton>
            ) : (
              <Button
                size='sm'
                variant='ghost'
                className='text-white/80 hover:text-white'
                nativeButton={false}
                render={<Link to='/sign-in' search={{ redirect: BACK_HERE }} />}
              >
                {t('Sign in to fill in your username')}
              </Button>
            )}
          </div>
          <p className='mt-2 font-mono text-sm break-words text-white'>
            {message}
          </p>
        </div>

        <div className='relative mt-8 flex flex-wrap justify-center gap-3'>
          {!username && (
            <Button
              size='xl'
              variant='outline'
              className='border-white/20 bg-white/5 text-white hover:bg-white/10'
              render={<Link to='/sign-up' search={{ redirect: BACK_HERE }} />}
              nativeButton={false}
            >
              {t('Sign up free')}
            </Button>
          )}
          <Button
            size='xl'
            className='from-destructive to-vip-to bg-gradient-to-r text-white hover:opacity-90'
            nativeButton={false}
            onClick={() => {
              trackEvent('ugc_kit_free_video_dm')
              if (username) void copyToClipboard(message)
            }}
            render={
              <a
                href={KIT_X_PROFILE_URL}
                target='_blank'
                rel='noopener noreferrer'
              />
            }
          >
            <MessageCircle aria-hidden />
            {t('Message {{handle}} on X', { handle })}
          </Button>
        </div>
        <p className='relative mt-4 text-center text-xs text-white/45'>
          {t('One free video per account.')}
        </p>
      </div>
    </section>
  )
}
