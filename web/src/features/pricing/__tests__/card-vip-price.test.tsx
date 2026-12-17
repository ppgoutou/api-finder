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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { ModelCard } from '../components/model-card'
import { getCardVipRatios, type VipPriceContext } from '../lib/vip-price'
import type { PricingModel } from '../types'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; className?: string; children: ReactNode }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}))

function videoModel(overrides: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 1,
    model_name: 'seedance-2.0',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    billing_mode: 'tiered_expr',
    billing_expr:
      'u("resolution") == "480p" ? tier("480p", u("seconds") * 0.04) : tier("720p", u("seconds") * 0.09)',
    billing_usage_schema: {
      resolution: { enum: ['480p', '720p'] },
      seconds: { type: 'number', unit: 'second' },
    },
    enable_groups: ['default', 'vip'],
    group_ratio: { default: 1 },
    ...overrides,
  }
}

const visitorVip: VipPriceContext = {
  pairs: [
    { baseGroup: 'default', vipGroup: 'vip', baseRatio: 1, vipRatio: 0.9 },
  ],
  viewerVipGroup: 'vip',
  isVip: false,
}

const mainPair = {
  baseGroup: 'default',
  vipGroup: 'vip',
  baseRatio: 1.3,
  vipRatio: 1.2,
}
const overseasPair = {
  baseGroup: 'overseas',
  vipGroup: 'vip-overseas',
  baseRatio: 1.5,
  vipRatio: 1.35,
}

beforeEach(() => {
  usePricingPreferencesStore.setState({
    vipPriceView: null,
    vipSwitchOrigin: null,
  })
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'USD' },
  })
})
afterEach(() => {
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
})

