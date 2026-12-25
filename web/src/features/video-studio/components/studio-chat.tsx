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
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { PlaygroundChat } from '@/features/playground/components/chat/playground-chat'
import { PlaygroundInput } from '@/features/playground/components/input/playground-input'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from '@/features/playground/hooks'
import { canModelReadImages } from '@/features/playground/lib/input/attachment-utils'
import type { ModelOption } from '@/features/playground/types'
import { MODEL_TYPES } from '@/features/pricing/constants'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { getModelType } from '@/features/pricing/lib/filters'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { useChatReplyUsage } from '../hooks/use-chat-reply-usage'
import { ChatReplyFooter } from './chat-reply-footer'
import { ChatStart } from './chat-start'

/** Fraction digits of a conversation's total, usually well under a cent. */
const TOTAL_COST_DIGITS = 4

interface StudioChatProps {
  /** Model preselected by a link, such as from a pricing card. */
  initialModel?: string
  /** Takes a reply to the video composer as its prompt. */
  onUseAsVideoPrompt: (prompt: string) => void
}

/**
 * Chat with the site's text models on the creation page. The conversation is
 * the playground's: it streams through the same request and is kept in this
 * browser only. Each reply shows what it was charged.
 */
export function StudioChat(props: StudioChatProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const state = usePlaygroundState()
  const pricing = usePricingData(true, true)
  const chatModels = useMemo(
    () =>
      pricing.models.filter(
        (model) => getModelType(model) === MODEL_TYPES.CHAT
      ),
    [pricing.models]
  )

  // The account's models hold every kind; the menu keeps the chat ones.
  const setModels = state.setModels
  const setChatModels = useCallback(
    (options: ModelOption[]) => {
      const names = new Map(
        chatModels.map((model) => [
          model.model_name,
          model.display_name || model.model_name,
        ])
      )
      setModels(
        options
          .filter((option) => names.has(option.value))
          .map((option) => ({
            ...option,
            label: names.get(option.value) ?? option.label,
          }))
      )
    },
    [chatModels, setModels]
  )
  const options = usePlaygroundOptions({
    currentGroup: state.config.group,
    currentModel: state.config.model,
    setGroups: state.setGroups,
    setModels: setChatModels,
    updateConfig: state.updateConfig,
  })

  const updateConfig = state.updateConfig
  // Replies are charged at the member's own group, like videos and images,
  // unless another group is picked afterwards.
  const ownGroup = useAuthStore((store) => store.auth.user?.group)
  const ownGroupApplied = useRef(false)
  useEffect(() => {
    if (ownGroupApplied.current || !ownGroup) return
    if (!state.groups.some((group) => group.value === ownGroup)) return
    ownGroupApplied.current = true
    updateConfig('group', ownGroup)
  }, [state.groups, ownGroup, updateConfig])

  // A model that is not a chat model gives way to the linked or first one.
  const linkedModel = useRef(props.initialModel)
  useEffect(() => {
    if (state.models.length === 0) return
    const linked = state.models.find(
      (option) => option.value === linkedModel.current
    )
    linkedModel.current = undefined
    if (linked) {
      updateConfig('model', linked.value)
      return
    }
    if (state.models.some((option) => option.value === state.config.model)) {
      return
    }
    updateConfig('model', state.models[0].value)
  }, [state.models, state.config.model, updateConfig])

  // Pictures go only to a model whose catalog entry says it reads them.
  const selectedChatModel = chatModels.find(
    (model) => model.model_name === state.config.model
  )
  const imageInput = selectedChatModel
    ? canModelReadImages(selectedChatModel)
    : false

  const chat = useChatHandler({
    config: state.config,
    parameterEnabled: state.parameterEnabled,
    onMessageUpdate: state.updateMessages,
    imageInput,
  })
  const conversation = usePlaygroundConversation({
    messages: state.messages,
    updateMessages: state.updateMessages,
    sendChat: chat.sendChat,
  })
  useChatReplyUsage(state.messages, state.updateMessages)

  const offered = new Set(state.models.map((option) => option.value))
  const hasMessages = state.messages.length > 0
  const turns = state.messages.filter(
    (message) => message.from === 'user'
  ).length
  const spentQuota = state.messages.reduce(
    (sum, message) => sum + (message.usage?.quota ?? 0),
    0
  )

  const started = hasMessages || state.isLoadingMessages

  // A phone shows the box below the fold, so sending brings it back in view.
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!chat.isGenerating) return
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [chat.isGenerating])

  return (
    <div ref={rootRef} className='flex flex-col gap-3'>
      {started ? (
        <div className='bg-card rounded-panel flex flex-col overflow-hidden border'>
          <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 text-xs'>
            <span className='text-foreground text-sm font-semibold'>
              {t('This conversation')}
            </span>
            <span>
              {t('{{count}} turns · {{cost}} spent', {
                count: turns,
                cost: formatQuotaWithCurrency(spentQuota, {
                  digitsSmall: TOTAL_COST_DIGITS,
                  locale,
                }),
              })}
            </span>
          </div>
          <div className='flex h-[min(60svh,36rem)] min-h-0 flex-col max-md:h-[45svh]'>
            <PlaygroundChat
              messages={state.messages}
              isLoadingMessages={state.isLoadingMessages}
              onRegenerateMessage={conversation.handleRegenerateMessage}
              onEditMessage={conversation.handleEditMessage}
              onDeleteMessage={conversation.handleDeleteMessage}
              isGenerating={chat.isGenerating}
              editingKey={conversation.editingMessageKey}
              onCancelEdit={conversation.handleEditOpenChange}
              onSaveEdit={(content) => conversation.applyEdit(content, false)}
              onSaveEditAndSubmit={(content) =>
                conversation.applyEdit(content, true)
              }
              renderMessageFooter={(message) => (
                <ChatReplyFooter
                  message={message}
                  onUseAsVideoPrompt={props.onUseAsVideoPrompt}
                />
              )}
            />
          </div>
        </div>
      ) : (
        <ChatStart
          models={chatModels.filter((model) => offered.has(model.model_name))}
          selectedModel={state.config.model}
          group={state.config.group}
          priceRate={pricing.priceRate}
          usdExchangeRate={pricing.usdExchangeRate}
          disabled={chat.isGenerating || state.models.length === 0}
          onSelectModel={(model) => state.updateConfig('model', model)}
          onSelectPrompt={conversation.handleSendMessage}
        />
      )}
      {/* Before the first message a phone leads with the box, not the model cards. */}
      <div
        data-testid='studio-chat-input'
        className={cn(!started && 'max-md:order-first')}
      >
        <PlaygroundInput
          config={state.config}
          disabled={chat.isGenerating}
          groups={state.groups}
          groupValue={state.config.group}
          isGenerating={chat.isGenerating}
          isModelLoading={options.isLoadingModels || pricing.isLoading}
          modelValue={state.config.model}
          models={state.models}
          onGroupChange={(value) => state.updateConfig('group', value)}
          onConfigChange={state.updateConfig}
          onClearMessages={() => {
            conversation.handleEditOpenChange(false)
            state.clearMessages()
          }}
          onModelChange={(value) => state.updateConfig('model', value)}
          onParameterEnabledChange={state.updateParameterEnabled}
          onStop={chat.stopGeneration}
          onSubmit={conversation.handleSendMessage}
          parameterEnabled={state.parameterEnabled}
          hasMessages={hasMessages}
          imageInput={imageInput}
        />
      </div>
      <p className='text-muted-foreground text-center text-xs'>
        {t(
          'This conversation is kept in this browser only. Replies are charged to your balance by tokens used.'
        )}
      </p>
    </div>
  )
}
