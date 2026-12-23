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
import { describe, expect, test } from 'vitest'

import { formatLogQuota } from '@/lib/format'

import {
  getBillingAmount,
  getBillingDescription,
  getBillingTypeLabel,
} from '../billing-record'

const t = (key: string) => key

function bonus(key: string) {
  return {
    content_parts: [{ key, params: { quota: '¥5.000000' } }],
  }
}

describe('billing record amount', () => {
  test('a consume log reduces the balance and a refund adds to it', () => {
    expect(getBillingAmount({ type: 2, quota: 500000 }, null, t)).toBe(
      `-${formatLogQuota(500000)}`
    )
    expect(getBillingAmount({ type: 6, quota: 500000 }, null, t)).toBe(
      `+${formatLogQuota(500000)}`
    )
  })

  test('a consume log that charged nothing carries no sign', () => {
    expect(getBillingAmount({ type: 2, quota: 0 }, null, t)).toBe(
      formatLogQuota(0)
    )
  })

  test('video cards that paid or came back show in place of an amount', () => {
    const other = { video_cards: 2 }
    expect(getBillingAmount({ type: 2, quota: 0 }, other, t)).toBe(
      '-{{count}} video cards'
    )
    expect(getBillingAmount({ type: 6, quota: 0 }, other, t)).toBe(
      '+{{count}} video cards'
    )
  })

  test('an online top-up shows the credited amount as a gain', () => {
    const other = {
      content_parts: [
        {
          key: 'Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}',
          params: { quota: '¥68.000000', amount: 68 },
        },
      ],
    }
    expect(getBillingAmount({ type: 1, quota: 0 }, other, t)).toBe('+¥68')
  })

  test('an administrator decrease stays negative', () => {
    const other = {
      op: {
        action: 'user.quota_subtract',
        params: { requested_quota: 500000 },
      },
    }
    expect(getBillingAmount({ type: 1, quota: 0 }, other, t)).toBe(
      `-${formatLogQuota(500000)}`
    )
  })

  test('a credited bonus counts while a pending or reversed rebate does not', () => {
    const amount = (key: string) =>
      getBillingAmount({ type: 4, quota: 0 }, bonus(key), t)
    expect(amount('New user sign-up bonus {{quota}}')).toBe('+¥5')
    expect(amount('Invitation rebate {{quota}} moved to balance')).toBe('+¥5')
    expect(
      amount(
        'Invitation rebate {{quota}} earned, it reaches your balance on {{date}}'
      )
    ).toBeNull()
    expect(
      amount(
        "Invitation rebate {{quota}} reversed because the invitee's payment was refunded or disputed"
      )
    ).toBeNull()
  })

  test('a top-up log with no known amount shows none', () => {
    const other = {
      content_parts: [
        {
          key: 'Subscription purchased with balance, plan: {{plan}}, payment amount: {{amount}}, quota deducted: {{quota}}',
          params: { plan: 'Pro', amount: 10, quota: '¥10' },
        },
      ],
    }
    expect(getBillingAmount({ type: 1, quota: 0 }, other, t)).toBeNull()
  })
})

describe('billing record type', () => {
  test('the refund of an unused hold has its own label', () => {
    expect(
      getBillingTypeLabel(6, { pre_consumed_quota: 10, actual_quota: 4 })
    ).toBe('Prepaid refund')
  })

  test('a failed task refund and a later charge keep their labels', () => {
    expect(getBillingTypeLabel(6, { reason: 'Timed out' })).toBe('Refund')
    expect(
      getBillingTypeLabel(2, { pre_consumed_quota: 10, actual_quota: 14 })
    ).toBe('Consume')
  })
})

describe('billing record note', () => {
  const base = { model_name: 'gpt-4o', content: 'raw text' }

  test('a charge names the model', () => {
    expect(getBillingDescription({ ...base, type: 2 }, null, t)).toBe('gpt-4o')
  })

  test('a refund names the model and its reason', () => {
    expect(
      getBillingDescription({ ...base, type: 6 }, { reason: 'Timed out' }, t)
    ).toBe('gpt-4o · Timed out')
    expect(getBillingDescription({ ...base, type: 6 }, null, t)).toBe(
      'gpt-4o · Async task refund'
    )
  })

  test('a refund after settlement names the hold and the final charge', () => {
    const withParams = (key: string, opts?: Record<string, unknown>) =>
      Object.entries(opts ?? {}).reduce(
        (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
        key
      )
    expect(
      getBillingDescription(
        { ...base, type: 6 },
        { pre_consumed_quota: 985294, actual_quota: 689706 },
        withParams
      )
    ).toBe(
      `gpt-4o · Settled on actual usage: held ${formatLogQuota(985294)}, charged ${formatLogQuota(689706)}, difference returned`
    )
  })

  test('a failed task refund with a reason keeps the reason', () => {
    expect(
      getBillingDescription(
        { ...base, type: 6 },
        { reason: 'Timed out', pre_consumed_quota: 10, actual_quota: 0 },
        t
      )
    ).toBe('gpt-4o · Timed out')
  })

  test('a card pack paid for directly shows all the cards it brought', () => {
    const other = {
      content_parts: [
        {
          key: 'Bought {{cards}} video cards, {{bonus}} extra cards added, payment amount: {{amount}}',
          params: { cards: 30, bonus: 5, amount: '$14.71' },
        },
      ],
    }
    const counted = (key: string, options?: Record<string, unknown>) =>
      key.replace('{{count}}', String(options?.count))
    expect(getBillingAmount({ type: 1, quota: 0 }, other, counted)).toBe(
      '+35 video cards'
    )
  })

  test('a card pack bought with balance shows the price as an exchange', () => {
    const other = (params: Record<string, string | number>) => ({
      content_parts: [
        {
          key: 'Exchanged {{amount}} yuan of balance for {{cards}} video cards',
          params,
        },
      ],
    })
    const old = other({ amount: '15.00', cards: 10 })
    expect(getBillingTypeLabel(4, old)).toBe('Exchange')
    expect(getBillingAmount({ type: 4, quota: 0 }, old, t)).toBe('-¥15')
    const kept = other({ amount: '15.00', cards: 10, quota: 1_100_000 })
    expect(getBillingAmount({ type: 4, quota: 0 }, kept, t)).toBe(
      `-${formatLogQuota(1_100_000)}`
    )
  })

  test('a bonus keeps its log text', () => {
    expect(
      getBillingDescription(
        { model_name: '', content: '', type: 4 },
        { content_parts: [{ key: 'Daily check-in, received {{quota}}' }] },
        t
      )
    ).toBe('Daily check-in, received {{quota}}')
  })
})
