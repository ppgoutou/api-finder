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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { OPS_STRIPE_FEE_RATE } from '@/features/dashboard/lib/ops-insights'
import {
  deductVideoCards,
  getVideoCardApiCallers,
  getVideoCardSettings,
  grantVideoCards,
  updateVideoCardSettings,
  VIDEO_CARD_COSTS_QUERY_KEY,
  VIDEO_CARD_SETTINGS_QUERY_KEY,
  VIDEO_CARDS_QUERY_KEY,
  type VideoCardApiCallers,
  type VideoCardSettings,
} from '@/features/video-cards/api'

import { SettingsSwitchField } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { VideoCardCostOverview } from './video-card-costs'
import { VideoCardPoolEditor } from './video-card-pool-editor'
import {
  cardSales,
  draftFromVideoCardSettings,
  parseUserIds,
  videoCardSettingsFromDraft,
  type VideoCardSettingsDraft,
} from './video-card-settings'

type PackRow = VideoCardSettingsDraft['packs'][number]

function replaceAt<T>(rows: T[], index: number, patch: Partial<T>): T[] {
  return rows.map((row, at) => (at === index ? { ...row, ...patch } : row))
}

function SubHeading(props: { title: string; hint: string }) {
  return (
    <div className='flex flex-col gap-1'>
      <h4 className='text-sm font-semibold'>{props.title}</h4>
      <p className='text-muted-foreground text-xs'>{props.hint}</p>
    </div>
  )
}

