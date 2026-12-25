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
import type { TFunction } from 'i18next'

import { formatNumber } from '@/lib/format'

import {
  type DiagnosisRules,
  lowestCardMargin,
  lowestMargin,
  marginText,
  minutesText,
  type ModelIssue,
  otherActiveLines,
  percentText,
  recentCounts,
} from './diagnosis'

/** The conclusion of an issue in one line, and what to do about it. */
export type IssueSummary = { title: string; advice: string }

function unstableSummary(issue: ModelIssue, t: TFunction): IssueSummary {
  const evidence = issue.evidence
  if (issue.severity === 'recovering') {
    return {
      title: t('Failed earlier, the latest requests succeed'),
      advice: t('Keep watching. It closes by itself once it stays stable.'),
    }
  }
  if (evidence.wallet_cause) {
    return {
      title: t('Our balance at the supplier ran out'),
      advice: t('Top up the supplier account and raise the balance alert.'),
    }
  }
  const hasBackup = otherActiveLines(issue).length > 0
  let title = t('The supplier fails too often and still does')
  if (evidence.state === 'new') {
    title = t('The latest requests started to fail')
  } else if (evidence.state === 'few') {
    title = t('Few requests, and most of them failed')
  }
  return {
    title,
    advice: hasBackup
      ? t(
          'Send the failed samples to the supplier. Pause the line if it goes on.'
        )
      : t(
          'Send the failed samples to the supplier. There is no other line to switch to.'
        ),
  }
}

function cardMarginSummary(issue: ModelIssue, t: TFunction): IssueSummary {
  const texts = {
    margin: marginText(lowestCardMargin(issue)?.margin ?? 0),
    floor: marginText(issue.evidence.floor ?? 0),
  }
  if (issue.severity === 'notice') {
    return {
      title: t(
        'Card margin {{margin}} is only just above the {{floor}} floor',
        texts
      ),
      advice: t('A small cost rise puts it under. No change needed yet.'),
    }
  }
  return {
    title:
      issue.severity === 'critical'
        ? t('Its video cards bring in less than it costs')
        : t('Card margin {{margin}} is under the {{floor}} floor', texts),
    advice: t(
      'Take more cards for a video, pause the line that costs too much, or close this resolution.'
    ),
  }
}

export function issueSummary(issue: ModelIssue, t: TFunction): IssueSummary {
  const evidence = issue.evidence
  const margin = lowestMargin(issue)
  const hasBackup = evidence.other_lines > 0
  switch (issue.topic) {
    case 'card_margin':
      return cardMarginSummary(issue, t)
    case 'unstable':
      return unstableSummary(issue, t)
    case 'slow':
      return {
        title: t('Takes much longer than usual'),
        advice: t(
          'Ask the supplier about the queue, or put a faster line first.'
        ),
      }
    case 'unrecognized':
      return {
        title: t('An error customers only get a general message for'),
        advice: t('Add a rule so customers read what went wrong.'),
      }
    case 'customer_error':
      return {
        title: t('Customers keep making the same mistake'),
        advice: t('Check it before sending, or make the text clearer.'),
      }
    case 'margin':
      if (issue.severity === 'critical') {
        return {
          title: t('Selling at a loss'),
          advice: t('Raise the price, or stop the line that costs too much.'),
        }
      }
      if (issue.severity === 'warning') {
        return {
          title: t('Margin {{margin}} is under the {{floor}} floor', {
            margin: marginText(margin?.margin ?? 0),
            floor: marginText(evidence.floor ?? 0),
          }),
          advice: t(
            'Raise the price to the floor, or set this model its own floor.'
          ),
        }
      }
      return {
        title: t('Margin {{margin}} is only just above the {{floor}} floor', {
          margin: marginText(margin?.margin ?? 0),
          floor: marginText(evidence.floor ?? 0),
        }),
        advice: t('A small cost rise puts it under. No change needed yet.'),
      }
    case 'upstream_down':
      return hasBackup
        ? {
            title: t(
              'The supplier reports it down, other lines still serve it'
            ),
            advice: t('Pause this line until the supplier recovers.'),
          }
        : {
            title: t('The supplier reports it down and there is no other line'),
            advice: t(
              'Mark it temporarily unavailable. It comes back by itself when the supplier recovers.'
            ),
          }
    case 'upstream_gone':
      return {
        title: t('The supplier no longer lists this model'),
        advice: hasBackup
          ? t('Take the model off this line. Its other lines go on.')
          : t('Take the model down. No other line serves it.'),
      }
    case 'cost_rise':
      return {
        title: t('The supplier raised its price'),
        advice: evidence.card_margins?.length
          ? t(
              'Sold for video cards, so there is no price to raise. Check the card margin at the new cost.'
            )
          : t('Review the new cost and decide whether to raise the price.'),
      }
    case 'price_shape':
      return {
        title: t('The supplier changed its price tiers'),
        advice: t('Compare and sync. This is never handled automatically.'),
      }
    case 'no_line':
      return {
        title: t('No line can serve it, yet requests still arrive'),
        advice: t('Take the model down, or give it a line again.'),
      }
    case 'single_line':
      return {
        title: t('Only one line is left'),
        advice: t(
          'Resume or add a backup, or the model stops when this line fails.'
        ),
      }
    case 'no_cost':
      return {
        title: t('A line has no cost on record'),
        advice: t('Cost-first cannot rank it. Set its supplier price first.'),
      }
    case 'margin_refusal':
      return {
        title: t('Requests are refused because no line earns the floor'),
        advice: t('Raise the price, or lower this model’s margin floor.'),
      }
    default:
      return {
        title: t('The main line is much slower than a backup'),
        advice: t('Consider putting the faster line first.'),
      }
  }
}

