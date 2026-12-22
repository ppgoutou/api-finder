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

import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { BatchOperation, MarginBasis } from '../../lib/onboarding-markup'

/** A batch operation: an adjustment, or a target gross margin. */
export type MarkupBatchOperation = BatchOperation | 'margin'

/**
 * Sets the price adjustment of the selected or of all tiers at once: a fixed
 * amount or a percentage of the group-ratio price, up or down, or whatever
 * reaches a target gross margin. With several supplier lines the margin is
 * reached on the dearest line by default, or on the price basis line. It only
 * fills the table's inputs; the table saves them.
 */
export function OnboardingMarkupBatch(props: {
  symbol: string
  /** The price unit after the slash, such as second or image. */
  unit: string
  selectedCount: number
  /** Whether some tier has several supplier lines to pick a margin basis. */
  showMarginBasis: boolean
  onApply: (
    operation: MarkupBatchOperation,
    value: number,
    onlySelected: boolean,
    basis: MarginBasis
  ) => void
  onClear: (onlySelected: boolean) => void
}) {
  const { t } = useTranslation()
  const [operation, setOperation] = useState<MarkupBatchOperation>('margin')
  const [basis, setBasis] = useState<MarginBasis>('floor')
  const [text, setText] = useState('')
  const margin = operation === 'margin'
  const percent = margin || operation.endsWith('_percent')
  const value = Number(text.trim())
  const valid =
    text.trim() !== '' &&
    Number.isFinite(value) &&
    value > 0 &&
    !((operation === 'subtract_percent' || margin) && value >= 100)
  const hasSelection = props.selectedCount > 0
  const operations: { value: MarkupBatchOperation; label: string }[] = [
    { value: 'add', label: t('+ Amount') },
    { value: 'subtract', label: t('− Amount') },
    { value: 'add_percent', label: t('+ Percent') },
    { value: 'subtract_percent', label: t('− Percent') },
    { value: 'margin', label: t('Target margin') },
  ]

  const bases: { value: MarginBasis; label: string }[] = [
    { value: 'floor', label: t('Floor on every line') },
    { value: 'price_basis', label: t('Price basis line') },
  ]

  return (
    <div className='flex flex-wrap items-center gap-2 font-normal'>
      <Select
        value={operation}
        items={operations}
        onValueChange={(value) => {
          if (value) setOperation(value)
        }}
      >
        <SelectTrigger
          size='sm'
          className='bg-background w-32'
          aria-label={t('Batch adjustment type')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {operations.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {margin && props.showMarginBasis && (
        <Select
          value={basis}
          items={bases}
          onValueChange={(value) => {
            if (value) setBasis(value)
          }}
        >
          <SelectTrigger
            size='sm'
            className='bg-background w-40'
            aria-label={t('Margin basis')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bases.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <InputGroup className='bg-background h-7 w-28'>
        {!percent && (
          <InputGroupAddon>
            <InputGroupText>{props.symbol}</InputGroupText>
          </InputGroupAddon>
        )}
        <InputGroupInput
          inputMode='decimal'
          aria-label={t('Batch adjustment value')}
          aria-invalid={text.trim() !== '' && !valid}
          placeholder='0'
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <InputGroupAddon align='inline-end'>
          <InputGroupText>{percent ? '%' : `/${props.unit}`}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <Button
        size='sm'
        variant='outline'
        disabled={!valid}
        onClick={() => props.onApply(operation, value, hasSelection, basis)}
      >
        {hasSelection
          ? t('Apply to selected ({{count}})', { count: props.selectedCount })
          : t('Apply to all')}
      </Button>
      <Button
        size='sm'
        variant='ghost'
        onClick={() => props.onClear(hasSelection)}
      >
        {hasSelection ? t('Clear selected') : t('Clear all')}
      </Button>
    </div>
  )
}
