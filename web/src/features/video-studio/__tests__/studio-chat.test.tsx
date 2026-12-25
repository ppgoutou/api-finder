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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { saveMessages } from '@/features/playground/lib/storage/storage'
import type { Message } from '@/features/playground/types'
import type { PricingModel } from '@/features/pricing/types'
import { getUserLogs } from '@/features/usage-logs/api'
import { useAuthStore } from '@/stores/auth-store'

import { ChatReplyFooter } from '../components/chat-reply-footer'
import { ChatStart } from '../components/chat-start'
import { StudioChat } from '../components/studio-chat'
import { repliesAwaitingUsage } from '../hooks/use-chat-reply-usage'

const pricingModels = vi.hoisted(() => ({ list: [] as unknown[] }))

vi.mock('@/features/pricing/hooks/use-pricing-data', () => ({
  usePricingData: () => ({
    models: pricingModels.list,
    priceRate: 1,
    usdExchangeRate: 1,
    isLoading: false,
  }),
}))

// The account can call models of every kind.
vi.mock('@/features/playground/api', () => ({
  sendChatCompletion: vi.fn(),
  getUserModels: vi.fn(async () =>
    ['video-model', 'deepseek-flash', 'minimax-m4'].map((name) => ({
      label: name,
      value: name,
    }))
  ),
  getUserGroups: vi.fn(async () => [
    { label: 'default', value: 'default', ratio: 1 },
    { label: 'vip', value: 'vip', ratio: 0.9 },
  ]),
}))

vi.mock('@/features/usage-logs/api', () => ({
  getUserLogs: vi.fn(),
}))

function reply(overrides: Partial<Message>): Message {
  return {
    key: 'reply',
    from: 'assistant',
    versions: [{ id: 'v1', content: 'A cat walks toward the camera.' }],
    status: 'complete',
    ...overrides,
  }
}

function chatModel(name: string, displayName: string): PricingModel {
  return {
    id: name.length,
    model_name: name,
    display_name: displayName,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    supported_endpoint_types: ['openai'],
  }
}

describe('replies awaiting their usage', () => {
  it('keeps only finished replies that name a request and have no usage yet', () => {
    const usage = { promptTokens: 1, completionTokens: 2, quota: 3 }
    const messages = [
      reply({ key: 'user', from: 'user', requestId: 'r0' }),
      reply({ key: 'streaming', status: 'streaming', requestId: 'r1' }),
      reply({ key: 'failed', status: 'error', requestId: 'r2' }),
      reply({ key: 'unnamed' }),
      reply({ key: 'read', requestId: 'r3', usage }),
      reply({ key: 'awaiting', requestId: 'r4' }),
    ]

    expect(repliesAwaitingUsage(messages).map((item) => item.key)).toEqual([
      'awaiting',
    ])
  })
})

describe('chat reply footer', () => {
  it('shows the tokens of a finished reply once its usage is read', () => {
    render(
      <ChatReplyFooter
        message={reply({
          usage: { promptTokens: 47, completionTokens: 107, quota: 551 },
        })}
        onUseAsVideoPrompt={vi.fn()}
      />
    )

    expect(screen.getByText('Input 47 · Output 107 tokens')).toBeInTheDocument()
  })

  it('hands the reply text over when asked to use it as a video prompt', async () => {
    const user = userEvent.setup()
    const onUse = vi.fn()
    render(<ChatReplyFooter message={reply({})} onUseAsVideoPrompt={onUse} />)

    await user.click(
      screen.getByRole('button', { name: 'Use as video prompt' })
    )

    expect(onUse).toHaveBeenCalledWith('A cat walks toward the camera.')
  })

  it('shows nothing under a reply that is still streaming', () => {
    const view = render(
      <ChatReplyFooter
        message={reply({ status: 'streaming' })}
        onUseAsVideoPrompt={vi.fn()}
      />
    )

    expect(view.container).toBeEmptyDOMElement()
  })

  it('shows nothing under a message the user wrote', () => {
    const view = render(
      <ChatReplyFooter
        message={reply({ from: 'user' })}
        onUseAsVideoPrompt={vi.fn()}
      />
    )

    expect(view.container).toBeEmptyDOMElement()
  })
})

