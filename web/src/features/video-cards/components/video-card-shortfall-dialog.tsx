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
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'

import { useVideoCards } from '../hooks/use-video-cards'
import { VideoCardPacks } from './video-card-packs'

/**
 * Says how many video cards a request lacks and offers the packs on the spot,
 * so getting more does not mean leaving the page.
 */
export function VideoCardShortfallDialog(props: {
  /** Cards the request takes. */
  needed: number
  /** Moves the request to a model paid from the balance; left out when the
   * page cannot. */
  onUseStandard?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const cards = useVideoCards()

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Video cards pay here, not your balance')}
      description={t(
        'This takes {{count}} cards and you have {{held}}. Nothing was taken from your balance, and your prompt and files are kept.',
        {
          count: props.needed,
          held: cards.cards,
        }
      )}
      contentClassName='sm:max-w-lg'
    >
      <div className='flex flex-col gap-3'>
        {cards.packs.length > 0 ? (
          <VideoCardPacks
            className={cards.packs.length > 1 ? 'sm:grid-cols-2' : undefined}
            returnPage='studio'
          />
        ) : (
          <p className='text-muted-foreground text-sm'>
            {t('No pack is on offer right now.')}
          </p>
        )}
        {props.onUseStandard && (
          <Button variant='outline' size='lg' onClick={props.onUseStandard}>
            {t('Use a standard model and pay from balance')}
          </Button>
        )}
        <Button
          variant='link'
          size='sm'
          className='self-center'
          nativeButton={false}
          render={<Link to='/video-cards' />}
        >
          {t('See all fun video card models')}
        </Button>
      </div>
    </Dialog>
  )
}