describe('card VIP price', () => {
  it('shows a standard user standard prices, the VIP price beside them and a VIP switch', () => {
    render(
      <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
    )

    expect(screen.getAllByText('$0.04').length).toBeGreaterThan(0)
    // The VIP price of the headline option sits beside it, without a saving.
    expect(screen.getByText('$0.036')).toBeInTheDocument()
    expect(screen.queryByText('Save 10%')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Price view' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Standard' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'VIP' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('lists only the higher resolutions under the headline 480p price', () => {
    render(
      <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
    )

    const list = screen.getByLabelText('Video billing (per second)')
    expect(
      within(list)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(['720p'])
    expect(screen.getAllByText('$0.04')).toHaveLength(1)
    expect(screen.getByText(/s from.*480p/)).toBeInTheDocument()
  })

  it('switches a standard user to VIP prices with three decimals when VIP is pressed', async () => {
    const user = userEvent.setup()
    render(
      <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
    )

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getAllByText('$0.036').length).toBeGreaterThan(0)
    expect(screen.getByText('$0.081')).toBeInTheDocument()
    expect(screen.getByText('Save 10%')).toBeInTheDocument()
    // The headline keeps its price size and face in VIP violet.
    expect(screen.getAllByText('$0.036')[0].parentElement).toHaveClass(
      'font-price',
      'text-price',
      'text-vip'
    )
    expect(screen.getByRole('button', { name: 'VIP' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('strikes through the standard price with the VIP price decimals', async () => {
    const user = userEvent.setup()
    render(
      <ModelCard
        model={videoModel()}
        vip={{
          ...visitorVip,
          pairs: [{ ...mainPair, baseRatio: 1.115, vipRatio: 1.025 }],
        }}
        onClick={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    // 0.04 × 1.115 struck as $0.045 beside $0.041, never as $0.04, which
    // would look cheaper than the VIP price.
    expect(screen.getByText('$0.045').tagName).toBe('S')
    expect(screen.getAllByText('$0.041').length).toBeGreaterThan(0)
  })

  it('keeps VIP prices when the VIP segment in use is pressed again', async () => {
    const user = userEvent.setup()
    render(
      <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
    )

    await user.click(screen.getByRole('button', { name: 'VIP' }))
    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getByRole('button', { name: 'VIP' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(usePricingPreferencesStore.getState().vipPriceView).toBe('vip')
  })

  it('turns the saving into the way to join VIP for a standard user', async () => {
    const user = userEvent.setup()
    render(
      <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
    )

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    const join = screen.getByRole('link', {
      name: /Join VIP to get this price/,
    })
    expect(join).toHaveAttribute('href', '/vip')
    expect(join).toHaveTextContent('Save 10%')
  })

  it('shows a VIP user the saving with no way to join', () => {
    render(
      <ModelCard
        model={videoModel()}
        vip={{ ...visitorVip, isVip: true }}
        onClick={vi.fn()}
      />
    )

    expect(screen.getByText('Save 10%')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /Join VIP to get this price/ })
    ).not.toBeInTheDocument()
  })

  it('always shows a VIP user VIP prices, with no switch to standard prices', () => {
    // Even a standard view chosen before upgrading does not apply.
    usePricingPreferencesStore.setState({ vipPriceView: 'standard' })
    render(
      <ModelCard
        model={videoModel({ group_ratio: { default: 1, vip: 0.9 } })}
        vip={{ ...visitorVip, isVip: true }}
        onClick={vi.fn()}
      />
    )
    expect(screen.getAllByText('$0.036').length).toBeGreaterThan(0)
    expect(
      screen.queryByRole('button', { name: 'Standard' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'VIP' })
    ).not.toBeInTheDocument()
  })

  it('switches the pressed card at once and every other card shortly after', async () => {
    const user = userEvent.setup()
    render(
      <>
        <ModelCard model={videoModel()} vip={visitorVip} onClick={vi.fn()} />
        <ModelCard
          model={videoModel({ id: 2, model_name: 'seedance-lite' })}
          vip={visitorVip}
          onClick={vi.fn()}
        />
      </>
    )

    await user.click(screen.getAllByRole('button', { name: 'VIP' })[0])
    const pressed = () =>
      screen
        .getAllByRole('button', { name: 'VIP' })
        .map((button) => button.getAttribute('aria-pressed'))

    expect(usePricingPreferencesStore.getState().vipPriceView).toBe('vip')
    expect(pressed()[0]).toBe('true')
    await waitFor(() => expect(pressed()).toEqual(['true', 'true']))
  })

  it('switches a per-request model to its VIP price', async () => {
    const user = userEvent.setup()
    render(
      <ModelCard
        model={videoModel({
          quota_type: 1,
          model_price: 0.05,
          billing_mode: undefined,
          billing_expr: undefined,
          billing_usage_schema: undefined,
        })}
        vip={visitorVip}
        onClick={vi.fn()}
      />
    )
    expect(screen.queryByText('$0.045')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getByText('$0.045')).toBeInTheDocument()
  })

  it('leaves the card without a switch when there is no VIP pricing', () => {
    render(<ModelCard model={videoModel()} onClick={vi.fn()} />)

    expect(
      screen.queryByRole('group', { name: 'Price view' })
    ).not.toBeInTheDocument()
  })
})

describe('card VIP ratios', () => {
  const allGroups = ['default', 'overseas', 'vip', 'vip-overseas']
  const pairs = [mainPair, overseasPair]

  it("compares the viewer's own pair when the model offers it", () => {
    const ratios = getCardVipRatios(
      videoModel({ enable_groups: allGroups }),
      undefined,
      { pairs, viewerVipGroup: 'vip-overseas', isVip: false }
    )

    expect(ratios).toMatchObject({
      standardRatio: 1.5,
      vipRatio: 1.35,
      savingPercent: 10,
    })
  })

  it('compares the overseas pair for an overseas-only model', () => {
    const ratios = getCardVipRatios(
      videoModel({ enable_groups: ['overseas', 'vip', 'vip-overseas'] }),
      undefined,
      { pairs, viewerVipGroup: 'vip', isVip: true }
    )

    expect(ratios).toMatchObject({ standardRatio: 1.5, vipRatio: 1.35 })
  })

  it('compares the pair of the group the viewer filtered by', () => {
    const ratios = getCardVipRatios(
      videoModel({ enable_groups: allGroups }),
      'default',
      { pairs, viewerVipGroup: 'vip-overseas', isVip: false }
    )

    expect(ratios).toMatchObject({
      standardRatio: 1.3,
      vipRatio: 1.2,
      savingPercent: 8,
    })
  })

  it.each([
    [
      'the model lacks the VIP group of every pair',
      videoModel({ enable_groups: ['overseas', 'vip'] }),
    ],
    ['the model has no VIP group', videoModel({ enable_groups: ['default'] })],
  ])('returns nothing when %s', (_, model) => {
    expect(
      getCardVipRatios(model, undefined, {
        pairs,
        viewerVipGroup: 'vip',
        isVip: false,
      })
    ).toBeNull()
  })

  it('returns nothing when VIP is not cheaper', () => {
    expect(
      getCardVipRatios(videoModel(), undefined, {
        pairs: [{ ...mainPair, vipRatio: 1.4 }],
        viewerVipGroup: 'vip',
        isVip: false,
      })
    ).toBeNull()
  })
})

describe('image model card', () => {
  function imageModel(overrides: Partial<PricingModel> = {}): PricingModel {
    return {
      id: 2,
      model_name: 'image-2.6',
      quota_type: 0,
      model_ratio: 1,
      completion_ratio: 1,
      billing_mode: 'tiered_expr',
      billing_expr:
        'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.04) : u("resolution") == "2K" ? tier("2K", u("image_count") * 0.04) : tier("4K", u("image_count") * 0.09)',
      billing_usage_schema: {
        image_count: { type: 'number', unit: 'count' },
        resolution: { enum: ['1K', '2K', '4K'] },
      },
      enable_groups: ['default', 'vip'],
      group_ratio: { default: 1 },
      ...overrides,
    }
  }
  const singlePrice: Partial<PricingModel> = {
    billing_expr: 'tier("image", u("image_count") * 0.04)',
    billing_usage_schema: { image_count: { type: 'number', unit: 'count' } },
  }
  const renderCard = (model: PricingModel) =>
    render(<ModelCard model={model} vip={visitorVip} onClick={vi.fn()} />)

  it('lists the other resolutions under the lowest one without repeating it', () => {
    renderCard(imageModel())

    const list = screen.getByLabelText('Per image')
    expect(
      within(list)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(['2K', '4K'])
    expect(screen.getAllByText('$0.04')).toHaveLength(2)
    expect(screen.getByText('$0.09')).toBeInTheDocument()
    expect(screen.getByText(/image from.*1K/)).toBeInTheDocument()
  })

  it('shows every resolution at its VIP price when VIP is pressed', async () => {
    const user = userEvent.setup()
    renderCard(imageModel())

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getAllByText('$0.036')).toHaveLength(2)
    expect(screen.getByText('$0.081')).toBeInTheDocument()
    expect(screen.getByText('$0.04').tagName).toBe('S')
    expect(screen.getByText('Save 10%')).toBeInTheDocument()
  })

  it('shows one standard and VIP price without options for a single-price model', async () => {
    const user = userEvent.setup()
    renderCard(imageModel(singlePrice))

    expect(screen.getByText('$0.04')).toBeInTheDocument()
    expect(screen.getByText('/ image')).toBeInTheDocument()
    expect(screen.queryByLabelText('Per image')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getByText('$0.036')).toBeInTheDocument()
    expect(screen.getByText('$0.04').tagName).toBe('S')
  })

  it('prices a model like any other when all its providers share its price', () => {
    const variant = (plugin_key: string) => ({
      plugin_key,
      plugin_name: plugin_key,
      billing_mode: 'tiered_expr' as const,
      billing_expr: singlePrice.billing_expr ?? '',
      billing_usage_schema: singlePrice.billing_usage_schema ?? {},
    })
    renderCard(
      imageModel({
        ...singlePrice,
        billing_plugin_variants: [variant('alpha'), variant('beta')],
      })
    )

    expect(screen.getByText('$0.04')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'VIP' })).toBeInTheDocument()
    expect(screen.queryByText(/providers/)).not.toBeInTheDocument()
  })

  it('offers no VIP switch when the model has no VIP group', () => {
    renderCard(imageModel({ enable_groups: ['default'] }))

    expect(screen.getAllByText('$0.04').length).toBeGreaterThan(0)
    expect(
      screen.queryByRole('group', { name: 'Price view' })
    ).not.toBeInTheDocument()
  })

  const resolutionAndQuality: Partial<PricingModel> = {
    billing_expr:
      'u("resolution") == "1K" && u("quality") == "standard" ? tier("1K-standard", u("image_count") * 0.04) : u("resolution") == "1K" && u("quality") == "premium" ? tier("1K-premium", u("image_count") * 0.08) : u("resolution") == "2K" && u("quality") == "standard" ? tier("2K-standard", u("image_count") * 0.05) : tier("2K-premium", u("image_count") * 0.1)',
    billing_usage_schema: {
      image_count: { type: 'number', unit: 'count' },
      quality: { enum: ['standard', 'premium'] },
      resolution: { enum: ['1K', '2K'] },
    },
  }

  it('lists each resolution at its lowest price when quality also sets the price', () => {
    renderCard(imageModel(resolutionAndQuality))

    const list = screen.getByLabelText('Per image')
    expect(
      within(list)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(['2K'])
    expect(screen.getByText('$0.04')).toBeInTheDocument()
    expect(screen.getByText('$0.05')).toBeInTheDocument()
    expect(screen.queryByText('$0.08')).not.toBeInTheDocument()
    expect(screen.getByText(/image from.*1K/)).toBeInTheDocument()
  })

  it('shows the lowest price of each resolution at its VIP price when quality also sets the price', async () => {
    const user = userEvent.setup()
    renderCard(imageModel(resolutionAndQuality))

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getByText('$0.036')).toBeInTheDocument()
    expect(screen.getByText('$0.045')).toBeInTheDocument()
    expect(screen.getByText('$0.04').tagName).toBe('S')
    expect(screen.getByText('Save 10%')).toBeInTheDocument()
  })

  it('keeps the generic price display when a tier does not set the resolution', () => {
    renderCard(
      imageModel({
        billing_expr:
          'u("quality") == "standard" ? tier("standard", u("image_count") * 0.04) : tier("premium", u("image_count") * 0.08)',
        billing_usage_schema: resolutionAndQuality.billing_usage_schema,
      })
    )

    expect(screen.queryByLabelText('Per image')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('group', { name: 'Price view' })
    ).not.toBeInTheDocument()
  })

  it('rounds every image price to three decimals', async () => {
    const user = userEvent.setup()
    renderCard(
      imageModel({
        billing_expr:
          'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.04126) : u("resolution") == "2K" ? tier("2K", u("image_count") * 0.05) : tier("4K", u("image_count") * 0.09)',
      })
    )

    expect(screen.getAllByText('$0.041').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    // 0.04126 × 0.9 = 0.037134
    expect(screen.getAllByText('$0.037').length).toBeGreaterThan(0)
    expect(screen.getByText('$0.041').tagName).toBe('S')
  })

  it('rounds the price of a fixed-price image model to three decimals', async () => {
    const user = userEvent.setup()
    renderCard(
      imageModel({
        quota_type: 1,
        billing_mode: undefined,
        billing_expr: undefined,
        billing_usage_schema: undefined,
        model_price: 0.04126,
        supported_endpoint_types: ['image-generation'],
      })
    )

    expect(screen.getByText('$0.041')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'VIP' }))

    expect(screen.getByText('$0.037')).toBeInTheDocument()
  })
})
