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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { PricingCategoryNav } from '../components/pricing-category-nav'
import { PricingCategorySectionView } from '../components/pricing-category-section'
import { PricingKindTabs } from '../components/pricing-kind-tabs'
import { VideoCardEntry } from '../components/video-card-entry'
import type { PricingModel } from '../types'

const videoCards = vi.hoisted(() => ({ testing: true }))
vi.mock('@/features/video-cards/hooks/use-video-cards', () => ({
  useVideoCards: () => videoCards,
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: (props: { to: string; children: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

function model(name: string): PricingModel {
  return {
    id: name.length,
    model_name: name,
    quota_type: 1,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
  }
}

const renderNames = (models: PricingModel[]) => (
  <ul aria-label='models'>
    {models.map((item) => (
      <li key={item.model_name}>{item.model_name}</li>
    ))}
  </ul>
)

describe('pricing kind tabs', () => {
  it('shows each kind with its count and reports the kind clicked', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <PricingKindTabs
        value='video'
        counts={{ video: 13, image: 18, chat: 0 }}
        onChange={onChange}
      />
    )

    expect(
      screen.getByRole('tab', { name: /Video Models\s*13/ })
    ).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('tab', { name: /Image Models\s*18/ }))
    expect(onChange).toHaveBeenCalledWith('image')
    expect(screen.queryByRole('tab', { name: /Chat Models/ })).toBeNull()
  })

  it('adds the chat tab when the site offers chat models', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <PricingKindTabs
        value='video'
        counts={{ video: 13, image: 18, chat: 2 }}
        onChange={onChange}
      />
    )

    await user.click(screen.getByRole('tab', { name: /Chat Models\s*2/ }))
    expect(onChange).toHaveBeenCalledWith('chat')
  })

  it('keeps the chat tab when a search finds no chat model', () => {
    render(
      <PricingKindTabs
        value='video'
        counts={{ video: 1, image: 0, chat: 0 }}
        logos={{ video: [], image: [], chat: ['DeepSeek.Color'] }}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByRole('tab', { name: /Chat Models\s*0/ })).toBeVisible()
  })
})

describe('pricing kind tabs logos', () => {
  it('folds logos past the eighth into a +N count when a kind has more', () => {
    render(
      <PricingKindTabs
        value='video'
        counts={{ video: 3, image: 10, chat: 0 }}
        logos={{
          video: ['SandAI'],
          image: Array.from({ length: 10 }, (_, i) => `Icon${i}`),
          chat: [],
        }}
        onChange={vi.fn()}
      />
    )

    const imageTab = screen.getByRole('tab', { name: /Image Models/ })
    expect(imageTab).toHaveTextContent('+2')
    expect(
      screen.getByRole('tab', { name: /Video Models/ })
    ).not.toHaveTextContent('+')
  })
})

describe('the entry to the video cards', () => {
  it('says what it is and leads to the video card page when a card model is on offer', () => {
    render(
      <VideoCardEntry
        models={[
          {
            ...model('seedance-2.0-card'),
            video_card: { resolutions: ['720p'] },
          },
        ]}
      />
    )

    const link = screen.getByRole('link', { name: /Video cards/ })
    expect(link).toHaveAttribute('href', '/video-cards')
    expect(link).toHaveTextContent('Uses cards, not your balance')
  })

  it('is marked as a beta only while the cards are in testing', () => {
    const entry = (
      <VideoCardEntry
        models={[
          { ...model('kling-4.5-card'), video_card: { resolutions: ['480p'] } },
        ]}
      />
    )
    const { rerender } = render(entry)
    expect(screen.getByRole('link')).toHaveTextContent('Beta')

    videoCards.testing = false
    rerender(<div>{entry}</div>)
    expect(screen.getByRole('link')).not.toHaveTextContent('Beta')
    videoCards.testing = true
  })

  it('stays away when no card model is on offer', () => {
    render(
      <VideoCardEntry
        models={[
          model('seedance-2.0'),
          { ...model('kling-4.5-card'), video_card: { resolutions: [] } },
        ]}
      />
    )

    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('pricing series jump bar', () => {
  it('marks the series in view and jumps to the one clicked', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(
      <PricingCategoryNav
        items={[
          { id: 'all', label: 'All', count: 7 },
          { id: 'nano', label: 'Nano Banana', count: 5 },
          { id: 'gpt', label: 'GPT Image', count: 2 },
        ]}
        activeCategory='nano'
        onSelect={onSelect}
      />
    )

    expect(
      screen.getByRole('button', { name: /^Nano Banana\s*5$/ })
    ).toHaveAttribute('aria-current', 'location')
    expect(
      screen.getByRole('button', { name: /^GPT Image\s*2$/ })
    ).not.toHaveAttribute('aria-current')
    await user.click(screen.getByRole('button', { name: /^GPT Image/ }))
    expect(onSelect).toHaveBeenCalledWith('gpt')
  })

  it('renders nothing when there are no series', () => {
    const { container } = render(
      <PricingCategoryNav items={[]} activeCategory='all' onSelect={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('pricing category section', () => {
  const longSection = {
    id: 'nano',
    name: 'Nano Banana',
    models: ['m1', 'm2', 'm3', 'm4', 'm5'].map(model),
  }

  it('lists every model of a long series without a toggle', () => {
    render(
      <PricingCategorySectionView
        section={longSection}
        renderModels={renderNames}
      />
    )

    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows a short series whole without a toggle', () => {
    render(
      <PricingCategorySectionView
        section={{ id: 'gpt', name: 'GPT Image', models: [model('g1')] }}
        renderModels={renderNames}
      />
    )

    expect(screen.getByRole('heading', { name: 'GPT Image' })).toBeVisible()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
