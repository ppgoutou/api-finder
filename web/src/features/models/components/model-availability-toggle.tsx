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
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Switch } from '@/components/ui/switch'

import { handleSetModelUnavailable } from '../lib'
import { MODEL_STATUS, type Model } from '../types'

// A switch that flips a listed model between available and temporarily
// unavailable after a confirmation; hidden models and channel-only rows have
// nothing to flip.
export function ModelAvailabilityToggle(props: { model: Model }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const status = props.model.status
  if (
    props.model.id <= 0 ||
    (status !== MODEL_STATUS.ENABLED && status !== MODEL_STATUS.UNAVAILABLE)
  ) {
    return <span className='text-muted-foreground'>—</span>
  }

  const unavailable = status === MODEL_STATUS.UNAVAILABLE
  const actionLabel = unavailable
    ? t('Mark available again')
    : t('Mark temporarily unavailable')
  const reason = props.model.unavailable_reason
  const title =
    unavailable && reason ? `${reason} · ${actionLabel}` : actionLabel

  const handleConfirm = async () => {
    setPending(true)
    await handleSetModelUnavailable(props.model.id, !unavailable, queryClient)
    setPending(false)
    setConfirmOpen(false)
  }

  return (
    <>
      <div className='flex w-fit items-center gap-2 text-sm' title={title}>
        <Switch
          size='sm'
          checked={!unavailable}
          disabled={pending}
          aria-label={actionLabel}
          onCheckedChange={() => setConfirmOpen(true)}
        />
        <span className={unavailable ? 'text-warning' : 'text-success'}>
          {unavailable ? t('Temporarily unavailable') : t('Available')}
        </span>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!pending) setConfirmOpen(open)
        }}
        title={
          unavailable
            ? t('Make {{model}} available again?', {
                model: props.model.model_name,
              })
            : t('Mark {{model}} temporarily unavailable?', {
                model: props.model.model_name,
              })
        }
        desc={
          unavailable
            ? t('Users can call this model again right away.')
            : t(
                'The model stays listed, but new requests are refused until you make it available again.'
              )
        }
        confirmText={actionLabel}
        destructive={!unavailable}
        isLoading={pending}
        handleConfirm={handleConfirm}
      />
    </>
  )
}
