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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'
import { useModelPricing } from '@/features/model-pricing/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getPartnerPricing, setPartnerPricing } from '../api'
import { modelsQueryKeys } from '../lib'
import { asPercent } from '../lib/partner-pricing'
import type { PartnerPricing, PartnerPricingReport } from '../types'
import { PartnerCreateDialog } from './partner-create-dialog'
import { PartnerPlanEditor } from './partner-plan-editor'

/** The groups a margin is never put on: the site's own price groups. */
const SITE_GROUPS = new Set(['default', 'vip', 'auto'])

/**
 * Prices for large customers at a gross margin over each model's supply
 * price, one independent price per customer group. Each customer shows as a
 * card; opening one edits its model prices as a draft that is saved only
 * after confirming. Groups not listed keep their usual prices. Admin only:
 * it shows supply prices.
 */
export function PartnerPricingSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  useSystemConfigStore((s) => s.config.currency)
  const report = useQuery({
    queryKey: modelsQueryKeys.partnerPricing(),
    queryFn: async () => requireServerSuccess(await getPartnerPricing()).data,
  })
  const pricing = useModelPricing()
  const [open, setOpen] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const [creating, setCreating] = useState(false)

  const save = useMutation({
    mutationFn: async (args: {
      group: string
      pricing: PartnerPricing | null
      previous: PartnerPricing | null
    }) =>
      requireServerSuccess(
        await setPartnerPricing(args.group, args.pricing, args.previous)
      ).data,
    onSuccess: (next: PartnerPricingReport | undefined) => {
      queryClient.setQueryData(modelsQueryKeys.partnerPricing(), next)
      toast.success(t('Saved successfully'))
    },
    onError: (error: Error) => {
      toast.error(error.message)
      void queryClient.invalidateQueries({
        queryKey: modelsQueryKeys.partnerPricing(),
      })
    },
  })

  if (report.isError || pricing.isError) return <ErrorState />
  if (!report.data || !pricing.data) return <LoadingState />

  const data = report.data
  const groups = data.groups ?? {}
  const partnerNames = Object.keys(groups).sort()
  const openGroup = open && groups[open] ? open : undefined
  const candidates = data.group_names.filter(
    (name) => !SITE_GROUPS.has(name) && !groups[name]
  )
  const users = (group: string) => data.user_counts?.[group] ?? 0

  return (
    <div className='flex h-full min-h-0 flex-col gap-4 overflow-auto'>
      <TitledCard
        className='shrink-0'
        title={t('Partner prices')}
        description={t(
          'Each partner group has its own prices, using the channels of the group it shares. A model is priced once at its supply price / (1 − minimum margin) and keeps that price when the supply price drops; if a cost rise takes it under the minimum margin, it is raised to the minimum margin at once. Open a partner to change its prices; changes are saved only after you confirm them. Groups not listed here keep their usual prices and channels.'
        )}
        action={
          <Button
            disabled={candidates.length === 0}
            onClick={() => setCreating(true)}
          >
            {t('New partner price')}
          </Button>
        }
      >
        {partnerNames.length === 0 ? (
          <EmptyState
            title={t('No partner group yet')}
            description={t(
              'Create the customer’s group with a group ratio first, move the customer into it, then add it here.'
            )}
          />
        ) : (
          <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
            {partnerNames.map((name) => {
              const plan = groups[name]
              const isOpen = name === openGroup
              return (
                <Button
                  key={name}
                  variant='outline'
                  aria-expanded={isOpen}
                  disabled={dirty && !isOpen}
                  className={cn(
                    'h-auto flex-col items-start gap-1 p-4 text-start whitespace-normal',
                    isOpen && 'border-primary ring-primary/30 ring-2'
                  )}
                  onClick={() => setOpen(isOpen ? undefined : name)}
                >
                  <span className='flex w-full items-center justify-between gap-2'>
                    <span className='truncate text-base font-semibold'>
                      {name}
                    </span>
                    <span className='text-muted-foreground text-xs font-normal'>
                      {t('{{count}} users', { count: users(name) })}
                    </span>
                  </span>
                  <span className='text-sm font-normal'>
                    {t('Minimum margin')} {asPercent(plan.margin)}% ·{' '}
                    {t('Channels')} {plan.channel_group}
                  </span>
                  <span className='text-muted-foreground text-xs font-normal'>
                    {t(
                      '{{priced}} models priced · {{standard}} at the standard price',
                      {
                        priced: Object.keys(plan.prices ?? {}).length,
                        standard: plan.standard_models?.length ?? 0,
                      }
                    )}
                  </span>
                </Button>
              )
            })}
          </div>
        )}
        {dirty && (
          <p className='text-muted-foreground mt-3 text-sm'>
            {t('Save or discard the changes before opening another partner.')}
          </p>
        )}
      </TitledCard>

      {openGroup && (
        <TitledCard
          className='shrink-0'
          title={openGroup}
          description={t('{{count}} users are charged this price.', {
            count: users(openGroup),
          })}
        >
          <PartnerPlanEditor
            key={openGroup}
            group={openGroup}
            saved={groups[openGroup]}
            report={data}
            entries={pricing.data.entries}
            saving={save.isPending}
            onDirtyChange={setDirty}
            onSave={(next) =>
              save
                .mutateAsync({
                  group: openGroup,
                  pricing: next,
                  previous: groups[openGroup],
                })
                .then(() => {
                  if (next === null) {
                    setOpen(undefined)
                    setDirty(false)
                  }
                })
            }
          />
        </TitledCard>
      )}

      <PartnerCreateDialog
        open={creating}
        onOpenChange={setCreating}
        candidates={candidates}
        groupNames={data.group_names}
        userCounts={data.user_counts ?? {}}
        saving={save.isPending}
        onCreate={(group, next) =>
          save
            .mutateAsync({ group, pricing: next, previous: null })
            .then(() => {
              setCreating(false)
              setOpen(group)
            })
        }
      />
    </div>
  )
}