function unstableReasons(
  issue: ModelIssue,
  rules: DiagnosisRules,
  t: TFunction
): string[] {
  const evidence = issue.evidence
  const total = evidence.successes + evidence.failures
  const recent = recentCounts(evidence.recent)
  const reasons = [
    t(
      'Last 24 hours: {{rate}} of {{total}} requests succeeded, the limit is {{limit}}%',
      {
        rate: percentText(evidence.successes, total),
        total: formatNumber(total),
        limit: rules.success_percent,
      }
    ),
    t('Last {{total}} requests: {{successes}} succeeded, all within {{time}}', {
      total: recent.total,
      successes: recent.successes,
      time: minutesText((evidence.recent_minutes ?? 0) * 60, t),
    }),
    t(
      '{{failures}} failures are the supplier’s. {{excluded}} caused by customers are left out.',
      {
        failures: formatNumber(evidence.failures),
        excluded: formatNumber(evidence.excluded),
      }
    ),
  ]
  if (recent.total < rules.recent_requests) {
    reasons.push(
      t('Small sample: fewer than {{count}} requests in 24 hours', {
        count: rules.recent_requests,
      })
    )
  }
  if (evidence.refused > 0) {
    reasons.push(
      t('Another {{count}} requests found no line to serve them', {
        count: evidence.refused,
      })
    )
  }
  if (evidence.users > 0) {
    reasons.push(
      t('{{count}} customers were affected', { count: evidence.users })
    )
  }
  return reasons
}

function marginReasons(
  issue: ModelIssue,
  rules: DiagnosisRules,
  t: TFunction
): string[] {
  const evidence = issue.evidence
  const lowest = lowestMargin(issue)
  const reasons = [
    t(
      'Today’s price against today’s supplier cost, at the option that earns least'
    ),
  ]
  if (lowest) {
    reasons.push(
      t('Lowest: group {{group}} earns {{margin}}, the floor is {{floor}}', {
        group: lowest.group,
        margin: marginText(lowest.margin),
        floor: marginText(evidence.floor ?? 0),
      })
    )
  }
  if (issue.severity === 'notice') {
    reasons.push(
      t('Less than {{points}} points above the floor is worth a notice', {
        points: rules.margin_near_points,
      })
    )
  }
  reasons.push(
    evidence.routed
      ? t('Its lines are routed, so requests under the floor are refused')
      : t('It has one line and no route, so the floor only reminds')
  )
  if (evidence.assumed_cost) {
    reasons.push(
      t(
        'No supplier price is on record; the price before the group ratio counts as the cost'
      )
    )
  }
  return reasons
}

function cardMarginReasons(
  issue: ModelIssue,
  rules: DiagnosisRules,
  t: TFunction
): string[] {
  const evidence = issue.evidence
  const lowest = lowestCardMargin(issue)
  const reasons = [
    t('What the cards of one video bring in against today’s cost on this line'),
    t(
      'A card counts at the least it is sold for, extra cards included; the same for every user group'
    ),
  ]
  if (lowest) {
    reasons.push(
      t(
        'Lowest: {{spec}} takes {{cards}} cards and keeps {{margin}}, the floor is {{floor}}',
        {
          spec: lowest.spec || t('All requests'),
          cards: lowest.cards,
          margin: marginText(lowest.margin),
          floor: marginText(evidence.floor ?? 0),
        }
      )
    )
  }
  if (issue.severity === 'notice') {
    reasons.push(
      t('Less than {{points}} points above the floor is worth a notice', {
        points: rules.margin_near_points,
      })
    )
  }
  reasons.push(
    evidence.stops_at_loss
      ? t('Card orders under the floor are refused')
      : t('Card orders under the floor are still taken')
  )
  return reasons
}

