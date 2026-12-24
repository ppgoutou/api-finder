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
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  getVideoCardApiCallers,
  updateVideoCardSettings,
  type VideoCardApiCallers,
  type VideoCardSettings,
  type VideoCardSettingsUpdate,
} from '@/features/video-cards/api'
import {
  useCardPrices,
  useRefreshVideoCards,
  useVideoCardSettings,
} from '@/features/video-cards/hooks/use-video-card-settings'
import { cardMargin, poolRow } from '@/features/video-cards/lib/card-pool'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'

import { FormDirtyIndicator } from '../components/form-dirty-indicator'
import { FormNavigationGuard } from '../components/form-navigation-guard'
import { SettingsSwitchField } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { VideoCardCostOverview } from './video-card-costs'
import { VideoCardGrantForm } from './video-card-grant-form'
import { VideoCardPacksEditor } from './video-card-packs-editor'
import {
  draftFromVideoCardSettings,
  parseUserIds,
  videoCardSettingsFromDraft,
  type VideoCardSettingsDraft,
} from './video-card-settings'

/** One subject of the page: what it is about, then its fields. */
function Block(props: {
  title: string
  hint: string
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <div className='grid gap-x-10 gap-y-4 border-t py-6 first:border-t-0 first:pt-0 lg:grid-cols-[15rem_minmax(0,1fr)]'>
      <div className='flex flex-col gap-1'>
        <h4 className='flex flex-wrap items-center gap-2 text-sm font-semibold'>
          {props.title}
          {props.badge}
        </h4>
        <p className='text-muted-foreground text-xs'>{props.hint}</p>
      </div>
      <div className='flex min-w-0 flex-col gap-4'>{props.children}</div>
    </div>
  )
}

