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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { safeNumberFieldProps } from '@/features/system-settings/utils/numeric-field'
import { requireServerSuccess } from '@/lib/server-error-message'

import { updateDiagnosisRules } from '../../api'
import { useRefreshDiagnosis } from '../../hooks/use-model-diagnosis'
import {
  type DiagnosisRules,
  marginText,
  type ModelDiagnosis,
} from '../../lib/diagnosis'

const schema = z
  .object({
    success_percent: z.number().int().min(1).max(100),
    min_failures: z.number().int().min(1).max(1000),
    recent_requests: z.number().int().min(5).max(100),
    recovered_run: z.number().int().min(1).max(100),
    margin_below_points: z.number().int().min(0).max(50),
    margin_near_points: z.number().int().min(0).max(50),
    customer_errors: z.number().int().min(1).max(100000),
  })
  .refine((rules) => rules.recovered_run <= rules.recent_requests, {
    path: ['recovered_run'],
    message: 'Must not exceed the number of recent requests',
  })

type Verdict = { day: string; recent: string; result: string }

/** The rules every check judges by, and how its two windows combine. */
export function DiagnosisRulesDialog(props: {
  diagnosis: ModelDiagnosis
  onClose: () => void
}) {
  const { t } = useTranslation()
  const refresh = useRefreshDiagnosis()
  const form = useForm<DiagnosisRules>({
    resolver: zodResolver(schema),
    defaultValues: schema.parse(props.diagnosis.rules),
  })
  const save = useMutation({
    mutationFn: async (rules: DiagnosisRules) =>
      requireServerSuccess(await updateDiagnosisRules(rules)).data,
    onSuccess: async (data) => {
      toast.success(t('Rules saved'))
      props.onClose()
      await refresh(data)
    },
  })
  const submit = form.handleSubmit((rules) => save.mutate(rules))
  const numberField = (name: keyof DiagnosisRules, label: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input type='number' min={0} {...safeNumberFieldProps(field)} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
  const verdicts: Verdict[] = [
    { day: t('Failing'), recent: t('Failing'), result: t('Serious') },
    {
      day: t('Fine'),
      recent: t('Failing'),
      result: t('Warning, just started'),
    },
    { day: t('Failing'), recent: t('Fine'), result: t('Recovering') },
    { day: t('Fine'), recent: t('Fine'), result: t('No notice') },
  ]
  const columns: StaticDataTableColumn<Verdict>[] = [
    { id: 'day', header: t('Last 24 hours'), cell: (row) => row.day },
    { id: 'recent', header: t('Latest requests'), cell: (row) => row.recent },
    { id: 'result', header: t('Conclusion'), cell: (row) => row.result },
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={t('How issues are judged')}
      footer={
        <>
          <Button
            variant='outline'
            disabled={save.isPending}
            onClick={() =>
              form.reset(schema.parse(props.diagnosis.default_rules), {
                keepDefaultValues: true,
              })
            }
          >
            {t('Restore defaults')}
          </Button>
          <Button disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form
          className='space-y-6'
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <section className='space-y-4'>
            <h3 className='text-sm font-semibold'>{t('Stability')}</h3>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField('success_percent', t('Success rate under (%)'))}
              {numberField('min_failures', t('At least this many failures'))}
              {numberField('recent_requests', t('Latest requests looked at'))}
              {numberField(
                'recovered_run',
                t('Successes in a row that count as recovering')
              )}
            </div>
            <p className='text-sm'>{t('How the two windows combine')}</p>
            <StaticDataTable
              columns={columns}
              data={verdicts}
              getRowKey={(_row, index) => index}
            />
          </section>
          <section className='space-y-4'>
            <h3 className='text-sm font-semibold'>{t('Margin')}</h3>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'margin_below_points',
                t('Warn when this many points under the floor')
              )}
              {numberField(
                'margin_near_points',
                t('Notice when less than this many points above it')
              )}
            </div>
            <p className='text-muted-foreground text-sm'>
              {t(
                'The floor follows the {{floor}} of the routing settings. A model can have its own.',
                { floor: marginText(props.diagnosis.margin_floor) }
              )}
            </p>
          </section>
          <section className='space-y-4'>
            <h3 className='text-sm font-semibold'>{t('Error texts')}</h3>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'customer_errors',
                t('Same customer error in 24 hours')
              )}
            </div>
          </section>
        </form>
      </Form>
    </Dialog>
  )
}
