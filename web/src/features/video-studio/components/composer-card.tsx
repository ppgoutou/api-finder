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
  AtSign,
  Check,
  Clock,
  Info,
  Type,
  Upload,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import {
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestamp } from '@/lib/format'
import { cn } from '@/lib/utils'

import { ASSET_RETENTION_DAYS } from '../constants'
import { promptLength, type PromptGuide } from '../lib/prompt-guide'

interface ComposerCardProps {
  /** Paid with video cards: the frame takes the holographic edge of a card. */
  cards?: boolean
  /** Mode tabs above the prompt. */
  header?: ReactNode
  /** Reference panel and prompt box. */
  children: ReactNode
  /**
   * Put the references on their own row above the prompt instead of beside
   * it, so many references don't squeeze the prompt.
   */
  stacked?: boolean
  /** Too many files and upload problems, under the prompt. */
  files?: ReactNode
  /** Mode, model and parameter menus. */
  toolbar: ReactNode
  /** Cost and the generate button; stays on screen on phones. */
  action: ReactNode
  /** Shown under the toolbar, such as the unavailable model notice. */
  notice?: ReactNode
  /** Prompt as the model reads it, for the character counter. */
  prompt: string
  guide: PromptGuide
  /**
   * Prefix of the ids of the model advice ("-advice") and the character
   * counter ("-count"); the prompt box names both in aria-describedby.
   */
  hintId: string
  /** Starts a mention in the prompt; without it there is no @ button. */
  onMention?: () => void
  /** How mentions work, among the tips. */
  mentionTip?: string
  /** Whether there is anything to clear. */
  hasContent: boolean
  /** Unix seconds of a draft brought back from an earlier visit. */
  restoredAt?: number
  /** The recent drafts menu. */
  drafts?: ReactNode
  /** Whether this browser keeps the draft. */
  saved: boolean
  onClear: () => void
  /** Files dropped on the card or pasted into it. */
  onFiles: (files: File[]) => void
}

/**
 * Studio prompt card: the mode tabs, the references and the prompt, and a bar
 * with the toolbar, the cost and the generate button. What is only needed now
 * and then, such as the prompt advice and how long files are kept, waits
 * behind the tips button, and the character counter shows once there is
 * something to count. Files can be dropped anywhere on it or pasted. On
 * phones the cost and the generate button stay at the bottom of the screen.
 */
