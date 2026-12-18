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

import { Switch } from '@/components/ui/switch'

import { handleDisableModel, handleEnableModel } from '../lib'
import { MODEL_STATUS, type Model } from '../types'
import { ModelSquareStatus } from './model-square-status'

/**
 * Shows or hides a model in the model square. Hidden models stay callable.
 * A temporarily unavailable model keeps its switch locked: hiding it would
 * drop the unavailable mark and let calls through again. A warning state the
 * switch cannot show, such as no serving channel, keeps its badge.
 */
export function ModelSquareSwitch(props: { model: Model }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const model = props.model
  const warning =
    model.square_state === 'unavailable' || model.square_state === 'partial'
  if (model.id <= 0) return <ModelSquareStatus model={model} />

  const shown = model.status !== MODEL_STATUS.DISABLED
  const locked = model.status === MODEL_STATUS.UNAVAILABLE
  let title = shown ? t('Hide from model square') : t('Show in model square')
  if (locked) title = t('Make the model available before hiding it')

  const toggle = async (show: boolean) => {
    setPending(true)
    if (show) await handleEnableModel(model.id, queryClient)
    else await handleDisableModel(model.id, queryClient)
    setPending(false)
  }

  return (
    <div className='flex min-w-0 items-center gap-2'>
      <Switch
        size='sm'
        checked={shown}
        disabled={pending || locked}
        aria-label={title}
        title={title}
        onCheckedChange={(checked) => void toggle(checked)}
      />
      {warning && <ModelSquareStatus model={model} />}
    </div>
  )
}
