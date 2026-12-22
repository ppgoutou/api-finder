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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { requireServerSuccess } from '@/lib/server-error-message'

import { setModelMarginFloor } from '../../api'
import { useRefreshDiagnosis } from '../../hooks/use-model-diagnosis'
import type { ModelIssue } from '../../lib/diagnosis'

const MAX_FLOOR = 90

/** Sets the margin floor of one model, or returns it to the shared one. */
export function MarginFloorDialog(props: {
  issue: ModelIssue
  onClose: () => void
}) {
  const { t } = useTranslation()
  const refresh = useRefreshDiagnosis()
  const [value, setValue] = useState(
    String(Math.round((props.issue.evidence.floor ?? 0) * 100))
  )
  const percent = Number(value)
  const valid =
    value.trim() !== '' &&
    Number.isInteger(percent) &&
    percent >= 0 &&
    percent <= MAX_FLOOR
  const save = useMutation({
    mutationFn: async (next: number | null) =>
      requireServerSuccess(
        await setModelMarginFloor({
          model_name: props.issue.model_name,
          percent: next,
        })
      ).data,
    onSuccess: async (data) => {
      toast.success(t('Margin floor saved'))
      props.onClose()
      await refresh(data)
    },
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={t('Margin floor of {{model}}', { model: props.issue.model_name })}
      description={
        props.issue.evidence.routed
          ? t(
              'Its lines are routed: requests that earn less than this are refused.'
            )
          : t(
              'It has one line and no route: the floor only decides when you are warned.'
            )
      }
      contentClassName='sm:max-w-md'
      footer={
        <>
          <Button
            variant='outline'
            disabled={save.isPending}
            onClick={() => save.mutate(null)}
          >
            {t('Follow the shared floor')}
          </Button>
          <Button
            disabled={!valid || save.isPending}
            onClick={() => save.mutate(percent)}
          >
            {save.isPending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        <Label htmlFor='diagnosis-margin-floor'>
          {t('Minimum margin (%)')}
        </Label>
        <Input
          id='diagnosis-margin-floor'
          type='number'
          min={0}
          max={MAX_FLOOR}
          value={value}
          aria-invalid={!valid}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
    </Dialog>
  )
}
