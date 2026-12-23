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
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TitledCard } from '@/components/ui/titled-card'
import { getChannels } from '@/features/channels/api'
import { useChannelOverview } from '@/features/channels/hooks/use-channel-overview'
import { channelsQueryKeys, formatUpstreamBalance } from '@/features/channels/lib'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { checkBalanceAlerts } from './balance-alert-api'
import { BalanceMonitorDialog } from './balance-monitor-dialog'
import type { FeishuAlertsFormValues } from './feishu-alerts-section'

/** Watched channels, their latest balance, and what happens when it is low. */
export function BalanceMonitorsCard(props: {
  form: UseFormReturn<FeishuAlertsFormValues>
}) {
  const { t } = useTranslation()
  const monitors = useFieldArray({
    control: props.form.control,
    name: 'balance_alert_setting.monitors',
  })
  // The row being edited, 'new' while adding one.
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const overview = useChannelOverview()
  const channelsQuery = useQuery({
    queryKey: [...channelsQueryKeys.lists(), 'balance-monitors'],
    queryFn: async () =>
      requireServerSuccess(await getChannels({ p: 1, page_size: 100 })).data,
  })
  const channels = channelsQuery.data?.items ?? []
  const check = useMutation({
    mutationFn: checkBalanceAlerts,
    onError: (error) => handleServerError(error),
  })
  const monitorsChanged = Boolean(
    props.form.formState.dirtyFields.balance_alert_setting?.monitors
  )

  return (
    <TitledCard
      title={t('Upstream balance')}
      description={t(
        'For each channel, when to alert and when to stop using it.'
      )}
      disableHoverEffect
    >
      <div className='space-y-4'>
        {monitors.fields.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {t('No channels are watched yet.')}
          </p>
        ) : (
          <div className='overflow-x-auto'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Channel')}</TableHead>
                  <TableHead>{t('Current balance')}</TableHead>
                  <TableHead>{t('Alert')}</TableHead>
                  <TableHead>{t('Pause line')}</TableHead>
                  <TableHead className='text-right'>{t('Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {monitors.fields.map((monitor, index) => {
                  const checked = check.data?.find(
                    (item) => item.channel_id === monitor.channel_id
                  )
                  const balance =
                    checked?.balance ??
                    overview?.balances?.find(
                      (item) => item.channel_id === monitor.channel_id
                    )?.balance
                  const name =
                    checked?.channel_name ||
                    channels.find((item) => item.id === monitor.channel_id)
                      ?.name
                  const idText = t('Channel {{id}}', { id: monitor.channel_id })
                  return (
                    <TableRow key={monitor.id}>
                      <TableCell>
                        <div className='font-medium'>{name || idText}</div>
                        {name && (
                          <div className='text-muted-foreground text-xs'>
                            {idText}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        <div
                          className={cn(
                            'tabular-nums',
                            balance !== undefined &&
                              balance < monitor.threshold &&
                              'text-destructive'
                          )}
                        >
                          {balance === undefined
                            ? t('Not checked yet')
                            : formatUpstreamBalance(balance, monitor.unit)}
                        </div>
                        {checked?.error && (
                          <div className='text-destructive max-w-80 text-xs wrap-anywhere'>
                            {checked.error}
                            {checked.raw && (
                              <pre className='bg-muted text-muted-foreground mt-1 rounded-md p-2 break-all whitespace-pre-wrap'>
                                {checked.raw}
                              </pre>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className='tabular-nums'>
                        {t('Below {{amount}}', {
                          amount: formatUpstreamBalance(
                            monitor.threshold,
                            monitor.unit
                          ),
                        })}
                      </TableCell>
                      <TableCell className='tabular-nums'>
                        {monitor.pause_below > 0
                          ? t('Below {{amount}}', {
                              amount: formatUpstreamBalance(
                                monitor.pause_below,
                                monitor.unit
                              ),
                            })
                          : t('Never pauses')}
                      </TableCell>
                      <TableCell className='text-right'>
                        <Button
                          type='button'
                          size='sm'
                          variant='ghost'
                          aria-label={`${t('Edit')} ${name || idText}`}
                          onClick={() => setEditing(index)}
                        >
                          {t('Edit')}
                        </Button>
                        <Button
                          type='button'
                          size='sm'
                          variant='ghost'
                          aria-label={`${t('Remove')} ${name || idText}`}
                          onClick={() => monitors.remove(index)}
                        >
                          {t('Remove')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            onClick={() => setEditing('new')}
          >
            <Plus aria-hidden='true' data-icon='inline-start' />
            {t('Add channel')}
          </Button>
          <Button
            type='button'
            variant='outline'
            disabled={check.isPending || monitorsChanged}
            onClick={() => check.mutate()}
          >
            {t('Check balances now')}
          </Button>
          {monitorsChanged && (
            <span className='text-muted-foreground text-xs'>
              {t('Save the changes first.')}
            </span>
          )}
        </div>
      </div>

      {editing !== null && (
        <BalanceMonitorDialog
          monitor={
            editing === 'new'
              ? undefined
              : props.form.getValues(
                  `balance_alert_setting.monitors.${editing}`
                )
          }
          channels={channels}
          onClose={() => setEditing(null)}
          onSubmit={(monitor) => {
            if (editing === 'new') monitors.append(monitor)
            else monitors.update(editing, monitor)
            setEditing(null)
          }}
        />
      )}
    </TitledCard>
  )
}
