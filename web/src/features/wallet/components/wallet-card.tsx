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
import type { ReactNode } from 'react'

import { SiteLogoMark } from '@/components/site-name-mark'
import { CardWeaveLayer } from '@/features/video-cards/components/card-weave'
import { useSystemConfigStore } from '@/stores/system-config-store'

// Narrower where the pair of cards is, so the actions of a card share a row.
const ACTION = 'font-semibold @max-4xl:gap-1.5 @max-4xl:px-3 @max-4xl:text-body'

/** The one filled button of a wallet card; add the card's own text colour. */
export const WALLET_CARD_MAIN_ACTION = `${ACTION} bg-white hover:bg-white/90`
export const WALLET_CARD_ACTION = `${ACTION} border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white dark:border-white/35 dark:bg-white/10 dark:hover:bg-white/20`

interface WalletCardProps {
  id: string
  kind: 'balance' | 'cards' | 'vip'
  title: ReactNode
  children: ReactNode
}

/** Two cards side by side where the page leaves them room, else in a column. */
export function WalletCardPair(props: { children: ReactNode }) {
  return (
    <div className='@container'>
      <div className='grid gap-4 @3xl:grid-cols-2'>{props.children}</div>
    </div>
  )
}

/** The frame the wallet's cards share: one material, the site's logo on it. */
export function WalletCard(props: WalletCardProps) {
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
      {props.kind === 'vip' && (
        <svg className='wallet-card-crown' viewBox='0 0 24 24' aria-hidden>
          <path d='M3 7.5 7.5 11 12 4.5 16.5 11 21 7.5 19 18H5Z' />
        </svg>
      )}
      <CardWeaveLayer plain={props.kind !== 'cards'} />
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

/** The line of a card with its large figure, and a short note beside it. */
export function WalletCardFigure(props: {
  children: ReactNode
  note?: ReactNode
}) {
  return (
    <div className='flex flex-wrap items-end justify-between gap-x-4 gap-y-1'>
      <p className='text-body-lg font-semibold tabular-nums'>
        {props.children}
      </p>
      {props.note && (
        <div className='text-body-sm flex items-center gap-1.5 tabular-nums'>
          {props.note}
        </div>
      )}
    </div>
  )
}

/** What a means of payment is not for, set apart and crossed out. */
export function WalletCardNotFor(props: {
  icon: ReactNode
  text: string
  note: string
}) {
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