describe('chat start', () => {
  const models = [
    chatModel('deepseek-flash', 'DeepSeek Flash'),
    chatModel('minimax-m4', 'MiniMax M4'),
  ]

  it('marks the selected model and reports the one clicked', async () => {
    const user = userEvent.setup()
    const onSelectModel = vi.fn()
    render(
      <ChatStart
        models={models}
        selectedModel='deepseek-flash'
        group='default'
        priceRate={1}
        usdExchangeRate={1}
        disabled={false}
        onSelectModel={onSelectModel}
        onSelectPrompt={vi.fn()}
      />
    )

    expect(
      screen.getByRole('button', { name: /DeepSeek Flash/ })
    ).toHaveAttribute('aria-pressed', 'true')
    const other = screen.getByRole('button', { name: /MiniMax M4/ })
    expect(other).toHaveAttribute('aria-pressed', 'false')
    await user.click(other)
    expect(onSelectModel).toHaveBeenCalledWith('minimax-m4')
  })

  it('sends a starter prompt when it is clicked', async () => {
    const user = userEvent.setup()
    const onSelectPrompt = vi.fn()
    render(
      <ChatStart
        models={models}
        selectedModel='deepseek-flash'
        group='default'
        priceRate={1}
        usdExchangeRate={1}
        disabled={false}
        onSelectModel={vi.fn()}
        onSelectPrompt={onSelectPrompt}
      />
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Suggest five ideas for a short video',
      })
    )

    expect(onSelectPrompt).toHaveBeenCalledWith(
      'Suggest five ideas for a short video'
    )
  })

  it('keeps starter prompts from sending while no model can answer', () => {
    render(
      <ChatStart
        models={[]}
        selectedModel=''
        group='default'
        priceRate={1}
        usdExchangeRate={1}
        disabled
        onSelectModel={vi.fn()}
        onSelectPrompt={vi.fn()}
      />
    )

    expect(
      screen.getByRole('button', {
        name: 'Suggest five ideas for a short video',
      })
    ).toBeDisabled()
  })
})

describe('studio chat', () => {
  function renderChat(initialModel?: string) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    return render(
      <QueryClientProvider client={client}>
        <StudioChat initialModel={initialModel} onUseAsVideoPrompt={vi.fn()} />
      </QueryClientProvider>
    )
  }

  beforeEach(() => {
    window.localStorage.clear()
    // The conversation is kept per signed-in user.
    useAuthStore.setState((state) => ({
      auth: { ...state.auth, user: { id: 7 } as never },
    }))
    pricingModels.list = [
      {
        ...chatModel('video-model', 'Video Model'),
        billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
      },
      chatModel('deepseek-flash', 'DeepSeek Flash'),
      chatModel('minimax-m4', 'MiniMax M4'),
    ]
    vi.mocked(getUserLogs).mockResolvedValue({
      success: true,
      data: { items: [], total: 0, page: 1, page_size: 1 },
    })
  })

  it('offers only the chat models and picks the first when none is chosen', async () => {
    renderChat()

    expect(
      await screen.findByRole('button', {
        name: /DeepSeek Flash/,
        pressed: true,
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /MiniMax M4/, pressed: false })
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Video Model/ })).toBeNull()
  })

  it("charges at the member's own group instead of the default one", async () => {
    useAuthStore.setState((state) => ({
      auth: { ...state.auth, user: { id: 7, group: 'vip' } as never },
    }))

    renderChat()

    await waitFor(() =>
      expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('vip')
    )
  })

  it('starts on the chat model a link names', async () => {
    renderChat('minimax-m4')

    expect(
      await screen.findByRole('button', { name: /MiniMax M4/, pressed: true })
    ).toBeInTheDocument()
  })

  it('leads with the message box on a phone before the first message', async () => {
    renderChat()

    await screen.findByRole('button', { name: /DeepSeek Flash/, pressed: true })
    expect(screen.getByTestId('studio-chat-input')).toHaveClass(
      'max-md:order-first'
    )
  })

  it('keeps the message box under the conversation once there are messages', async () => {
    saveMessages([
      reply({ key: 'q', from: 'user', versions: [{ id: 'v', content: 'Hi' }] }),
    ])

    renderChat()

    await screen.findByText('This conversation')
    expect(screen.getByTestId('studio-chat-input')).not.toHaveClass(
      'max-md:order-first'
    )
  })

  it('shows what a kept reply was charged once its usage log is read', async () => {
    saveMessages([
      reply({ key: 'q', from: 'user', versions: [{ id: 'v', content: 'Hi' }] }),
      reply({ key: 'a', requestId: 'req-1' }),
    ])
    vi.mocked(getUserLogs).mockResolvedValue({
      success: true,
      data: {
        items: [{ prompt_tokens: 42, completion_tokens: 38, quota: 33 }],
        total: 1,
        page: 1,
        page_size: 1,
      },
    } as never)

    renderChat()

    expect(
      await screen.findByText('Input 42 · Output 38 tokens')
    ).toBeInTheDocument()
    expect(getUserLogs).toHaveBeenCalledWith(
      expect.objectContaining({ request_id: 'req-1' })
    )
  })
})
