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
  CustomerSupportIcon,
  TelegramIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRouterState } from '@tanstack/react-router'
import { QRCodeSVG } from 'qrcode.react'
import { type CSSProperties, type PointerEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconDiscord } from '@/assets/brand-icons'
import { CopyButton } from '@/components/copy-button'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  SUPPORT_DISCORD_URL,
  SUPPORT_TELEGRAM,
} from '@/features/home/lib/video-home'
import { useMembership } from '@/features/membership'
import { cn } from '@/lib/utils'

/**
 * Pages whose own controls sit in the bottom-right corner (chat inputs,
 * generation forms) or that run before the site exists (setup).
 */
const HIDDEN_PATH_PREFIXES = ['/setup', '/playground', '/chat', '/video-studio']

const POSITION_STORAGE_KEY = 'support-widget-position'
/** Gap kept between the button and the viewport edge, in pixels. */
const EDGE_MARGIN = 16
/** Pointer travel, in pixels, before a press counts as a drag, not a tap. */
const DRAG_THRESHOLD = 6

/** Where the user left the button: docked to one side, at a set height. */
type SupportWidgetPosition = {
  side: 'left' | 'right'
  top: number
}

/**
 * Floating support button, in the bottom-right corner until the user drags
 * it elsewhere; it then docks to the nearer side and stays there on later
 * visits. It opens a card with the support Telegram account: copy the handle,
 * scan the QR code on a phone, or open the chat directly. It also links the
 * Discord community.
 */