/** Gives cards to one user, or takes unused ones back. */
function GrantCardsForm(props: { onDone: () => void }) {
  const { t } = useTranslation()
  const [userId, setUserId] = useState('')
  const [cards, setCards] = useState('')
  const [note, setNote] = useState('')
  const [webOnly, setWebOnly] = useState(true)
  const [busy, setBusy] = useState(false)

  const run = async (action: 'grant' | 'deduct') => {
    const id = Number(userId)
    const count = Number(cards)
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(count)) {
      toast.error(t('Enter a user ID and a whole number of cards'))
      return
    }
    if (count <= 0) {
      toast.error(t('Enter a user ID and a whole number of cards'))
      return
    }
    setBusy(true)
    try {
      const response =
        action === 'grant'
          ? await grantVideoCards({
              user_id: id,
              cards: count,
              web_only: webOnly,
              note: note.trim(),
            })
          : await deductVideoCards({ user_id: id, cards: count })
      if (!response.success) {
        toast.error(t(response.message || 'Operation failed'))
        return
      }
      toast.success(
        action === 'grant'
          ? t('Gave {{count}} video cards to user {{id}}', { count, id })
          : t('Took {{count}} video cards back from user {{id}}', {
              count,
              id,
            })
      )
      setCards('')
      setNote('')
      props.onDone()
    } catch {
      toast.error(t('Operation failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className='grid gap-3 sm:grid-cols-3'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-user'>{t('User ID')}</Label>
          <Input
            id='video-card-grant-user'
            inputMode='numeric'
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-cards'>{t('Number of cards')}</Label>
          <Input
            id='video-card-grant-cards'
            inputMode='numeric'
            value={cards}
            onChange={(event) => setCards(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='video-card-grant-note'>{t('Note (optional)')}</Label>
          <Input
            id='video-card-grant-note'
            maxLength={100}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>
      <SettingsSwitchField
        controlId='video-card-grant-web-only'
        checked={webOnly}
        onCheckedChange={setWebOnly}
        label={t('Site only')}
        description={t(
          'On: the cards pay for videos made on the site only and last as long as gifted cards. Off: they also pay for API requests and last as long as purchased cards.'
        )}
      />
      <div className='flex flex-wrap gap-2'>
        <Button type='button' disabled={busy} onClick={() => run('grant')}>
          {t('Give cards')}
        </Button>
        <Button
          type='button'
          variant='outline'
          disabled={busy}
          onClick={() => run('deduct')}
        >
          {t('Take cards back')}
        </Button>
      </div>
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

function SettingsEditor(props: {
  settings: VideoCardSettings
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(() =>
    draftFromVideoCardSettings(props.settings)
  )
  const [saving, setSaving] = useState(false)
  /** The checked settings waiting for a yes to open the pool to everyone. */
  const [opening, setOpening] = useState<VideoCardSettings | null>(null)
  const update = (patch: Partial<VideoCardSettingsDraft>) =>
    setDraft((current) => ({ ...current, ...patch }))
  const updatePack = (index: number, patch: Partial<PackRow>) =>
    update({ packs: replaceAt(draft.packs, index, patch) })

  const store = async (settings: VideoCardSettings) => {
    setOpening(null)
    setSaving(true)
    try {
      const response = await updateVideoCardSettings(settings)
      if (!response.success) {
        toast.error(t(response.message || 'Operation failed'))
        return
      }
      toast.success(t('Video card settings saved'))
      props.onSaved()
    } catch {
      toast.error(t('Operation failed'))
    } finally {
      setSaving(false)
    }
  }

  const save = () => {
    const result = videoCardSettingsFromDraft(draft)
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
    <div className='flex flex-col gap-8'>
      <Alert>
        <AlertTitle>
          {props.settings.open_to_all
            ? t('Open to everyone')
            : t('Internal testing only')}
        </AlertTitle>
        <AlertDescription>
          {props.settings.open_to_all
            ? t(
                'Per-video models show no price and can only be paid for with video cards, on the site and by API. The customers listed below and partner customers keep paying from the balance.'
              )
            : t(
                "Testers see what everyone will see after opening: per-video models without prices, paid for with cards alone. Everyone else keeps today's prices and wallet billing, and sees no card anywhere."
              )}
        </AlertDescription>
      </Alert>

      <div className='flex flex-col gap-3'>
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
        </div>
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
        <WalletCustomersField
          value={draft.walletCustomers}
          onChange={(walletCustomers) => update({ walletCustomers })}
        />
      </div>

      <div className='flex flex-col gap-3'>
        <SubHeading
          title={t('Card pool')}
          hint={t(
            "Models, resolutions and supply costs come from the supply lines; you set how many cards a video takes. The margin range covers every supply line and pack below, with extra cards and a Stripe fee of {{fee}} counted; red goes under the model's lowest margin.",
            { fee: `${OPS_STRIPE_FEE_RATE * 100}%` }
          )}
        />
        <VideoCardPoolEditor
          rows={draft.pool}
          models={props.settings.models ?? []}
          sales={cardSales(draft.packs)}
          onChange={(pool) => update({ pool })}
        />
      </div>

      <div className='flex flex-col gap-3'>
        <SubHeading
          title={t('Card packs')}
          hint={t(
            'What customers can buy with Stripe or USDT. Wallet balance cannot pay for packs. Extra cards for new users go to a first payment made within the new-user bonus window; a first payment in USDT brings both extras. Leave empty to offer no pack.'
          )}
        />
        {draft.packs.map((row, index) => (
          <div
            // Rows have no identity of their own until they are saved.
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            className='grid grid-cols-2 items-end gap-2 lg:grid-cols-[repeat(4,minmax(0,9rem))_minmax(0,1fr)_auto]'
          >
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`video-card-pack-cards-${index}`}>
                {t('Number of cards')}
              </Label>
              <Input
                id={`video-card-pack-cards-${index}`}
                inputMode='numeric'
                value={row.cards}
                onChange={(event) =>
                  updatePack(index, { cards: event.target.value })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`video-card-pack-price-${index}`}>
                {t('Price (yuan)')}
              </Label>
              <Input
                id={`video-card-pack-price-${index}`}
                inputMode='decimal'
                value={row.price}
                onChange={(event) =>
                  updatePack(index, { price: event.target.value })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`video-card-pack-new-user-${index}`}>
                {t('Extra for new users')}
              </Label>
              <Input
                id={`video-card-pack-new-user-${index}`}
                inputMode='numeric'
                value={row.newUserBonus}
                onChange={(event) =>
                  updatePack(index, { newUserBonus: event.target.value })
                }
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`video-card-pack-usdt-${index}`}>
                {t('Extra for USDT')}
              </Label>
              <Input
                id={`video-card-pack-usdt-${index}`}
                inputMode='numeric'
                value={row.usdtBonus}
                onChange={(event) =>
                  updatePack(index, { usdtBonus: event.target.value })
                }
              />
            </div>
            <div className='flex h-9 items-center gap-2'>
              <Switch
                id={`video-card-pack-recommended-${index}`}
                checked={row.recommended}
                onCheckedChange={(recommended) =>
                  updatePack(index, { recommended })
                }
              />
              <Label htmlFor={`video-card-pack-recommended-${index}`}>
                {t('Recommended')}
              </Label>
            </div>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label={t('Remove')}
              onClick={() =>
                update({ packs: draft.packs.filter((_, at) => at !== index) })
              }
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='self-start'
          onClick={() =>
            update({
              packs: [
                ...draft.packs,
                {
                  cards: '',
                  price: '',
                  newUserBonus: '0',
                  usdtBonus: '0',
                  recommended: false,
                },
              ],
            })
          }
        >
          <Plus aria-hidden />
          {t('Add a pack')}
        </Button>
      </div>

      <div className='flex flex-col gap-3'>
        <SubHeading
          title={t('Card cost')}
          hint={t(
            'What suppliers charged for videos paid with cards. Videos whose cards were returned are left out.'
          )}
        />
        <VideoCardCostOverview />
      </div>

      <div className='flex flex-col gap-3'>
        <SubHeading
          title={t('Validity')}
          hint={t(
            'How long new cards last. Cards already handed out keep their own date.'
          )}
        />
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='video-card-purchase-days'>
              {t('Purchased cards (days)')}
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
              {t('Gifted cards (days)')}
            </Label>
            <Input
              id='video-card-gift-days'
              inputMode='numeric'
              value={draft.giftDays}
              onChange={(event) => update({ giftDays: event.target.value })}
            />
          </div>
        </div>
      </div>

      <div className='flex flex-col gap-3'>
        <SubHeading
          title={t('Give or take back cards')}
          hint={t(
            'Takes effect at once, without saving. Taking back removes unused cards only.'
          )}
        />
        <GrantCardsForm onDone={props.onSaved} />
      </div>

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
 * Video cards: who is in the internal test, which per-video models the cards
 * pay for and at how many cards, the packs on offer and handing cards out.
 */
export function VideoCardSettingsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: VIDEO_CARD_SETTINGS_QUERY_KEY,
    queryFn: getVideoCardSettings,
  })
  const settings = query.data?.success ? query.data.data : undefined
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: VIDEO_CARD_SETTINGS_QUERY_KEY,
    })
    void queryClient.invalidateQueries({ queryKey: VIDEO_CARDS_QUERY_KEY })
    void queryClient.invalidateQueries({ queryKey: VIDEO_CARD_COSTS_QUERY_KEY })
  }

  return (
    <SettingsSection title={t('Video cards')}>
      {settings ? (
        <SettingsEditor
          // A saved form starts again from what the server kept.
          key={query.dataUpdatedAt}
          settings={settings}
          onSaved={refresh}
        />
      ) : (
        <Skeleton className='h-64 w-full' />
      )}
    </SettingsSection>
  )
}
