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
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

import {
  useModelDiagnosis,
  useRefreshDiagnosis,
} from '../../hooks/use-model-diagnosis'
import { DiagnosisRulesDialog } from './diagnosis-rules-dialog'

/** When the models were last checked, the rules, and a check on demand. */
export function DiagnosisActions() {
  const { t } = useTranslation()
  const [rulesOpen, setRulesOpen] = useState(false)
  const diagnosis = useModelDiagnosis()
  const refresh = useRefreshDiagnosis()
  const check = useMutation({
    mutationFn: () => refresh(),
    onSuccess: () => toast.success(t('Models checked')),
  })
  const data = diagnosis.data
  return (
    <div className='flex flex-wrap items-center gap-2'>
      {data && data.check.at > 0 && (
        <span className='text-muted-foreground text-sm'>
          {t('Checked {{time}}, every {{minutes}} minutes', {
            time: dayjs.unix(data.check.at).format('MM-DD HH:mm'),
            minutes: data.check_every_minutes,
          })}
        </span>
      )}
      <Button
        size='sm'
        variant='outline'
        disabled={!data}
        onClick={() => setRulesOpen(true)}
      >
        {t('Rules')}
      </Button>
      <Button
        size='sm'
        variant='outline'
        disabled={check.isPending}
        onClick={() => check.mutate()}
      >
        <RefreshCw
          aria-hidden
          className={cn('size-4', check.isPending && 'animate-spin')}
        />
        {check.isPending ? t('Checking...') : t('Check now')}
      </Button>
      {rulesOpen && data && (
        <DiagnosisRulesDialog
          diagnosis={data}
          onClose={() => setRulesOpen(false)}
        />
      )}
    </div>
  )
}