export function ComposerCard(props: ComposerCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const length = promptLength(props.prompt)
  const max = formatNumber(props.guide.maxLength, locale)
  const [dragging, setDragging] = useState(false)
  const videoCards = useVideoCards()

  const advice = props.guide.hint ? t(props.guide.hint, { max }) : undefined
  const tips: { icon: LucideIcon; text: string }[] = [
    {
      icon: Clock,
      text: t('Reference files are deleted after {{days}} days', {
        days: ASSET_RETENTION_DAYS,
      }),
    },
    {
      icon: Wallet,
      text: videoCards.open
        ? t('Uploading needs a positive balance or video cards')
        : t('Uploading needs a positive balance'),
    },
  ]
  if (props.mentionTip) tips.unshift({ icon: AtSign, text: props.mentionTip })
  if (advice) tips.unshift({ icon: Type, text: advice })

  const isFileDrag = (event: DragEvent) =>
    [...event.dataTransfer.types].includes('Files')
  const handleDrop = (event: DragEvent) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    setDragging(false)
    const files = [...event.dataTransfer.files]
    if (files.length) props.onFiles(files)
  }
  const handlePaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files]
    // Text copied from office apps carries a picture of itself; keep the text.
    if (!files.length || event.clipboardData.getData('text/plain')) return
    event.preventDefault()
    props.onFiles(files)
  }

  return (
    <div
      data-testid='composer-card'
      className={cn(
        'relative rounded-2xl',
        props.cards
          ? 'holo-edge holo-flow holo-glow [--holo-fill:var(--card)]'
          : 'bg-card border-foreground/20 focus-within:border-primary focus-within:ring-primary/15 border shadow-sm transition-[border-color,box-shadow] focus-within:ring-3'
      )}
      onDragEnter={(event) => {
        if (isFileDrag(event)) setDragging(true)
      }}
      onDragOver={(event) => {
        if (isFileDrag(event)) event.preventDefault()
      }}
      onDragLeave={(event) => {
        const next = event.relatedTarget as Node | null
        if (!next || !event.currentTarget.contains(next)) setDragging(false)
      }}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      {dragging && (
        <div className='border-primary bg-brand-soft/95 text-primary dark:bg-card/95 pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed'>
          <Upload className='size-7' aria-hidden />
          <span className='text-section-title'>
            {t('Drop to add the files')}
          </span>
        </div>
      )}
      {props.header && (
        <div className='flex items-start gap-2 px-2.5 pt-2.5'>
          <div className='min-w-0 flex-1'>{props.header}</div>
          {props.drafts}
        </div>
      )}
      <div
        data-testid='composer-body'
        className={cn(
          'flex flex-col gap-3 p-3',
          !props.stacked && 'sm:flex-row'
        )}
      >
        {props.children}
      </div>
      <div className='text-muted-foreground flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-2 text-xs'>
        {props.files}
        <span className='ml-auto inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1'>
          {props.hasContent && props.restoredAt && (
            <span role='status'>
              {t('Restored your draft from {{time}}', {
                time: formatTimestamp(props.restoredAt),
              })}
            </span>
          )}
          {props.hasContent && !props.restoredAt && props.saved && (
            <span className='text-success inline-flex items-center gap-1'>
              <Check className='size-3.5' aria-hidden />
              {t('Draft saved')}
            </span>
          )}
          {props.hasContent && (
            <Button
              type='button'
              variant='ghost'
              size='xs'
              onClick={props.onClear}
            >
              {t('Clear')}
            </Button>
          )}
          <span
            id={`${props.hintId}-count`}
            className={cn(
              'tabular-nums',
              length === 0 && 'sr-only',
              length > props.guide.maxLength && 'text-destructive font-medium'
            )}
          >
            <span aria-hidden>
              {formatNumber(length, locale)} / {max}
            </span>
            <span className='sr-only'>
              {t('{{count}} / {{max}} characters', {
                count: formatNumber(length, locale),
                max,
              })}
            </span>
          </span>
          <span className='inline-flex items-center'>
            {!props.header && props.drafts}
            {props.onMention && (
              <Button
                type='button'
                variant='ghost'
                size='icon'
                title={t('Mention a reference')}
                aria-label={t('Mention a reference')}
                onClick={props.onMention}
              >
                <AtSign aria-hidden />
              </Button>
            )}
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    title={t('Tips')}
                    aria-label={t('Tips')}
                  />
                }
              >
                <Info aria-hidden />
              </PopoverTrigger>
              <PopoverContent side='top' align='end' className='w-80'>
                <ul className='text-body-sm flex flex-col gap-2.5'>
                  {tips.map((tip) => (
                    <li key={tip.text} className='flex gap-2.5'>
                      <tip.icon
                        className='text-muted-foreground mt-0.5 size-4 shrink-0'
                        aria-hidden
                      />
                      {tip.text}
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          </span>
        </span>
        {advice && (
          <span id={`${props.hintId}-advice`} className='sr-only'>
            {advice}
          </span>
        )}
      </div>
      <div
        className={cn(
          'border-t px-3 py-2.5',
          props.cards
            ? 'rounded-b-[calc(var(--radius-2xl)-2px)]'
            : 'rounded-b-[calc(var(--radius-2xl)-1px)]'
        )}
      >
        <div className='flex flex-wrap items-center gap-1.5'>
          {props.toolbar}
          <div className='max-md:bg-background max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:border-t max-md:px-4 max-md:pt-2.5 max-md:pb-[calc(0.625rem+env(safe-area-inset-bottom))] md:ml-auto'>
            <div className='flex items-center justify-between gap-3 md:justify-end'>
              {props.action}
            </div>
          </div>
        </div>
        {props.notice}
      </div>
    </div>
  )
}
