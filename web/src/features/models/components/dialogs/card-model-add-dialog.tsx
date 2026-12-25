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
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { PerVideoModel } from '@/features/video-cards/api'
import { PoolResolutionCells } from '@/features/video-cards/components/pool-resolution-cells'
import {
  saveVideoCardPool,
  useCardPrices,
  useRefreshVideoCards,
  useVideoCardSettings,
} from '@/features/video-cards/hooks/use-video-card-settings'
import {
  mayKeepForTesters,
  suggestedPoolRow,
  offersCards,
  poolItem,
  type PoolRow,
} from '@/features/video-cards/lib/card-pool'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'
import { handleServerError } from '@/lib/handle-server-error'

function modelLabel(model: PerVideoModel): string {
  const name = model.display_name && officialModelName(model.display_name)
  return name ? `${name} (${model.model})` : model.model
}

/**
 * Puts a model priced per video among those paid with video cards. Its
 * resolutions and supply costs come from the supply lines, so nothing but the
 * number of cards is set by hand. A model that joined before it went live has
 * no cards per video yet, and gets them here.
 */
export function CardModelAddDialog(props: {
  /** Picked beforehand when the dialog was opened from the model's row. */
  modelName?: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const query = useVideoCardSettings(true)
  const settings = query.data
  const prices = useCardPrices(settings)
  const refresh = useRefreshVideoCards()
  const [picked, setPicked] = useState(props.modelName)
  const [edited, setEdited] = useState<PoolRow | null>(null)
  const [testersChoice, setTestersChoice] = useState<boolean>()

  const models = (settings?.models ?? []).filter(
    (model) =>
      !settings?.pool.some(
        (item) => item.model === model.model && offersCards(item)
      )
  )
  const model = models.find((candidate) => candidate.model === picked)
  const joined = settings?.pool.find((item) => item.model === picked)
  // It went live a moment ago, and its price may still be on its way here.
  const unpriced = joined !== undefined && !model
  const fresh = model && suggestedPoolRow(model, prices)
  const startsWithTesters = joined?.testers_only ?? fresh?.testersOnly ?? false
  const testersChoosable =
    !!fresh &&
    mayKeepForTesters({ model: fresh.model, testersOnly: startsWithTesters })
  // A choice made for another model does not carry over to one without it.
  const testersOnly =
    (testersChoosable ? testersChoice : undefined) ?? startsWithTesters
  let row: PoolRow | null = null
  if (fresh) {
    row = {
      ...(edited?.model === fresh.model ? edited : fresh),
      testersOnly,
    }
  }

  const join = useMutation({
    mutationFn: async (joining: PoolRow) => {
      const item = poolItem(joining)
      if (!item) return
      await saveVideoCardPool((pool) => [
        ...pool.filter((other) => other.model !== item.model),
        item,
      ])
    },
    onSuccess: () => {
      toast.success(t('Added to the video card models'))
      refresh()
      props.onClose()
    },
    onError: (error) => handleServerError(error, t('Operation failed')),
  })

  let placeholder = t('Choose a model')
  if (settings && models.length === 0) {
    placeholder =
      (settings.models ?? []).length === 0
        ? t('No model is sold per video right now')
        : t('Every per-video model is paid with video cards already')
  }

  let effect = t(
    'Testers will pay for this model with video cards only. Everyone else keeps paying from the balance at its price now.'
  )
  if (settings?.open_to_all) {
    effect = t(
      'Customers will pay for this model with video cards only, and its price disappears from the site. Partners and the customers listed to keep the balance are not affected.'
    )
  } else if (testersOnly) {
    effect = t(
      'Only testers see this model, and they pay for it with video cards. Nobody else sees it or can call it until video cards open to everyone.'
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !join.isPending) props.onClose()
      }}
      title={joined ? t('Set cards per video') : t('Add a video card model')}
      description={
        joined
          ? t('Resolutions and supply costs come from the supply lines.')
          : t(
              'Only models priced per video that are not paid with cards yet are listed. Resolutions and supply costs come from the supply lines.'
            )
      }
      footer={
        <>
          <Button
            variant='outline'
            disabled={join.isPending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={!row || !poolItem(row) || join.isPending}
            onClick={() => {
              if (row) join.mutate(row)
            }}
          >
            {joined ? t('Save') : t('Add model')}
          </Button>
        </>
      }
    >
      {(query.isPending || (unpriced && query.isFetching)) && <LoadingState />}
      {unpriced && !query.isFetching && (
        <Alert>
          <AlertDescription>
            {t(
              '{{name}} has no price per video on this site yet. Set its price first, then its cards per video in the list of video card models.',
              { name: joined.model }
            )}
          </AlertDescription>
        </Alert>
      )}
      {!query.isPending && !unpriced && (
        <div className='flex flex-col gap-4'>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={id}>{t('Model')}</Label>
            <Select
              items={models.map((option) => ({
                value: option.model,
                label: modelLabel(option),
              }))}
              value={model?.model ?? null}
              onValueChange={(value) => setPicked(value ?? undefined)}
              disabled={models.length === 0}
            >
              <SelectTrigger id={id} className='w-full'>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {models.map((option) => (
                    <SelectItem key={option.model} value={option.model}>
                      {modelLabel(option)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          {row && (
            <div className='rounded-card overflow-x-auto border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('Resolution')}</TableHead>
                    <TableHead className='text-end'>
                      {t('Supply cost')}
                    </TableHead>
                    <TableHead className='ps-8'>
                      {t('Cards per video')}
                    </TableHead>
                    <TableHead>{t('Margin range')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {row.entries.map((entry) => (
                    <TableRow key={entry.resolution}>
                      <PoolResolutionCells
                        row={row}
                        entry={entry}
                        prices={prices}
                        onChange={(cards) =>
                          setEdited({
                            ...row,
                            entries: row.entries.map((other) =>
                              other === entry ? { ...other, cards } : other
                            ),
                          })
                        }
                      />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {row && (
            <p className='text-muted-foreground text-sm'>
              {t(
                'The cards filled in are the fewest that keep the margin this model must earn. Change them if you like.'
              )}
            </p>
          )}
          {row && !poolItem(row) && (
            <p className='text-destructive text-sm'>
              {t('Offer at least one resolution')}
            </p>
          )}
          {settings && !settings.open_to_all && testersChoosable && (
            <div className='flex items-center gap-2'>
              <Switch
                id={`${id}-testers`}
                checked={testersOnly}
                onCheckedChange={setTestersChoice}
              />
              <Label htmlFor={`${id}-testers`}>
                {t('Testers only for now')}
              </Label>
            </div>
          )}
          <Alert>
            <AlertDescription>{effect}</AlertDescription>
          </Alert>
        </div>
      )}
    </Dialog>
  )
}
