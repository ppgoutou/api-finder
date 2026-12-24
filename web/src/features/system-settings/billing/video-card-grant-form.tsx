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
import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  deductVideoCards,
  getUserVideoCards,
  grantVideoCards,
  type VideoCardBatch,
} from '@/features/video-cards/api'
import { formatCardDate } from '@/features/video-cards/lib/cards'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { SettingsSwitchField } from '../components/settings-form-layout'
import { type BatchTake, planTakeBack } from './video-card-settings'

/** A take-back that waits for a yes: whose cards, and which of them. */
interface TakeBack {
  userId: number
  username: string
  cards: number
  plan: BatchTake[]
}

function BatchTable(props: { plan: BatchTake[] }) {
  const { t } = useTranslation()
  const sources: Record<VideoCardBatch['source'], string> = {
    purchase: t('Bought or redeemed'),
    exchange: t('Exchanged with balance'),
    gift: t('Gift'),
    admin: t('Granted by the site'),
  }
  return (
    <div className='rounded-card max-h-72 overflow-auto border'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Where they came from')}</TableHead>
            <TableHead>{t('Valid until')}</TableHead>
            <TableHead className='text-end'>{t('Left now')}</TableHead>
            <TableHead className='text-end'>{t('Taken back')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.plan.map(({ batch, take }) => (
            <TableRow
              key={batch.id}
              className={cn(take === 0 && 'text-muted-foreground')}
            >
              <TableCell>
                <span className='flex flex-wrap items-center gap-2'>
                  {sources[batch.source]}
                  {batch.web_only && (
                    <Badge variant='secondary'>{t('Site only')}</Badge>
                  )}
                </span>
              </TableCell>
              <TableCell className='tabular-nums'>
                {formatCardDate(batch.expires_at)}
              </TableCell>
              <TableCell className='text-end tabular-nums'>
                {batch.remaining}
              </TableCell>
              <TableCell
                className={cn(
                  'text-end tabular-nums',
                  take > 0 && 'text-destructive font-semibold'
                )}
              >
                {take}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/**
 * Gives cards to one user, or takes unused ones back after showing which of
 * the user's cards that would be.
 */
export function VideoCardGrantForm(props: {
  /** How long cards last now, for the site alone and for the API too. */
  siteOnlyDays: number
  apiDays: number
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [userId, setUserId] = useState('')
  const [cards, setCards] = useState('')
  const [note, setNote] = useState('')
  const [webOnly, setWebOnly] = useState(true)
  const [takeBack, setTakeBack] = useState<TakeBack | null>(null)

  const done = () => {
    setCards('')
    setNote('')
    props.onDone()
  }
  const onError = (error: unknown) =>
    handleServerError(error, t('Operation failed'))

  const grant = useMutation({
    mutationFn: async (target: { userId: number; cards: number }) =>
      requireServerSuccess(
        await grantVideoCards({
          user_id: target.userId,
          cards: target.cards,
          web_only: webOnly,
          note: note.trim(),
        })
      ),
    onSuccess: (_result, target) => {
      toast.success(
        t('Gave {{count}} video cards to user {{id}}', {
          count: target.cards,
          id: target.userId,
        })
      )
      done()
    },
    onError,
  })
  const look = useMutation({
    mutationFn: async (target: { userId: number; cards: number }) =>
      requireServerSuccess(await getUserVideoCards(target.userId)).data,
    onSuccess: (held, target) => {
      const batches = held?.batches ?? []
      const plan = planTakeBack(batches, target.cards)
      if (!held || !plan) {
        toast.error(
          t('User {{id}} has {{count}} cards left, fewer than you entered', {
            id: target.userId,
            count: batches.reduce((sum, batch) => sum + batch.remaining, 0),
          })
        )
        return
      }
      setTakeBack({ ...target, username: held.username, plan })
    },
    onError,
  })
  const deduct = useMutation({
    mutationFn: async (target: TakeBack) =>
      requireServerSuccess(
        await deductVideoCards({
          user_id: target.userId,
          takes: target.plan
            .filter((entry) => entry.take > 0)
            .map((entry) => ({ batch_id: entry.batch.id, cards: entry.take })),
        })
      ),
    onSuccess: (_result, target) => {
      toast.success(
        t('Took {{count}} video cards back from user {{id}}', {
          count: target.cards,
          id: target.userId,
        })
      )
      done()
    },
    onError,
    // The cards shown may be out of date after a refusal, so look again.
    onSettled: () => setTakeBack(null),
  })
  const busy = grant.isPending || look.isPending || deduct.isPending

  const run = (action: (target: { userId: number; cards: number }) => void) => {
    const target = { userId: Number(userId), cards: Number(cards) }
    if (
      !Number.isInteger(target.userId) ||
      target.userId <= 0 ||
      !Number.isInteger(target.cards) ||
      target.cards <= 0
    ) {
      toast.error(t('Enter a user ID and a whole number of cards'))
      return
    }
    action(target)
  }

  const boughtTaken = (takeBack?.plan ?? [])
    .filter(
      ({ batch }) => batch.source === 'purchase' || batch.source === 'exchange'
    )
    .reduce((sum, entry) => sum + entry.take, 0)

  return (
    <div className='flex flex-col gap-3'>
      <div className='grid gap-3 sm:grid-cols-3'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-user'>{t('User ID')}</Label>
          <Input
            id='video-card-grant-user'
            inputMode='numeric'
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-cards'>{t('Number of cards')}</Label>
          <Input
            id='video-card-grant-cards'
            inputMode='numeric'
            value={cards}
            onChange={(event) => setCards(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-note'>{t('Note (optional)')}</Label>
          <Input
            id='video-card-grant-note'
            maxLength={100}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>
      <SettingsSwitchField
        controlId='video-card-grant-web-only'
        checked={webOnly}
        onCheckedChange={setWebOnly}
        label={t('Only for the site, not for the API')}
        description={
          webOnly
            ? t(
                'Valid for {{count}} days; pays only for videos made on the site',
                { count: props.siteOnlyDays }
              )
            : t('Valid for {{count}} days; works on the site and for the API', {
                count: props.apiDays,
              })
        }
      />
      <div className='flex flex-wrap gap-2'>
        <Button type='button' disabled={busy} onClick={() => run(grant.mutate)}>
          {t('Give cards')}
        </Button>
        <Button
          type='button'
          variant='outline'
          disabled={busy}
          onClick={() => run(look.mutate)}
        >
          {t('Take cards back')}
        </Button>
      </div>
      <ConfirmDialog
        className='data-[size=default]:sm:max-w-xl'
        open={takeBack !== null}
        onOpenChange={(open) => {
          if (!open && !deduct.isPending) setTakeBack(null)
        }}
        title={t('Take {{count}} cards back from {{name}}?', {
          count: takeBack?.cards ?? 0,
          name: takeBack ? `${takeBack.username} (#${takeBack.userId})` : '',
        })}
        desc={t(
          'These are the unused cards the user holds. Given cards go first, then bought ones; those that expire first go first.'
        )}
        confirmText={t('Take cards back')}
        destructive
        isLoading={deduct.isPending}
        handleConfirm={() => {
          if (takeBack) deduct.mutate(takeBack)
        }}
      >
        <BatchTable plan={takeBack?.plan ?? []} />
        {boughtTaken > 0 && (
          <Alert variant='destructive'>
            <TriangleAlert aria-hidden />
            <AlertDescription>
              {t(
                '{{count}} of these cards were bought or redeemed by the customer.',
                { count: boughtTaken }
              )}
            </AlertDescription>
          </Alert>
        )}
      </ConfirmDialog>
    </div>
  )
}
