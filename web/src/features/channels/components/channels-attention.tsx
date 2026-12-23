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
import { getRouteApi } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

import { CHANNEL_STATUS_ATTENTION } from '../constants'
import { useChannelOverview } from '../hooks/use-channel-overview'
import { useChannels } from './channels-provider'

const route = getRouteApi('/_authenticated/channels/')
const MAX_NAMED_CHANNELS = 3

/** Names the channels that are switched off or low on balance. */
export function ChannelsAttention() {
  const { t } = useTranslation()
  const { sensitiveVisible } = useChannels()
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const channels = useChannelOverview()?.attention ?? []
  const filtered = search.status?.includes(CHANNEL_STATUS_ATTENTION) ?? false
  if (channels.length === 0 && !filtered) return null

  const named = channels.slice(0, MAX_NAMED_CHANNELS).map((channel) => {
    const name = sensitiveVisible ? channel.name : '••••'
    return channel.low_balance
      ? t('{{name}}: low balance', { name })
      : t('{{name}}: auto disabled', { name })
  })
  if (channels.length > MAX_NAMED_CHANNELS) named.push('…')

  return (
    <Alert variant='warning' className='shrink-0 px-4 py-3'>
      <AlertDescription className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <span className='text-foreground font-medium'>
          {t('Channels that need action: {{total}}', {
            total: channels.length,
          })}
        </span>
        <span className='min-w-0 flex-1'>{named.join(' · ')}</span>
        <Button
          variant='link'
          size='inline'
          onClick={() =>
            void navigate({
              search: (previous) => ({
                ...previous,
                page: undefined,
                status: filtered ? undefined : [CHANNEL_STATUS_ATTENTION],
              }),
            })
          }
        >
          {filtered ? t('Show all channels') : t('Show only these channels')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