/** The customers who go on paying from the balance once the pool is open. */
function WalletCustomersField(props: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<VideoCardApiCallers | null>(null)

  const search = async () => {
    const listed = parseUserIds(props.value)
    if (!listed) {
      toast.error(t('Customer IDs must be user IDs separated by commas'))
      return
    }
    setBusy(true)
    try {
      const response = await getVideoCardApiCallers()
      if (!response.success || !response.data) {
        toast.error(t(response.message || 'Operation failed'))
        return
      }
      setFound(response.data)
      const ids = response.data.callers.map((caller) => caller.user_id)
      if (ids.length > 0) {
        props.onChange(
          [...new Set([...listed, ...ids])].sort((a, b) => a - b).join(', ')
        )
      }
    } catch {
      toast.error(t('Operation failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor='video-card-wallet-customers'>
        {t('Customers who keep paying from the balance')}
      </Label>
      <Textarea
        id='video-card-wallet-customers'
        rows={2}
        value={props.value}
        placeholder='1, 25, 308'
        onChange={(event) => props.onChange(event.target.value)}
      />
      <p className='text-muted-foreground text-xs'>
        {t(
          "User IDs separated by commas. Once video cards are open to everyone, these customers see no card and keep today's per-video prices. Partner customers keep theirs without being listed."
        )}
      </p>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='self-start'
        disabled={busy}
        onClick={search}
      >
        {t('Add recent API customers')}
      </Button>
      {found && (
        <div className='text-muted-foreground flex flex-col gap-1 text-xs'>
          <p role='status'>
            {found.callers.length > 0
              ? t(
                  'Added {{count}} customers who called a per-video model by API in the last {{days}} days. Save to apply.',
                  { count: found.callers.length, days: found.days }
                )
              : t(
                  'Nobody called a per-video model by API in the last {{days}} days.',
                  { days: found.days }
                )}
          </p>
          <ul className='flex flex-wrap gap-x-5 gap-y-1'>
            {found.callers.map((caller) => (
              <li key={caller.user_id} className='tabular-nums'>
                {t('#{{id}} {{name}} · {{count}} requests', {
                  id: caller.user_id,
                  name: caller.username || t('Unknown user'),
                  count: caller.requests,
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** How many models and resolutions cards pay for, set on the models page. */
function PoolSummary(props: { settings: VideoCardSettings }) {
  const { t } = useTranslation()
  const prices = useCardPrices(props.settings)
  const rows = props.settings.pool.map((item) =>
    poolRow(item, props.settings.models ?? [])
  )
  const offered = rows.flatMap((row) =>
    row.entries
      .filter((entry) => entry.cards > 0)
      .map((entry) => ({
        name: officialModelName(row.offered?.display_name || row.model),
        margin: cardMargin(row.offered, entry.resolution, entry.cards, prices),
      }))
  )
  const lowest = offered
    .filter((entry) => entry.margin?.tooLow)
    .sort((a, b) => (a.margin?.low ?? 0) - (b.margin?.low ?? 0))[0]
  return (
    <div className='rounded-card flex flex-wrap items-center justify-between gap-3 border px-4 py-3'>
      <div className='flex flex-col gap-0.5 text-sm'>
        <span className='font-medium'>
          {t('{{models}} models, {{count}} resolutions on offer', {
            models: rows.length,
            count: offered.length,
          })}
        </span>
        {lowest?.margin && (
          <span className='text-destructive text-xs'>
            {t(
              'The margin of {{model}} can fall to {{percent}}%, under its lowest margin',
              { model: lowest.name, percent: lowest.margin.low }
            )}
          </span>
        )}
      </div>
      <Button
        variant='outline'
        size='sm'
        render={
          <Link
            to='/models/$section'
            params={{ section: 'metadata' }}
            search={{ view: 'cards' }}
          />
        }
      >
        {t('Set them in models')}
      </Button>
    </div>
  )
}

function SettingsEditor(props: {
  settings: VideoCardSettings
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [saved] = useState(() => draftFromVideoCardSettings(props.settings))
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  /** The checked settings waiting for a yes to open the pool to everyone. */
  const [opening, setOpening] = useState<VideoCardSettingsUpdate | null>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const update = (patch: Partial<VideoCardSettingsDraft>) =>
    setDraft((current) => ({ ...current, ...patch }))

  const store = async (settings: VideoCardSettingsUpdate) => {
    setOpening(null)
    setSaving(true)
    try {
      const response = await updateVideoCardSettings(settings)
      if (!response.success) {
        toast.error(t(response.message || 'Operation failed'))
        return
      }
      toast.success(t('Video card settings saved'))
      setDraft(draftFromVideoCardSettings({ ...props.settings, ...settings }))
      props.onSaved()
    } catch {
      toast.error(t('Operation failed'))
    } finally {
      setSaving(false)
    }
  }

  const save = () => {
    const result = videoCardSettingsFromDraft(draft, props.settings.pool.length)
    if (!result.settings) {
      toast.error(t(result.error))
      return
    }
    if (result.settings.open_to_all && !props.settings.open_to_all) {
      setOpening(result.settings)
      return
    }
    void store(result.settings)
  }

  const testers = props.settings.testers ?? []

  return (
    <div className='flex flex-col'>
      <Block
        title={t('Video card access')}
        hint={t('Who can see and use video cards.')}
        badge={
          <Badge variant='secondary'>
            {props.settings.open_to_all
              ? t('Open to everyone')
              : t('Internal testing only')}
          </Badge>
        }
      >
        <SettingsSwitchField
          controlId='video-card-enabled'
          checked={draft.enabled}
          onCheckedChange={(enabled) => update({ enabled })}
          label={t('Turn on video cards')}
          description={t(
            'Off: nobody sees or uses video cards, testers included. Cards already held are kept.'
          )}
        />
        <SettingsSwitchField
          controlId='video-card-open-to-all'
          checked={draft.openToAll}
          onCheckedChange={(openToAll) => update({ openToAll })}
          label={t('Open to everyone')}
          description={t(
            'Off: only the testers below take part. On: every customer does, and per-video prices disappear from the site.'
          )}
        />
        <SettingsSwitchField
          controlId='video-card-stop-at-loss'
          checked={draft.stopAtLoss}
          onCheckedChange={(stopAtLoss) => update({ stopAtLoss })}
          label={t('Refuse videos that lose money')}
          description={t(
            "On: a video whose cards are worth less than its cost plus the model's lowest margin is refused, and no card is taken. Once open to everyone, such videos are reported to Feishu either way."
          )}
        />
      </Block>

      <Block
        title={t('Who takes part')}
        hint={t(
          'Testers use cards before anyone else. Listed customers keep paying from the balance.'
        )}
      >
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-testers'>{t('Tester user IDs')}</Label>
          <Input
            id='video-card-testers'
            value={draft.testers}
            placeholder='1, 25, 308'
            onChange={(event) => update({ testers: event.target.value })}
          />
          <p className='text-muted-foreground text-xs'>
            {t('User IDs separated by commas.')}
          </p>
          {testers.length > 0 && (
            <ul className='text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs'>
              {testers.map((tester) => (
                <li key={tester.id} className='tabular-nums'>
                  {t('#{{id}} {{name}} · {{count}} cards', {
                    id: tester.id,
                    name: tester.username || t('Unknown user'),
                    count: tester.cards,
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
        <WalletCustomersField
          value={draft.walletCustomers}
          onChange={(walletCustomers) => update({ walletCustomers })}
        />
      </Block>

      <Block
        title={t('Card packs')}
        hint={t(
          'Paid for with Stripe or USDT, never from the balance. A new price or number of cards changes the margin of every video card model. Without a pack nothing is on sale.'
        )}
      >
        <VideoCardPacksEditor
          packs={draft.packs}
          cnyPerUsd={props.settings.cny_per_usd ?? 0}
          onChange={(packs) => update({ packs })}
        />
        <p className='text-muted-foreground text-xs'>
          {t(
            'Extra cards for new users go to a first payment made within the new-user bonus window; a first payment in USDT brings both extras.'
          )}
        </p>
      </Block>

      <Block
        title={t('Video card models')}
        hint={t(
          'Which models cards pay for, and how many a video takes, is set in models.'
        )}
      >
        <PoolSummary settings={props.settings} />
      </Block>

      <Block
        title={t('Validity')}
        hint={t(
          'How long new cards last. Cards already handed out keep their own date.'
        )}
      >
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='video-card-purchase-days'>
              {t('Bought and redeemed cards (days)')}
            </Label>
            <Input
              id='video-card-purchase-days'
              inputMode='numeric'
              value={draft.purchaseDays}
              onChange={(event) => update({ purchaseDays: event.target.value })}
            />
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='video-card-gift-days'>
              {t('Given cards, site only (days)')}
            </Label>
            <Input
              id='video-card-gift-days'
              inputMode='numeric'
              value={draft.giftDays}
              onChange={(event) => update({ giftDays: event.target.value })}
            />
          </div>
        </div>
        <p className='text-muted-foreground text-xs'>
          {t(
            'Extra cards of a pack, and given cards that also work for the API, last as long as bought ones.'
          )}
        </p>
      </Block>

      <Block
        title={t('Give or take back cards')}
        hint={t(
          'Takes effect at once, without saving. Taking back removes unused cards only.'
        )}
      >
        <VideoCardGrantForm
          siteOnlyDays={props.settings.gift_valid_days}
          apiDays={props.settings.purchase_valid_days}
          onDone={props.onSaved}
        />
      </Block>

      <Block
        title={t('Card cost')}
        hint={t(
          'What suppliers charged for videos paid with cards. Videos whose cards were returned are left out.'
        )}
      >
        <VideoCardCostOverview />
      </Block>

      <FormDirtyIndicator isDirty={dirty} />
      <FormNavigationGuard when={dirty} />
      <SettingsPageFormActions onSave={save} isSaving={saving} />
      <ConfirmDialog
        open={opening !== null}
        onOpenChange={(open) => {
          if (!open) setOpening(null)
        }}
        title={t('Open video cards to everyone?')}
        desc={t(
          'Per-video prices disappear from the site, and API requests for these models are refused without video cards. {{count}} customers are listed to keep paying from the balance.',
          { count: opening?.wallet_user_ids.length ?? 0 }
        )}
        confirmText={t('Open to everyone')}
        handleConfirm={() => {
          if (opening) void store(opening)
        }}
      />
    </div>
  )
}

/**
 * Video cards: who takes part, the packs on sale, how long cards last and
 * handing cards out. The models cards pay for are kept on the models page.
 */
export function VideoCardSettingsSection() {
  const { t } = useTranslation()
  const query = useVideoCardSettings(true)
  const refresh = useRefreshVideoCards()
  const settings = query.data

  let content = <Skeleton className='h-64 w-full' />
  if (settings) {
    content = (
      <SettingsEditor
        // A saved form starts again from what the server kept; giving cards
        // away reloads the settings too, but leaves what is being typed.
        key={JSON.stringify(draftFromVideoCardSettings(settings))}
        settings={settings}
        onSaved={refresh}
      />
    )
  } else if (query.isError) {
    content = (
      <ErrorState
        description={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  return <SettingsSection title={t('Video cards')}>{content}</SettingsSection>
}