export function SupportWidget() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<SupportWidgetPosition | null>(() => {
    try {
      const stored: unknown = JSON.parse(
        window.localStorage.getItem(POSITION_STORAGE_KEY) ?? 'null'
      )
      if (typeof stored !== 'object' || stored === null) return null
      const { side, top } = stored as Partial<SupportWidgetPosition>
      if (side !== 'left' && side !== 'right') return null
      if (typeof top !== 'number' || !Number.isFinite(top)) return null
      return { side, top }
    } catch {
      return null
    }
  })
  // Top-left corner of the button while it follows the pointer.
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(
    null
  )
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    offsetX: number
    offsetY: number
    moved: boolean
  } | null>(null)
  // The click that ends a drag must not toggle the card.
  const draggedRef = useRef(false)
  const { data: membership } = useMembership({ signedInOnly: true })
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })

  const hidden = HIDDEN_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
  if (hidden) return null

  // VIP users reach the round-the-clock VIP account when one is set.
  const isVip = membership?.is_vip === true
  const account =
    (isVip && membership?.vip_support_telegram?.trim().replace(/^@/, '')) ||
    SUPPORT_TELEGRAM
  const telegramUrl = `https://t.me/${account}`
  const handle = `@${account}`

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    draggedRef.current = false
    if (event.button !== 0) return
    // A fast pointer leaves the button before its first move event.
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      moved: false,
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!drag.moved) {
      const travel = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY
      )
      if (travel < DRAG_THRESHOLD) return
      drag.moved = true
      setOpen(false)
    }
    const button = event.currentTarget
    setDragPoint({
      x: Math.max(
        EDGE_MARGIN,
        Math.min(
          event.clientX - drag.offsetX,
          window.innerWidth - button.offsetWidth - EDGE_MARGIN
        )
      ),
      y: Math.max(
        EDGE_MARGIN,
        Math.min(
          event.clientY - drag.offsetY,
          window.innerHeight - button.offsetHeight - EDGE_MARGIN
        )
      ),
    })
  }

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (!drag.moved || !dragPoint) return
    draggedRef.current = true
    const center = dragPoint.x + event.currentTarget.offsetWidth / 2
    const next: SupportWidgetPosition = {
      side: center < window.innerWidth / 2 ? 'left' : 'right',
      top: dragPoint.y,
    }
    setPosition(next)
    setDragPoint(null)
    try {
      window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Storage is unavailable: the position lasts for this visit only.
    }
  }

  const handlePointerCancel = () => {
    dragRef.current = null
    setDragPoint(null)
  }

  let placement: CSSProperties | undefined
  if (dragPoint) {
    placement = {
      left: dragPoint.x,
      top: dragPoint.y,
      right: 'auto',
      bottom: 'auto',
    }
  } else if (position) {
    // A height saved on a taller screen still lands inside this one.
    placement = {
      top: `min(${position.top}px, calc(100dvh - 4.5rem))`,
      bottom: 'auto',
      ...(position.side === 'left' && { left: EDGE_MARGIN, right: 'auto' }),
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (draggedRef.current) {
          draggedRef.current = false
          return
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            size='icon'
            aria-label={open ? t('Close support') : t('Contact support')}
            className={cn(
              'fixed right-4 bottom-4 z-40 size-12 touch-none rounded-full shadow-lg transition-transform select-none hover:scale-105 sm:right-6 sm:bottom-6 sm:size-14',
              dragPoint && 'cursor-grabbing transition-none hover:scale-100'
            )}
            style={placement}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
          />
        }
      >
        <HugeiconsIcon
          icon={open ? Cancel01Icon : CustomerSupportIcon}
          className='size-6 sm:size-7'
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        side='top'
        align='end'
        sideOffset={12}
        className='w-80 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0'
      >
        <div className='bg-primary text-primary-foreground flex items-center gap-3 px-4 py-3.5'>
          <span className='flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15'>
            <HugeiconsIcon
              icon={CustomerSupportIcon}
              className='size-5'
              aria-hidden
            />
          </span>
          <div className='min-w-0'>
            <PopoverTitle className='text-primary-foreground text-sm font-semibold'>
              {isVip ? t('VIP support, 24/7') : t('Customer support')}
            </PopoverTitle>
            <p className='flex items-center gap-1.5 text-xs text-white/80'>
              <span
                // oxlint-disable-next-line design/no-raw-palette-color -- online dot on the brand-coloured header
                className='size-2 rounded-full bg-emerald-300'
                aria-hidden
              />
              {t('Usually replies within minutes')}
            </p>
          </div>
        </div>

        <div className='flex flex-col gap-3 p-4'>
          <PopoverDescription className='text-xs leading-relaxed'>
            {t(
              'Questions about top-ups, API access or billing? Message us on Telegram.'
            )}
          </PopoverDescription>

          <div className='flex items-center gap-2.5 rounded-lg border px-3 py-2'>
            <span className='bg-telegram flex size-8 shrink-0 items-center justify-center rounded-full text-white'>
              <HugeiconsIcon
                icon={TelegramIcon}
                className='size-4'
                aria-hidden
              />
            </span>
            <div className='min-w-0 flex-1'>
              <p className='text-muted-foreground text-xs'>Telegram</p>
              <p className='truncate font-mono text-sm font-medium'>{handle}</p>
            </div>
            <CopyButton
              value={handle}
              size='icon'
              aria-label={t('Copy Telegram account')}
            />
          </div>

          <div className='flex items-center gap-3'>
            <div className='shrink-0 rounded-md border bg-white p-1.5'>
              <QRCodeSVG
                value={telegramUrl}
                size={72}
                aria-label={t('Telegram QR code')}
              />
            </div>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t('Scan with your phone to open the chat in Telegram.')}
            </p>
          </div>

          <a
            href={telegramUrl}
            target='_blank'
            rel='noopener noreferrer'
            className={cn(
              buttonVariants(),
              'h-10 w-full bg-telegram text-white hover:bg-telegram-hover'
            )}
          >
            <HugeiconsIcon icon={TelegramIcon} className='size-4' aria-hidden />
            {t('Open Telegram')}
          </a>

          <a
            href={SUPPORT_DISCORD_URL}
            target='_blank'
            rel='noopener noreferrer'
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'h-10 w-full'
            )}
          >
            <IconDiscord className='size-4' aria-hidden />
            {t('Join our Discord community')}
          </a>
        </div>
      </PopoverContent>
    </Popover>
  )
}