/** Why an issue was raised: the figures and the rule they met. */
export function issueReasons(
  issue: ModelIssue,
  rules: DiagnosisRules,
  t: TFunction
): string[] {
  const evidence = issue.evidence
  switch (issue.topic) {
    case 'unstable':
      return unstableReasons(issue, rules, t)
    case 'margin':
      return marginReasons(issue, rules, t)
    case 'card_margin':
      return cardMarginReasons(issue, rules, t)
    case 'slow':
      return [
        t('Latest median {{now}}, usually {{usual}}', {
          now: minutesText(evidence.median_seconds ?? 0, t),
          usual: minutesText(evidence.usual_seconds ?? 0, t),
        }),
        t('Twice the average of the days before counts as slow'),
      ]
    case 'unrecognized':
      return [
        t('{{count}} times in 24 hours, from {{users}} customers', {
          count: evidence.count ?? 0,
          users: evidence.users,
        }),
        t(
          'No rule matches the supplier’s text, so customers get a general message'
        ),
      ]
    case 'customer_error':
      return [
        t('{{count}} times in 24 hours, from {{users}} customers', {
          count: evidence.count ?? 0,
          users: evidence.users,
        }),
        t('{{count}} or more of the same error on one model is worth a look', {
          count: rules.customer_errors,
        }),
      ]
    case 'upstream_down':
      return [
        t('The last supplier check returned the state {{state}}', {
          state: evidence.upstream_state ?? '—',
        }),
        t('{{count}} other lines can take its requests', {
          count: evidence.other_lines,
        }),
      ]
    case 'upstream_gone':
      return [
        t('The model is missing from the supplier’s latest list'),
        t('{{count}} other lines can take its requests', {
          count: evidence.other_lines,
        }),
      ]
    case 'cost_rise':
      return [
        t('The cost rose by up to {{rise}} since it was last handled', {
          rise: marginText(evidence.max_raise ?? 0),
        }),
        evidence.card_margins?.length
          ? t(
              'At the new cost its cards keep {{margin}} at least, the floor is {{floor}}',
              {
                margin: marginText(lowestCardMargin(issue)?.margin ?? 0),
                floor: marginText(evidence.floor ?? 0),
              }
            )
          : t('Prices are never raised automatically'),
      ]
    case 'price_shape':
      return [
        t('The supplier’s tiers differ from the ones last handled'),
        t('A removed tier may still be on sale here'),
      ]
    case 'no_line':
      return [
        t('{{count}} requests in 24 hours found no line', {
          count: evidence.refused,
        }),
        t('Every line of the model is off, paused or removed'),
      ]
    case 'single_line':
      return [t('Every other line of the route is off')]
    case 'no_cost':
      return [
        t('The route goes by cost, and {{line}} has none on record', {
          line: issue.channel_name,
        }),
      ]
    case 'margin_refusal':
      return [
        t('{{count}} requests in 24 hours were refused by the margin floor', {
          count: evidence.refused,
        }),
        t('The floor of this model is {{floor}}', {
          floor: marginText(evidence.floor ?? 0),
        }),
      ]
    default:
      return [
        t('{{line}} takes {{slow}} at the median, a backup {{fast}}', {
          line: issue.channel_name,
          slow: minutesText(evidence.median_seconds ?? 0, t),
          fast: minutesText(evidence.usual_seconds ?? 0, t),
        }),
      ]
  }
}

/**
 * The message to paste to a supplier. It holds the supplier's own model name
 * and task ids only: no customer, price or name of ours.
 */
export function supplierFeedback(issue: ModelIssue, t: TFunction): string {
  const evidence = issue.evidence
  const total = evidence.successes + evidence.failures
  const lines = [
    t('Model: {{model}}', {
      model: evidence.upstream_model || issue.model_name,
    }),
  ]
  if (issue.topic === 'slow') {
    lines.push(
      t('Latest median {{now}}, usually {{usual}}', {
        now: minutesText(evidence.median_seconds ?? 0, t),
        usual: minutesText(evidence.usual_seconds ?? 0, t),
      })
    )
  } else {
    lines.push(
      t('Last 24 hours: {{failures}} of {{total}} requests failed', {
        failures: evidence.failures,
        total,
      })
    )
  }
  const reasons = (evidence.reasons ?? []).filter((reason) => !reason.ours)
  if (reasons.length > 0) {
    lines.push(t('Returned errors:'))
    for (const reason of reasons) {
      lines.push(`- ${reason.text} ×${reason.count}`)
    }
  }
  if (evidence.supplier_samples?.length) {
    lines.push(t('Failed task ids:'))
    for (const id of evidence.supplier_samples) {
      lines.push(`- ${id}`)
    }
  }
  lines.push(t('Please check the cause and tell us when it is fixed.'))
  return lines.join('\n')
}

/** An instruction for Claude to give an error a clear customer message. */
export function errorFixInstruction(issue: ModelIssue, t: TFunction): string {
  const evidence = issue.evidence
  const lines = [
    issue.topic === 'unrecognized'
      ? t('Give this supplier error a clear customer message.')
      : t(
          'Help customers avoid this error: check it before sending where possible, or make the text clearer.'
        ),
    t('Model: {{model}}', { model: issue.model_name }),
  ]
  if (issue.channel_name) {
    lines.push(t('Supplier line: {{line}}', { line: issue.channel_name }))
  }
  lines.push(t('Supplier’s text, last 24 hours:'))
  for (const reason of evidence.reasons ?? []) {
    lines.push(`- ${reason.text} ×${reason.count}`)
  }
  if (evidence.user_text) {
    lines.push(
      t('Customers read now: {{text}}', {
        text: t(evidence.user_text.key, evidence.user_text.params),
      })
    )
  }
  if (evidence.samples?.length) {
    lines.push(
      t('Sample requests: {{ids}}', { ids: evidence.samples.join(', ') })
    )
  }
  return lines.join('\n')
}
