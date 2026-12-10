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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PricingSidebar } from '../components/pricing-sidebar'
import {
  PricingToolbar,
  type PricingToolbarProps,
} from '../components/pricing-toolbar'
import type { PricingModel } from '../types'

function toolbarProps(): PricingToolbarProps {
  return {
    filteredCount: 2,
    totalCount: 2,
    sortBy: 'name',
    tokenUnit: 'M',
    showRechargePrice: false,
    showRechargeToggle: true,
    showTokenUnitToggle: true,
    viewMode: 'card',
    quotaTypeFilter: 'all',
    modelType: 'video',
    activeCategory: 'all',
    onSortChange: vi.fn(),
    onTokenUnitChange: vi.fn(),
    onRechargePriceChange: vi.fn(),
    onViewModeChange: vi.fn(),
    onQuotaTypeChange: vi.fn(),
    onCategorySelect: vi.fn(),
    categories: [],
    models: [],
    hasActiveFilters: false,
    activeFilterCount: 0,
    onClearFilters: vi.fn(),
  }
}

describe('pricing controls', () => {
  it('counts video models per video and per second and updates when the catalog changes', () => {
    const props = toolbarProps()
    const base: PricingModel = {
      id: 1,
      model_name: 'per-video-model',
      vendor_name: 'Vendor A',
      quota_type: 0,
      model_ratio: 1,
      completion_ratio: 1,
      enable_groups: ['default'],
      supported_endpoint_types: ['openai'],
      billing_usage_schema: { videos: { type: 'number', unit: 'count' } },
    }
    const models: PricingModel[] = [
      base,
      {
        ...base,
        id: 2,
        model_name: 'per-second-model',
        billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
      },
      {
        ...base,
        id: 3,
        model_name: 'per-second-model-2',
        billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
      },
    ]
    const { rerender } = render(<PricingSidebar {...props} models={models} />)

    expect(
      screen.getByRole('button', { name: /^Per video\s*1$/ })
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: /^Per second billing\s*2$/ })
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /Model Type/ })).toBeNull()

    // A type no listed model has is left out.
    rerender(<PricingSidebar {...props} models={models.slice(0, 2)} />)
    expect(
      screen.getByRole('button', { name: /^Per second billing\s*1$/ })
    ).toBeVisible()
    rerender(
      <PricingSidebar {...props} quotaTypeFilter='task' models={[models[0]]} />
    )
    // ...unless it is the active filter, so it can still be switched off.
    expect(
      screen.getByRole('button', { name: /^Per second billing\s*0$/ })
    ).toBeVisible()
  })

  it('hides the pricing type when every listed model is billed the same way', () => {
    const image: PricingModel = {
      id: 1,
      model_name: 'image-model',
      quota_type: 1,
      model_ratio: 1,
      completion_ratio: 1,
      enable_groups: ['default'],
      supported_endpoint_types: ['image-generation'],
    }
    render(
      <PricingSidebar
        {...toolbarProps()}
        modelType='image'
        models={[image, { ...image, id: 2, model_name: 'image-model-2' }]}
      />
    )

    expect(screen.queryByRole('button', { name: 'Pricing Type' })).toBeNull()
  })

  it('changes the token unit and keeps the selected unit pressed when clicked again', async () => {
    const props = toolbarProps()
    const user = userEvent.setup()
    const { rerender } = render(<PricingToolbar {...props} />)
    await user.click(screen.getByRole('button', { name: '/1K' }))
    expect(props.onTokenUnitChange).toHaveBeenCalledWith('K')
    rerender(<PricingToolbar {...props} tokenUnit='K' />)
    const selected = screen.getByRole('button', { name: '/1K' })
    expect(selected).toHaveAttribute('aria-pressed', 'true')
    await user.click(selected)
    expect(selected).toHaveAttribute('aria-pressed', 'true')
    expect(props.onTokenUnitChange).toHaveBeenCalledTimes(1)
  })

  it('changes the recharge display mode with an accessible selected state', async () => {
    const props = toolbarProps()
    const user = userEvent.setup()
    const { rerender } = render(<PricingToolbar {...props} />)
    await user.click(screen.getByRole('button', { name: 'Recharge' }))
    expect(props.onRechargePriceChange).toHaveBeenCalledWith(true)
    rerender(<PricingToolbar {...props} showRechargePrice />)
    expect(screen.getByRole('button', { name: 'Recharge' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Standard' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('switches to table view with the keyboard and exposes the selected view', async () => {
    const props = toolbarProps()
    const user = userEvent.setup()
    const { rerender } = render(<PricingToolbar {...props} />)
    const tableButton = screen.getByRole('button', { name: 'Table view' })
    tableButton.focus()
    await user.keyboard('{Enter}')
    expect(props.onViewModeChange).toHaveBeenCalledWith('table')
    rerender(<PricingToolbar {...props} viewMode='table' />)
    expect(tableButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Card view' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('selects price sorting from the shared dropdown', async () => {
    const props = toolbarProps()
    const user = userEvent.setup()
    render(<PricingToolbar {...props} />)
    await user.click(screen.getByRole('button', { name: 'Name' }))
    await user.click(
      screen.getByRole('menuitem', { name: 'Price: Low to High' })
    )
    expect(props.onSortChange).toHaveBeenCalledWith('price-low')
  })

  it('opens mobile filters from the left, selects a pricing type, and restores focus on close', async () => {
    const models: PricingModel[] = [
        {
          id: 1,
          model_name: 'per-video-model',
          quota_type: 0,
          model_ratio: 1,
          completion_ratio: 1,
          enable_groups: ['default'],
          supported_endpoint_types: ['openai'],
          billing_usage_schema: {
            videos: { type: 'number', unit: 'count' },
          },
        },
        {
          id: 2,
          model_name: 'per-second-model',
          quota_type: 0,
          model_ratio: 1,
          completion_ratio: 1,
          enable_groups: ['default'],
          supported_endpoint_types: ['openai'],
          billing_usage_schema: {
            seconds: { type: 'number', unit: 'second' },
          },
        },
    ]
    const props = { ...toolbarProps(), models }
    const user = userEvent.setup()
    const { rerender } = render(<PricingToolbar {...props} />)
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    const dialog = await screen.findByRole('dialog', { name: 'Filter' })
    expect(dialog).toHaveAttribute('data-side', 'left')
    expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: /Per video/ }))
    expect(props.onQuotaTypeChange).toHaveBeenCalledWith('request')
    rerender(
      <PricingToolbar
        {...props}
        quotaTypeFilter='request'
        hasActiveFilters
        activeFilterCount={1}
      />
    )
    expect(
      within(dialog).getByRole('button', { name: /Per video/ })
    ).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))
    expect(props.onClearFilters).toHaveBeenCalledOnce()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: /Filter/ })).toHaveFocus()
  })
  it('lists the series with visible model counts and jumps to one when clicked', async () => {
    const user = userEvent.setup()
    const props = toolbarProps()
    const base: PricingModel = {
      id: 1,
      model_name: 'seedance-2.0',
      quota_type: 0,
      model_ratio: 1,
      completion_ratio: 1,
      enable_groups: ['default'],
    }
    const models = [
      base,
      { ...base, id: 2, model_name: 'sd-2.0-line-1' },
      { ...base, id: 3, model_name: 'wan3.0' },
    ]
    render(
      <PricingSidebar
        {...props}
        models={models}
        categories={[
          {
            id: 'sd20',
            name: 'Seedance 2.0',
            models: ['seedance-2.0', 'sd-2.0-line-1', 'hidden-model'],
          },
          { id: 'empty', name: 'Empty', models: ['hidden-model'] },
        ]}
      />
    )

    expect(screen.getByRole('button', { name: /^All\s*3$/ })).toHaveAttribute(
      'aria-current',
      'location'
    )
    expect(screen.queryByRole('button', { name: /^Empty/ })).toBeNull()
    expect(
      screen.getByRole('button', { name: /^Other models\s*1$/ })
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: /^Seedance 2.0\s*2$/ }))
    expect(props.onCategorySelect).toHaveBeenCalledWith('sd20')
  })

  it('hides the series list when no category is configured', () => {
    render(<PricingSidebar {...toolbarProps()} />)

    expect(screen.queryByRole('navigation', { name: 'Series' })).toBeNull()
  })
})
