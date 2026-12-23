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
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { VideoCardShortfallDialog } from '@/features/video-cards/components/video-card-shortfall-dialog'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { cardsForVideo } from '@/features/video-cards/lib/cards'

import { DEFAULT_DRAFT } from '../constants'
import { useStudioPricer } from '../hooks/use-studio-price'
import { draftFromVideoRequest } from '../lib/draft'
import type { VideoTaskRequest } from '../types'

/**
 * Asks before a past request is submitted, and charged, once more. An account
 * without the video cards it takes gets to them first.
 */
export function RegenerateDialog(props: {
  request: VideoTaskRequest
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  const draft = { ...DEFAULT_DRAFT, ...draftFromVideoRequest(props.request) }
  const price = useStudioPricer()(draft)
  const videoCards = useVideoCards()
  const cards = videoCards.open
    ? cardsForVideo(videoCards.pool, draft.model, draft.resolution)
    : null

  if (cards !== null && cards > videoCards.cards) {
    return <VideoCardShortfallDialog needed={cards} onClose={props.onClose} />
  }

  let desc = t('The same prompt and settings are used, as a new charged task.')
  if (cards !== null) {
    desc = t(
      'The same prompt and settings are used. It takes {{count}} video cards, you have {{held}}.',
      { count: cards, held: videoCards.cards }
    )
  } else if (price) {
    desc = t('The same prompt and settings are used. Estimated fee: {{fee}}.', {
      fee: price.label,
    })
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Generate this video again?')}
      desc={desc}
      confirmText={t('Generate again')}
      handleConfirm={props.onConfirm}
    />
  )
}
