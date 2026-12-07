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
  Clapperboard,
  Film,
  Lock,
  Scissors,
  ShoppingBag,
  UserRound,
  type LucideIcon,
  ScrollText,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { trackSpotlight } from '@/lib/spotlight'
import { cn } from '@/lib/utils'

import { KIT_PANEL } from '../lib/styles'

interface KitInsideProps {
  unlocked: boolean
}

/** A preview of the six guide steps, with a lock until the kit is open. */
export function KitInside(props: KitInsideProps) {
  const { t } = useTranslation()
  const items: { icon: LucideIcon; title: string; text: string }[] = [
    {
      icon: ScrollText,
      title: t('Hook script template'),
      text: t('A 12-second structure built to stop the scroll.'),
    },
    {
      icon: UserRound,
      title: t('AI creator character sheet'),
      text: t('One prompt for the same face and outfit in every shot.'),
    },
    {
      icon: ShoppingBag,
      title: t('Product-in-hand frame'),
      text: t("Put your product in the creator's hands with a sharp label."),
    },
    {
      icon: Clapperboard,
      title: t('Talking clip'),
      text: t('The creator says your line, word for word.'),
    },
    {
      icon: Film,
      title: t('Close-up shots'),
      text: t('Short close-ups that make it feel filmed.'),
    },
    {
      icon: Scissors,
      title: t('Edit and post checklist'),
      text: t('Captions, length and how to post it.'),
    },
  ]

  return (
    <section aria-labelledby='ugc-kit-inside' className='px-6 py-16 md:py-20'>
      <div className='mx-auto max-w-5xl'>
        <h2
          id='ugc-kit-inside'
          className='cinema-reveal text-heading-2 text-center text-white'
        >
          {t("What's inside the kit")}
        </h2>
        <p className='mx-auto mt-3 max-w-2xl text-center text-white/60'>
          {t(
            'Six steps from an empty page to a finished clip, plus seven more templates for the formats viral videos use most. Every step has a prompt you can copy or open straight in the studio.'
          )}
        </p>
        <ol
          onPointerMove={trackSpotlight}
          className='spotlight-group mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
        >
          {items.map((item, index) => (
            <li
              key={item.title}
              className={cn(
                KIT_PANEL,
                'spotlight-card cinema-reveal relative overflow-hidden p-6'
              )}
            >
              <span
                aria-hidden
                className='font-display pointer-events-none absolute -top-4 right-2 text-8xl font-bold text-white/[0.05]'
              >
                {index + 1}
              </span>
              <span className='flex items-center justify-between'>
                <span className='bg-vip-to/20 flex size-11 items-center justify-center rounded-full text-white'>
                  <item.icon className='size-5' aria-hidden />
                </span>
                {!props.unlocked && (
                  <Lock
                    className='size-4 text-white/35'
                    aria-label={t('Locked')}
                  />
                )}
              </span>
              <h3 className='text-heading-3 mt-5 text-white'>{item.title}</h3>
              <p className='mt-2 text-sm leading-relaxed text-white/60'>
                {item.text}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
