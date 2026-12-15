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
import { useQueries } from '@tanstack/react-query'
import { useEffect } from 'react'

import type { Message, MessageUsage } from '@/features/playground/types'
import { getUserLogs } from '@/features/usage-logs/api'
import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import { requireServerSuccess } from '@/lib/server-error-message'

/** The usage log is written just after the reply ends, so the read retries. */
const USAGE_LOG_RETRIES = 5
const USAGE_LOG_RETRY_MS = 1500

/** Finished replies whose charge has not been read yet. */
export function repliesAwaitingUsage(messages: Message[]): Message[] {
  return messages.filter(
    (message) =>
      message.from === 'assistant' &&
      message.status === 'complete' &&
      Boolean(message.requestId) &&
      !message.usage
  )
}

async function readReplyUsage(requestId: string): Promise<MessageUsage> {
  const response = requireServerSuccess(
    await getUserLogs({
      request_id: requestId,
      type: LOG_TYPE_ENUM.CONSUME,
      page_size: 1,
    })
  )
  const log = response.data?.items[0] as UsageLog | undefined
  if (!log) throw new Error('The usage log is not written yet')
  return {
    promptTokens: log.prompt_tokens,
    completionTokens: log.completion_tokens,
    quota: log.quota,
  }
}

/**
 * Reads what each finished reply was charged from its usage log and keeps it
 * on the message, so a reply is looked up once.
 */
export function useChatReplyUsage(
  messages: Message[],
  updateMessages: (updater: (previous: Message[]) => Message[]) => void
): void {
  const awaiting = repliesAwaitingUsage(messages)
  const results = useQueries({
    queries: awaiting.map((message) => ({
      queryKey: ['studio-chat-usage', message.requestId],
      queryFn: () => readReplyUsage(message.requestId ?? ''),
      retry: USAGE_LOG_RETRIES,
      retryDelay: USAGE_LOG_RETRY_MS,
      staleTime: Infinity,
      meta: { errorToast: false },
    })),
  })

  const found = new Map<string, MessageUsage>()
  awaiting.forEach((message, index) => {
    const usage = results[index]?.data
    if (usage && message.requestId) found.set(message.requestId, usage)
  })
  const foundKey = [...found.keys()].join(',')

  useEffect(() => {
    if (found.size === 0) return
    updateMessages((previous) =>
      previous.map((message) => {
        const usage = message.requestId ? found.get(message.requestId) : null
        return usage && !message.usage ? { ...message, usage } : message
      })
    )
    // `found` is rebuilt on every render; its request ids say when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundKey, updateMessages])
}
