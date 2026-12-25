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
  Cancel01Icon,
  CrownIcon,
  SnowIcon,
  Video01Icon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  VIP_DISPLAY_FONT,
  VIP_NIGHT_STAGE,
  VIP_NIGHT_TEXT,
} from '@/features/membership/lib/vip-style'
import { cn } from '@/lib/utils'

import type { GiftBoxStage, WelcomeGiftPrize } from '../types'
import { GiftBox, GiftBoxBackdrop } from './gift-box'

/** The box shakes at least this long, so a fast draw still builds suspense. */
export const GIFT_SHAKE_MS = 1200

type WelcomeGiftDialogProps = {
  open: boolean
  /** Runs the account's one draw on the server and resolves to its prize. */
  onDraw: () => Promise<WelcomeGiftPrize>
  onClose: () => void
  /** Takes the visitor to where the prize is used. */
  onUsePrize?: (prize: WelcomeGiftPrize) => void
}

export function WelcomeGiftDialog(props: WelcomeGiftDialogProps) {
  const { t } = useTranslation()
  const [stage, setStage] = useState<GiftBoxStage>('ready')
  const [prize, setPrize] = useState<WelcomeGiftPrize | null>(null)

  const open = async () => {
    if (stage !== 'ready') return
    setStage('opening')
    const shake = new Promise((resolve) => setTimeout(resolve, GIFT_SHAKE_MS))
    try {
      const [drawn] = await Promise.all([props.onDraw(), shake])
      setPrize(drawn)
      setStage('revealed')
    } catch {
      // The caller reports the failure; the box waits for another tap.
      setStage('ready')
    }
  }

  const empty = prize?.kind === 'none'
  let prizeTitle = ''
  let prizeText = ''
  if (prize?.kind === 'vip') {
    prizeTitle = t('{{days}}-day VIP', { days: prize.days })
    prizeText = t('VIP prices on every model are on for your account now.')
  } else if (prize?.kind === 'credit') {
    prizeTitle = t('{{amount}} test credit', { amount: prize.amount })
    prizeText = prize.validDays
      ? t('The credit is in your wallet. Use it within {{days}} days.', {
          days: prize.validDays,
        })
      : t('The credit is in your wallet. Try any model with it.')
  } else if (prize?.kind === 'cards') {
    prizeTitle = t('{{count}} video cards', { count: prize.cards })
    prizeText = prize.validDays
      ? t('The cards are in your account. Use them within {{days}} days.', {
          days: prize.validDays,
        })
      : t('The cards are in your account. Make videos with them.')
  } else if (empty) {
    prizeTitle = t('No prize this time')
    prizeText = t('Thanks for taking part. Merry Christmas and happy creating!')
  }
  let prizeIcon = Wallet01Icon
  if (prize?.kind === 'vip') prizeIcon = CrownIcon
  if (prize?.kind === 'cards') prizeIcon = Video01Icon
  if (empty) prizeIcon = SnowIcon
  let title = t('A welcome gift for you')
  let description = t('Open the box to draw your welcome gift.')
  if (stage === 'revealed') {
    title = empty ? t('Thanks for taking part') : t('You got a gift!')
    description = empty
      ? t('This box was empty.')
      : t('It has been added to your account.')
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next && stage !== 'opening') props.onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          VIP_NIGHT_STAGE,
          'max-w-[420px] gap-0 overflow-hidden rounded-panel border-white/10 p-0 sm:max-w-[420px]'
        )}
      >
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label={t('Close')}
          disabled={stage === 'opening'}
          onClick={props.onClose}
          className='absolute top-2 right-2 z-20 size-11 rounded-xl text-white/70 hover:bg-white/10 hover:text-white'
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
        </Button>

        <div className='wg-stage relative flex flex-col items-center px-6 pt-10 pb-7 text-center'>
          <GiftBoxBackdrop stage={stage} empty={empty} />

          <p className='text-caption text-accent-night relative font-semibold tracking-[0.18em] uppercase'>
            {t('Merry Christmas')}
          </p>
          <DialogTitle className='relative mt-2 text-xl font-semibold text-white'>
            {title}
          </DialogTitle>
          <DialogDescription className='relative mt-1.5 text-sm text-white/65'>
            {description}
          </DialogDescription>

          <div className='relative mt-4 h-60 w-full'>
            {stage === 'revealed' && prize ? (
              <div className='wg-prize rounded-card absolute inset-x-0 top-6 mx-auto flex w-64 flex-col items-center border border-white/15 bg-white/[0.07] px-5 py-6 backdrop-blur-sm'>
                <span className='from-vip-from to-vip-to shadow-vip-to/40 flex size-14 items-center justify-center rounded-full bg-linear-135 text-white shadow-lg'>
                  <HugeiconsIcon
                    icon={prizeIcon}
                    strokeWidth={2}
                    className='size-7'
                  />
                </span>
                <p className={cn(VIP_DISPLAY_FONT, 'mt-4 text-3xl text-white')}>
                  {prizeTitle}
                </p>
                <p className='mt-2 text-sm text-white/70'>{prizeText}</p>
              </div>
            ) : null}
            <Button
              type='button'
              variant='plain'
              size='inline'
              aria-label={t('Open the gift box')}
              disabled={stage !== 'ready'}
              onClick={open}
              className='wg-box-button rounded-card absolute inset-0 mx-auto block w-60 cursor-pointer disabled:opacity-100'
              data-stage={stage}
            >
              <GiftBox stage={stage} empty={empty} />
            </Button>
          </div>

          {stage === 'revealed' && prize ? (
            <Button
              type='button'
              variant='night'
              size='xl'
              className='wg-prize-action relative mt-2 w-full'
              onClick={() => props.onUsePrize?.(prize)}
            >
              {prize.kind === 'cards'
                ? t('Use my video cards')
                : t('Make my first video')}
            </Button>
          ) : (
            <p
              className={cn(
                'relative mt-2 h-11 text-sm leading-[44px]',
                stage === 'opening' ? 'text-white/70' : VIP_NIGHT_TEXT
              )}
              aria-live='polite'
            >
              {stage === 'opening'
                ? t('Opening…')
                : t('Tap the box. One draw per account.')}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
