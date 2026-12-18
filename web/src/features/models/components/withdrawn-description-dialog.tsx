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

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { requireServerSuccess } from '@/lib/server-error-message'

import { saveWithdrawnDescription, suggestWithdrawnDescription } from '../api'

/**
 * After a sync withdrew options of a model: its description, rewritten for
 * what is still sold when the description LLM is set up, for the admin to
 * check, edit and save. Nothing is saved before that.
 */
export function WithdrawnDescriptionDialog(props: {
  modelName: string
  /** The options that are no longer sold, as shown to the admin. */
  withdrawn: string[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const suggestion = useQuery({
    queryKey: ['withdrawn-description', props.modelName, props.withdrawn],
    queryFn: async () =>
      requireServerSuccess(await suggestWithdrawnDescription(props.modelName))
        .data,
    staleTime: Infinity,
    retry: false,
  })
  // The admin's edit; until then the suggestion, or the current text.
  const [edited, setEdited] = useState<string>()
  const text =
    edited ??
    (suggestion.data?.suggestion || suggestion.data?.description || '')
  const save = useMutation({
    mutationFn: async () =>
      requireServerSuccess(
        await saveWithdrawnDescription({
          model_name: props.modelName,
          description: text,
        })
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pricing'] }),
        queryClient.invalidateQueries({ queryKey: ['models'] }),
      ])
      toast.success(t('Description saved'))
      props.onClose()
    },
  })
  const rewritten = Boolean(suggestion.data?.suggestion)

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Update the description')}
      description={t(
        '{{model}} no longer sells: {{options}}. The model card and requests already follow; check that the description does too.',
        { model: props.modelName, options: props.withdrawn.join(', ') }
      )}
      contentClassName='sm:max-w-3xl'
      footer={
        <>
          <Button
            variant='outline'
            disabled={save.isPending}
            onClick={props.onClose}
          >
            {t('Keep the current description')}
          </Button>
          <Button
            disabled={
              suggestion.isPending || save.isPending || text.trim() === ''
            }
            onClick={() => save.mutate()}
          >
            {save.isPending ? t('Saving...') : t('Save description')}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        {suggestion.isPending ? (
          <p className='text-muted-foreground text-sm'>
            {t('Rewriting the description...')}
          </p>
        ) : (
          <>
            <p className='text-muted-foreground text-sm'>
              {rewritten
                ? t(
                    'This is a rewritten version for every language. Check it and edit it before saving.'
                  )
                : t(
                    'No rewrite was produced, so this is the current description. Remove the withdrawn options by hand.'
                  )}
            </p>
            <Textarea
              rows={14}
              aria-label={t('Description')}
              value={text}
              onChange={(event) => setEdited(event.target.value)}
            />
          </>
        )}
      </div>
    </Dialog>
  )
}
