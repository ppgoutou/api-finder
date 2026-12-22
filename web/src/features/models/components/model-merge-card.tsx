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
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'
import { invalidateModelPricing } from '@/features/model-pricing/api'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import { getModelMerges, splitModel } from '../api'
import { modelsQueryKeys } from '../lib'

/** Model names as links to their detail pages. */
export function ModelLinks(props: { names: string[] }) {
  return (
    <span className='flex flex-wrap gap-x-3 gap-y-1'>
      {props.names.map((name) => (
        <Link
          key={name}
          to='/models/detail/$modelName'
          params={{ modelName: name }}
          className='text-primary font-mono text-sm break-all hover:underline'
        >
          {name}
        </Link>
      ))}
    </span>
  )
}

/**
 * On a merged model: the old names it took over, with the way to split it
 * again. On an old name: the merged model it now belongs to. Nothing for a
 * model no merge touched.
 */
export function ModelMergeCard(props: { modelName: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const merges = useQuery({
    queryKey: modelsQueryKeys.merges(),
    queryFn: async () => requireServerSuccess(await getModelMerges()).data,
  })
  const split = useMutation({
    mutationFn: async () => {
      const response = await splitModel(props.modelName)
      if (!response.success) {
        throw createServerError(response, t('Failed to split the model'))
      }
      return response
    },
    onSuccess: async () => {
      await invalidateModelPricing(client)
      await client.invalidateQueries({ queryKey: ['channels'] })
      toast.success(t('The old names are listed again'))
      setConfirming(false)
      void navigate({ to: '/models/$section', params: { section: 'metadata' } })
    },
  })

  const record = merges.data?.[props.modelName]
  if (record) {
    return (
      <TitledCard
        title={t('Merged model')}
        action={
          <Button
            size='sm'
            variant='outline'
            onClick={() => setConfirming(true)}
          >
            {t('Split')}
          </Button>
        }
      >
        <dl className='space-y-3 text-sm'>
          <div>
            <dt className='text-muted-foreground text-xs'>{t('Old names')}</dt>
            <dd className='mt-1'>
              <ModelLinks names={record.sources} />
            </dd>
          </div>
          <div className='text-muted-foreground text-xs'>
            {t(
              'The old names stay callable at their own prices. Customers who call them are not moved to this name.'
            )}
          </div>
        </dl>
        <ConfirmDialog
          open={confirming}
          onOpenChange={(open) => {
            if (!split.isPending) setConfirming(open)
          }}
          title={t('Split this model?')}
          desc={t(
            '{{name}} leaves the supplier lines the merge added it to, and the old names are listed in the model square again. Customers calling {{name}} will get an error.',
            { name: props.modelName }
          )}
          confirmText={t('Split')}
          destructive
          isLoading={split.isPending}
          handleConfirm={() => split.mutate()}
        />
      </TitledCard>
    )
  }

  const parents = Object.entries(merges.data ?? {})
    .filter(([, merge]) => merge.sources.includes(props.modelName))
    .map(([name]) => name)
  if (parents.length === 0) return null
  return (
    <TitledCard title={t('Merged into')}>
      <ModelLinks names={parents} />
    </TitledCard>
  )
}
