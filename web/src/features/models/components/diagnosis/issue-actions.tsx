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
import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  markUpstreamUnavailable,
  pauseModelLine,
  takeDownUpstreamModel,
} from '../../api'
import { useRefreshDiagnosis } from '../../hooks/use-model-diagnosis'
import { type ModelIssue, otherActiveLines } from '../../lib/diagnosis'
import { errorFixInstruction, supplierFeedback } from '../../lib/diagnosis-text'
import { MarginFloorDialog } from './margin-floor-dialog'
import { RepriceDialog } from './reprice-dialog'

type Step = 'pause' | 'unavailable' | 'takedown'

const DAY_MS = 24 * 60 * 60 * 1000

/** The buttons that solve an issue. Whatever changes a model asks first. */
export function IssueActions(props: { issue: ModelIssue }) {
  const { t } = useTranslation()
  const issue = props.issue
  const refresh = useRefreshDiagnosis()
  const { copyToClipboard } = useCopyToClipboard()
  const [step, setStep] = useState<Step>()
  const [dialog, setDialog] = useState<'reprice' | 'floor'>()
  const hasBackup = otherActiveLines(issue).length > 0

  const run = useMutation({
    mutationFn: async (action: Step) => {
      const request = {
        model_name: issue.model_name,
        channel_id: issue.channel_id,
      }
      if (action === 'pause') {
        requireServerSuccess(await pauseModelLine({ ...request, paused: true }))
      } else if (action === 'unavailable') {
        requireServerSuccess(await markUpstreamUnavailable(request))
      } else {
        requireServerSuccess(
          await takeDownUpstreamModel({
            model_name: issue.model_name,
            channel_ids:
              issue.topic === 'no_line'
                ? issue.evidence.lines?.map((line) => line.channel_id)
                : [issue.channel_id],
          })
        )
      }
    },
    onSuccess: async () => {
      toast.success(t('Done'))
      setStep(undefined)
      await refresh()
    },
  })

  const openTab = (tab: 'overview' | 'pricing' | 'routes', label: string) => (
    <Button
      variant='outline'
      nativeButton={false}
      render={
        <Link
          to='/models/detail/$modelName'
          params={{ modelName: issue.model_name }}
          search={{ tab }}
        />
      }
    >
      {label}
    </Button>
  )
  // A model with one line has no routes page.
  const routable = !issue.evidence.lines || issue.evidence.lines.length > 1
  const openRoutes = routable
    ? openTab('routes', t('Open routes'))
    : openTab('overview', t('Model details'))
  const openPrices = openTab('pricing', t('Open prices'))
  const openLogs = (label: string) => (
    <Button
      variant='outline'
      nativeButton={false}
      render={
        <Link
          to='/usage-logs/$section'
          params={{ section: 'common' }}
          search={{
            type: ['5'],
            model: issue.model_name,
            startTime: issue.last_seen_at * 1000 - DAY_MS,
            endTime: issue.last_seen_at * 1000 + DAY_MS,
          }}
        />
      }
    >
      {label}
    </Button>
  )
  const pause = hasBackup && (
    <Button variant='destructive' onClick={() => setStep('pause')}>
      {t('Pause this line')}
    </Button>
  )
  const feedback = (
    <Button onClick={() => void copyToClipboard(supplierFeedback(issue, t))}>
      {t('Copy feedback for the supplier')}
    </Button>
  )
  const takeDown = (label: string) => (
    <Button variant='destructive' onClick={() => setStep('takedown')}>
      {label}
    </Button>
  )
  const openCards = (
    <Button
      nativeButton={false}
      render={
        <Link
          to='/models/$section'
          params={{ section: 'metadata' }}
          search={{ view: 'cards' }}
        />
      }
    >
      {t('Change the cards')}
    </Button>
  )
  const floorButton = (
    <Button variant='outline' onClick={() => setDialog('floor')}>
      {t('Set its own floor')}
    </Button>
  )

  let buttons: ReactNode = openRoutes
  if (issue.topic === 'unstable' && issue.evidence.wallet_cause) {
    buttons = (
      <>
        <Button
          nativeButton={false}
          render={
            <Link
              to='/system-settings/operations/$section'
              params={{ section: 'balance-alert' }}
            />
          }
        >
          {t('Adjust the balance alert')}
        </Button>
        {openRoutes}
      </>
    )
  } else if (issue.topic === 'unstable' || issue.topic === 'slow') {
    buttons = (
      <>
        {feedback}
        {pause}
        {openRoutes}
      </>
    )
  } else if (issue.kind === 'error') {
    buttons = (
      <>
        <Button
          onClick={() => void copyToClipboard(errorFixInstruction(issue, t))}
        >
          {t('Copy the fix instruction for Claude')}
        </Button>
        {openLogs(t('View logs'))}
      </>
    )
  } else if (issue.topic === 'margin' && issue.severity === 'notice') {
    buttons = (
      <>
        {openPrices}
        {openRoutes}
      </>
    )
  } else if (issue.topic === 'margin') {
    buttons = (
      <>
        {issue.evidence.can_reprice ? (
          <Button onClick={() => setDialog('reprice')}>
            {t('Preview the new price')}
          </Button>
        ) : (
          openPrices
        )}
        {floorButton}
      </>
    )
  } else if (issue.topic === 'card_margin') {
    buttons = (
      <>
        {openCards}
        {issue.severity !== 'notice' && pause}
        {openRoutes}
      </>
    )
  } else if (issue.topic === 'margin_refusal') {
    buttons = (
      <>
        {openPrices}
        {floorButton}
        {openRoutes}
      </>
    )
  } else if (issue.topic === 'upstream_down') {
    buttons = (
      <>
        <Button onClick={() => setStep('unavailable')}>
          {hasBackup ? t('Pause this line') : t('Mark temporarily unavailable')}
        </Button>
        {openRoutes}
      </>
    )
  } else if (issue.topic === 'upstream_gone') {
    buttons = (
      <>
        {takeDown(
          hasBackup ? t('Take off this line') : t('Take the model down')
        )}
        {openPrices}
      </>
    )
  } else if (issue.topic === 'cost_rise' || issue.topic === 'price_shape') {
    buttons = (
      <>
        {(issue.evidence.card_margins?.length ?? 0) > 0 && openCards}
        {openTab('pricing', t('Review and sync'))}
        {pause}
      </>
    )
  } else if (issue.topic === 'no_line') {
    buttons = (
      <>
        {(issue.evidence.lines?.length ?? 0) > 0 &&
          takeDown(t('Take the model down'))}
        {openRoutes}
        {openLogs(t('View requests'))}
      </>
    )
  } else if (issue.topic === 'no_cost') {
    buttons = (
      <>
        {openPrices}
        {openRoutes}
      </>
    )
  }

  const confirmText: Record<Step, { title: string; desc: string }> = {
    pause: {
      title: t('Pause {{line}} for {{model}}?', {
        line: issue.channel_name,
        model: issue.model_name,
      }),
      desc: t(
        'New requests go to the other lines. You can resume it on the routes page.'
      ),
    },
    unavailable: {
      title: hasBackup
        ? t('Pause {{line}} for {{model}}?', {
            line: issue.channel_name,
            model: issue.model_name,
          })
        : t('Mark {{model}} temporarily unavailable?', {
            model: issue.model_name,
          }),
      desc: hasBackup
        ? t('New requests go to the other lines until the supplier recovers.')
        : t(
            'It stays listed but refuses new requests, and comes back by itself when the supplier recovers.'
          ),
    },
    takedown: {
      title: t('Take {{model}} down?', { model: issue.model_name }),
      desc: hasBackup
        ? t('The model leaves this line. Its other lines go on serving it.')
        : t(
            'No line is left: the model is hidden, leaves every channel and loses its price.'
          ),
    },
  }

  return (
    <div className='flex flex-wrap gap-2'>
      {buttons}
      {step && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !run.isPending) setStep(undefined)
          }}
          title={confirmText[step].title}
          desc={confirmText[step].desc}
          confirmText={t('Confirm')}
          destructive={step !== 'unavailable'}
          isLoading={run.isPending}
          handleConfirm={() => run.mutate(step)}
        />
      )}
      {dialog === 'reprice' && (
        <RepriceDialog
          modelName={issue.model_name}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === 'floor' && (
        <MarginFloorDialog issue={issue} onClose={() => setDialog(undefined)} />
      )}
    </div>
  )
}
