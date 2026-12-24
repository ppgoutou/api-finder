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
import { useMutation } from '@tanstack/react-query'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { TitledCard } from '@/components/ui/titled-card'
import {
  saveVideoCardPool,
  useRefreshVideoCards,
} from '@/features/video-cards/hooks/use-video-card-settings'
import { offersCards } from '@/features/video-cards/lib/card-pool'
import { handleServerError } from '@/lib/handle-server-error'

import type { OnboardingProduct } from '../../hooks/use-onboarding-product'
import { CardModelAddDialog } from '../dialogs/card-model-add-dialog'

/**
 * Where a model priced per video is sold. Choosing video cards is saved at
 * once, before any channel serves the model, so nobody but the testers gets
 * to see it in between.
 */
export function OnboardingProductCard(props: {
  modelName: string
  product: OnboardingProduct
}) {
  const { t } = useTranslation()
  const id = useId()
  const refresh = useRefreshVideoCards()
  const { modelName, product } = props
  const cardsSet = product.joined ? offersCards(product.joined) : false

  const save = useMutation({
    mutationFn: async (next: { cards: boolean; testersOnly: boolean }) => {
      await saveVideoCardPool((pool) => {
        const current = pool.find((item) => item.model === modelName)
        const others = pool.filter((item) => item.model !== modelName)
        if (!next.cards) return others
        return [
          ...others,
          {
            ...(current ?? { model: modelName, cards: 0 }),
            testers_only: next.testersOnly,
          },
        ]
      })
    },
    onSuccess: (_result, next) => {
      product.chooseStandard(!next.cards)
      toast.success(t('Saved'))
      refresh()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })
  const locked = product.serving || product.loading || save.isPending

  const options = [
    {
      value: 'standard',
      label: t('Standard models'),
      note: t('Everyone sees it with its price and pays from the balance.'),
    },
    {
      value: 'cards',
      label: t('Video card models'),
      note: t('Customers pay for it with video cards alone and see no price.'),
    },
  ]

  return (
    <TitledCard
      title={t('Where to sell it')}
      description={t(
        'A model priced per video is sold for the balance or for video cards, not both.'
      )}
    >
      <div className='space-y-4'>
        <RadioGroup
          aria-label={t('Where to sell it')}
          value={product.choice ?? ''}
          disabled={locked}
          onValueChange={(value) => {
            if (value === 'cards') {
              save.mutate({ cards: true, testersOnly: !product.openToAll })
            } else if (product.joined) {
              save.mutate({ cards: false, testersOnly: false })
            } else {
              product.chooseStandard(true)
            }
          }}
        >
          {options.map((option) => (
            <div key={option.value} className='flex items-start gap-2'>
              <RadioGroupItem
                id={`${id}-${option.value}`}
                value={option.value}
                className='mt-0.5'
              />
              <Label
                htmlFor={`${id}-${option.value}`}
                className='flex min-w-0 flex-1 flex-col items-start gap-1'
              >
                {option.label}
                <span className='text-muted-foreground text-xs font-normal'>
                  {option.note}
                </span>
              </Label>
            </div>
          ))}
        </RadioGroup>
        {product.joined && !product.openToAll && (
          <div className='flex items-start gap-2'>
            <Switch
              id={`${id}-testers`}
              checked={product.joined.testers_only === true}
              disabled={locked}
              onCheckedChange={(testersOnly) =>
                save.mutate({ cards: true, testersOnly })
              }
            />
            <Label
              htmlFor={`${id}-testers`}
              className='flex min-w-0 flex-1 flex-col items-start gap-1'
            >
              {t('Testers only for now')}
              <span className='text-muted-foreground text-xs font-normal'>
                {t(
                  'Nobody else sees it or can call it until video cards open to everyone.'
                )}
              </span>
            </Label>
          </div>
        )}
        {product.joined && !product.serving && (
          <p className='text-muted-foreground text-xs'>
            {t(
              'Cards per video are set right after it goes live, when its resolutions and supply costs are known.'
            )}
          </p>
        )}
        {product.joined && product.serving && (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p className='text-muted-foreground text-xs'>
              {cardsSet
                ? t(
                    'Change this in the list of video card models now that it is on sale.'
                  )
                : t(
                    'Cards per video are not set yet, so nobody can use it for now.'
                  )}
            </p>
            {!cardsSet && (
              <Button size='sm' onClick={() => product.setSettingCards(true)}>
                {t('Set cards per video')}
              </Button>
            )}
          </div>
        )}
      </div>
      {product.settingCards && (
        <CardModelAddDialog
          modelName={modelName}
          onClose={() => product.setSettingCards(false)}
        />
      )}
    </TitledCard>
  )
}
