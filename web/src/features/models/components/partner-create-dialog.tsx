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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { asPercent, parseMargin } from '../lib/partner-pricing'
import type { PartnerPricing } from '../types'

type PartnerCreateDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Groups that can become a partner group. */
  candidates: string[]
  groupNames: string[]
  userCounts: Record<string, number>
  saving: boolean
  onCreate: (group: string, pricing: PartnerPricing) => Promise<unknown>
}

/** Adds a new, independent partner price after the admin confirms it. */
export function PartnerCreateDialog(props: PartnerCreateDialogProps) {
  const { t } = useTranslation()
  const [group, setGroup] = useState<string>()
  const [marginInput, setMarginInput] = useState('28')
  const [channelGroup, setChannelGroup] = useState('default')
  const [pending, setPending] = useState<PartnerPricing>()

  const reset = () => {
    setGroup(undefined)
    setMarginInput('28')
    setChannelGroup('default')
    setPending(undefined)
  }
  const channelItems = props.groupNames
    .filter((name) => name !== group)
    .map((name) => ({ value: name, label: name }))
  const groupItems = props.candidates.map((name) => ({
    value: name,
    label: name,
  }))

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={(next) => {
          if (!next) reset()
          props.onOpenChange(next)
        }}
        title={t('New partner price')}
        description={t(
          'The group must exist with a group ratio. Its users are charged this price as soon as it is created.'
        )}
        footer={
          <Button
            disabled={!group || props.saving}
            onClick={() => {
              const margin = parseMargin(marginInput)
              if (margin === undefined) {
                toast.error(t('Enter a margin from 0% to 90%'))
                return
              }
              if (!channelGroup || channelGroup === group) {
                toast.error(t('Choose another group whose channels it uses'))
                return
              }
              setPending({ margin, channel_group: channelGroup })
            }}
          >
            {t('Create')}
          </Button>
        }
      >
        <div className='flex flex-col gap-4'>
          <label className='flex flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>{t('Partner group')}</span>
            <Select
              value={group}
              items={groupItems}
              onValueChange={(value) => {
                if (value) setGroup(value)
              }}
            >
              <SelectTrigger className='w-full'>
                <SelectValue placeholder={t('Choose a group')} />
              </SelectTrigger>
              <SelectContent>
                {groupItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className='flex flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>
              {t('Minimum margin (%)')}
            </span>
            <Input
              inputMode='decimal'
              value={marginInput}
              onChange={(event) => setMarginInput(event.target.value)}
            />
          </label>
          <label className='flex flex-col gap-1 text-sm'>
            <span className='text-muted-foreground'>
              {t('Uses the channels of')}
            </span>
            <Select
              value={channelGroup}
              items={channelItems}
              onValueChange={(value) => {
                if (value) setChannelGroup(value)
              }}
            >
              <SelectTrigger className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {channelItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
      </Dialog>

      <ConfirmDialog
        open={pending !== undefined}
        onOpenChange={(next) => {
          if (!next) setPending(undefined)
        }}
        title={t('Create the partner price for {{group}}?', { group })}
        desc={t(
          'Its {{count}} users are charged each model’s supply price / (1 − {{margin}}%) at once, using the channels of {{channel}}. Each price is then kept, and only rises if a cost rise takes it under {{margin}}%.',
          {
            count: group ? (props.userCounts[group] ?? 0) : 0,
            margin: pending ? asPercent(pending.margin) : '',
            channel: pending?.channel_group,
          }
        )}
        confirmText={t('Confirm and create')}
        isLoading={props.saving}
        handleConfirm={() => {
          if (!group || !pending) return
          props
            .onCreate(group, pending)
            .then(reset)
            .catch(() => setPending(undefined))
        }}
      />
    </>
  )
}
