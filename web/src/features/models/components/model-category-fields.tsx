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
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Combobox } from '@/components/ui/combobox'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  modelBadgeLabel,
  PRICING_MODEL_BADGES,
} from '@/features/pricing/lib/categories'
import type {
  PricingCategory,
  PricingModelBadge,
} from '@/features/pricing/types'
import { updateSystemOption } from '@/features/system-settings/api'
import { useSystemOptions } from '@/features/system-settings/hooks/use-system-options'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { assignModelCategory } from '../lib/onboarding'
import {
  parsePricingCategories,
  PRESSED_BADGE_CLASSES,
  PRICING_CATEGORIES_OPTION_KEY,
} from '../lib/pricing-categories'

export const NO_CATEGORY = '__none__'

export type ModelCategoryChoice = {
  categoryId: string
  badges: PricingModelBadge[]
}

/** The category picker and badge toggles of one model. */
export function ModelCategoryFields(props: {
  modelName: string
  categories: PricingCategory[]
  value: ModelCategoryChoice
  onChange: (value: ModelCategoryChoice) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Combobox
        options={[
          { value: NO_CATEGORY, label: t('No category') },
          ...props.categories.map((category) => ({
            value: category.id,
            label: category.name,
          })),
        ]}
        value={props.value.categoryId}
        onValueChange={(value) =>
          props.onChange({ ...props.value, categoryId: value ?? NO_CATEGORY })
        }
        aria-label={t('Category')}
        className='w-full'
      />
      <ToggleGroup
        multiple
        variant='outline'
        size='sm'
        spacing={1}
        aria-label={t('Badges for {{name}}', { name: props.modelName })}
        disabled={props.value.categoryId === NO_CATEGORY}
        value={props.value.badges}
        onValueChange={(value) =>
          props.onChange({
            ...props.value,
            badges: PRICING_MODEL_BADGES.filter((badge) =>
              value.includes(badge)
            ),
          })
        }
      >
        {PRICING_MODEL_BADGES.map((badge) => (
          <ToggleGroupItem
            key={badge}
            value={badge}
            className={cn(
              'h-7 px-2 text-xs font-semibold',
              PRESSED_BADGE_CLASSES[badge]
            )}
          >
            <Check
              aria-hidden
              className='hidden size-3 group-aria-pressed/toggle:block'
            />
            {modelBadgeLabel(badge, t)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </>
  )
}

/**
 * Category and badges inside the model drawer. It reads the site option, so
 * render it only for an account that may read system options. The drawer's
 * own save button stores it through the registered save.
 */
export function ModelCategorySection(props: {
  modelName: string
  onRegisterSave: (save: ((modelName: string) => Promise<void>) | null) => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const options = useSystemOptions()
  const categories = parsePricingCategories(
    options.data?.data.find(
      (option) => option.key === PRICING_CATEGORIES_OPTION_KEY
    )?.value
  )
  const owner = categories.find((category) =>
    category.models.includes(props.modelName)
  )
  const saved: ModelCategoryChoice = {
    categoryId: owner?.id ?? NO_CATEGORY,
    badges: owner?.badges?.[props.modelName] ?? [],
  }
  const [draft, setDraft] = useState<ModelCategoryChoice | null>(null)
  const choice = draft ?? saved
  const dirty =
    choice.categoryId !== saved.categoryId ||
    (choice.categoryId !== NO_CATEGORY &&
      choice.badges.join(',') !== saved.badges.join(','))

  const saveRef = useRef(async (_modelName: string) => {})
  saveRef.current = async (modelName: string) => {
    const renamed = modelName !== props.modelName
    if (!dirty && (!renamed || saved.categoryId === NO_CATEGORY)) return
    const chosen = choice.categoryId !== NO_CATEGORY
    let next = assignModelCategory(
      categories,
      modelName,
      chosen ? choice.categoryId : null,
      chosen ? choice.badges : []
    )
    if (renamed && props.modelName) {
      next = assignModelCategory(next, props.modelName, null, [])
    }
    const response = await updateSystemOption({
      key: PRICING_CATEGORIES_OPTION_KEY,
      value: next.length > 0 ? JSON.stringify(next) : '',
    })
    if (!response.success) {
      throw createServerError(response, t('Failed to save categories'))
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['system-options'] }),
      queryClient.invalidateQueries({ queryKey: ['pricing'] }),
    ])
    setDraft(null)
  }
  const { onRegisterSave, onDirtyChange } = props
  const loaded = options.isSuccess
  useEffect(() => {
    if (!loaded) return
    onRegisterSave((modelName) => saveRef.current(modelName))
    return () => onRegisterSave(null)
  }, [loaded, onRegisterSave])
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])

  if (!loaded) return null
  if (categories.length === 0) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('No categories yet. Create one in the Categories tab.')}
      </p>
    )
  }
  return (
    <div className='space-y-3'>
      <ModelCategoryFields
        modelName={props.modelName}
        categories={categories}
        value={choice}
        onChange={setDraft}
      />
      <p className='text-muted-foreground text-sm'>
        {t('Where the model shows on the pricing page.')}
      </p>
    </div>
  )
}
