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
import { Copy, Image as ImageIcon, Maximize } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { QuickTopupDialog } from '@/features/wallet/components/quick-topup-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { trackEvent } from '@/lib/analytics'
import { formatNumber } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

import {
  ASSET_ACCEPT,
  DEFAULT_IMAGE_SIZE,
  STUDIO_IMAGE_SIZES,
  STUDIO_MAX_IMAGE_COUNT,
} from '../constants'
import { assetKindOf, useAssetUploader } from '../hooks/use-asset-uploader'
import { useImageGeneration } from '../hooks/use-image-generation'
import { useStudioBalance } from '../hooks/use-studio-balance'
import { useStudioDraft } from '../hooks/use-studio-draft'
import { useStudioImageModels } from '../hooks/use-studio-models'
import { useStudioImagePrice } from '../hooks/use-studio-price'
import {
  findStudioModel,
  labelReferences,
  replacementModel,
} from '../lib/draft'
import { markDraftSubmitted } from '../lib/draft-storage'
import {
  buildImageRequests,
  fitPluginImageShape,
  validateImageDraft,
  type ImageDraft,
} from '../lib/image-draft'
import { localizeMentions } from '../lib/mention-names'
import {
  composerHintIds,
  PROMPT_TOO_LONG,
  promptGuide,
  promptLength,
} from '../lib/prompt-guide'
import type { StudioDraft } from '../types'
import { ChoiceMenu } from './choice-menu'
import { ComposerCard } from './composer-card'
import { FileProblems } from './file-notes'
import { ModelMenu } from './model-menu'
import { PromptInput, type PromptInputHandle } from './prompt-input'
import { RatioIcon } from './ratio-picker'
import { RecentDrafts } from './recent-drafts'
import { REFERENCES_BESIDE_PROMPT, ReferencePanel } from './reference-panel'
import { StudioCost, StudioShortfallBadge } from './studio-cost'
import { UnavailableModelNotice } from './unavailable-model-notice'

interface ImageComposerProps {
  /** Called as soon as a submission starts, when its cards already show. */
  onSubmitted?: () => void
  /** Model picked on entry, such as from a pricing card's try button. */
  initialModel?: string
  /** A past image loaded back for editing; takes over the initial model. */
  initialDraft?: Partial<StudioDraft>
  initialSize?: string
}

const SUBMIT_LOCK_MS = 1500

/** Prompt box for image generation: reference images, model, size, count. */
export function ImageComposer(props: ImageComposerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const studio = useStudioDraft('image', {
    draft: props.initialDraft,
    model: props.initialModel,
    size: props.initialSize,
  })
  const models = useStudioImageModels()
  const upload = useAssetUploader()
  const generate = useImageGeneration()
  // Kept as "2048x2048", or for a plugin model as "2K 16:9", "2K" or "16:9".
  const shapeParts = studio.size?.split(' ') ?? []
  const size =
    STUDIO_IMAGE_SIZES.find((option) => option.value === studio.size)?.value ??
    DEFAULT_IMAGE_SIZE
  const pluginSize = shapeParts.find((part) => !part.includes(':')) ?? ''
  const pluginRatio = shapeParts.find((part) => part.includes(':')) ?? ''
  const setPluginShape = (nextSize: string, nextRatio: string) =>
    studio.setSize([nextSize, nextRatio].filter(Boolean).join(' '))
  // A second click right after the first one is taken for the same click; the
  // next request may start while this one is still running.
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [topupOpen, setTopupOpen] = useState(false)
  const unlockTimer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(unlockTimer.current), [])
  const model = findStudioModel(models, studio.draft.model)
  const unavailable = model?.unavailable === true
  const plugin = model?.plugin
  const shape = plugin
    ? fitPluginImageShape(plugin, pluginSize, pluginRatio)
    : { size }
  const draft: ImageDraft = {
    model: model?.name ?? '',
    prompt: studio.draft.prompt,
    ...shape,
    count: Math.min(studio.draft.count, STUDIO_MAX_IMAGE_COUNT),
    references: studio.draft.references,
  }
  const price = useStudioImagePrice(draft.model, draft.size, draft.count)
  const balance = useStudioBalance(price?.costUSD ?? null)
  const insufficient = balance.shortfallUSD !== null
  let problem = model
    ? validateImageDraft(draft, plugin)
    : 'No image model is available'
  const guide = promptGuide(model?.name, model?.promptMaxLength)
  const hintId = useId()
  const promptRef = useRef<PromptInputHandle>(null)
  if (!problem && model && promptLength(draft.prompt) > guide.maxLength) {
    problem = PROMPT_TOO_LONG
  }
  if (unavailable) {
    problem =
      'This model is temporarily unavailable and under maintenance. Please switch to another model.'
  }
  const takesReferences =
    plugin?.maxReferences !== 0 || draft.references.length > 0
  const mentionTip = t(
    'Type @ to mention an uploaded image, e.g. put the character in @{{image}} on a beach.',
    {
      image: localizeMentions(
        '@图片1',
        i18n.resolvedLanguage || i18n.language
      ).slice(1),
    }
  )
  const problemParams = { max: formatNumber(guide.maxLength, locale) }

  const addReferences = (files: File[]) => {
    const images = files.filter((file) => assetKindOf(file) === 'image')
    if (images.length < files.length) {
      toast.error(t('Unsupported file type. Upload a JPG, PNG or WebP image.'))
    }
    for (const file of images) upload(file, 'image', studio.putReference)
  }

  const submit = async () => {
    if (problem) {
      toast.error(t(problem, problemParams))
      return
    }
    if (justSubmitted) return
    if (insufficient) {
      trackEvent('insufficient_balance', { kind: 'image' })
      setTopupOpen(true)
      return
    }
    setJustSubmitted(true)
    unlockTimer.current = window.setTimeout(
      () => setJustSubmitted(false),
      SUBMIT_LOCK_MS
    )
    markDraftSubmitted('image', userId, draft.prompt)
    // Cleared at once, not after the images come back, so a prompt typed
    // while they are drawn is kept; a failed request stays as a retry card.
    studio.clear()
    props.onSubmitted?.()
    await generate(buildImageRequests(draft, plugin), draft.count)
    balance.refresh()
  }

  return (
    <>
      <ComposerCard
        stacked={draft.references.length > REFERENCES_BESIDE_PROMPT}
        prompt={draft.prompt}
        guide={guide}
        hintId={hintId}
        hasContent={draft.prompt !== '' || draft.references.length > 0}
        restoredAt={studio.restoredAt}
        drafts={<RecentDrafts kind='image' onRestore={studio.restore} />}
        saved={studio.stored}
        onClear={studio.clear}
        onFiles={addReferences}
        onMention={
          takesReferences ? () => promptRef.current?.startMention() : undefined
        }
        mentionTip={takesReferences ? mentionTip : undefined}
        files={<FileProblems assets={draft.references} />}
        toolbar={
          <>
            {model && (
              <ModelMenu
                label={t('Model')}
                value={model.name}
                fallbackIcon={ImageIcon}
                options={models.map((option) => ({
                  value: option.name,
                  label: option.label ?? option.name,
                  icon: option.icon,
                  recommended: option.recommended,
                  unavailableLabel: option.unavailable
                    ? t('Under maintenance')
                    : undefined,
                }))}
                onChange={(name) => studio.update({ model: name })}
              />
            )}
            {!plugin && (
              <ChoiceMenu
                label={t('Size')}
                value={size}
                options={STUDIO_IMAGE_SIZES.map((option) => ({
                  value: option.value,
                  label: `${option.ratio} · ${option.value.replace('x', '×')}`,
                  icon: <Maximize className='size-3.5' aria-hidden />,
                }))}
                onChange={studio.setSize}
              />
            )}
            {plugin && plugin.resolutions.length > 0 && (
              <ChoiceMenu
                label={t('Resolution')}
                value={shape.size}
                options={plugin.resolutions.map((value) => ({
                  value,
                  label: value,
                  icon: <Maximize className='size-3.5' aria-hidden />,
                }))}
                onChange={(value) => setPluginShape(value, pluginRatio)}
              />
            )}
            {plugin && plugin.ratios.length > 0 && (
              <ChoiceMenu
                label={t('Aspect ratio')}
                value={draft.ratio ?? ''}
                options={plugin.ratios.map((value) => ({
                  value,
                  label: value,
                  icon: <RatioIcon ratio={value} />,
                }))}
                onChange={(value) => setPluginShape(pluginSize, value)}
              />
            )}
            <ChoiceMenu
              label={t('Images')}
              value={String(draft.count)}
              triggerText={`×${draft.count}`}
              options={Array.from(
                { length: STUDIO_MAX_IMAGE_COUNT },
                (_, index) => ({
                  value: String(index + 1),
                  label: t('{{count}} images', { count: index + 1 }),
                  icon: <Copy className='size-3.5' aria-hidden />,
                })
              )}
              onChange={(count) => studio.update({ count: Number(count) })}
            />
          </>
        }
        action={
          <>
            <StudioCost
              price={price}
              detail={[draft.size.replace('x', '×'), draft.ratio]
                .filter(Boolean)
                .join(' · ')
                .concat(` × ${draft.count}`)}
              shortfallUSD={balance.shortfallUSD}
              onTopUp={() => setTopupOpen(true)}
            />
            <div className='relative max-md:flex-1'>
              <Button
                type='button'
                size='xl'
                className='max-md:w-full'
                onClick={submit}
                disabled={justSubmitted || unavailable}
                title={
                  problem ? t(problem, problemParams) : t('Generate image')
                }
              >
                <ImageIcon aria-hidden />
                {insufficient ? t('Top up and generate') : t('Generate image')}
              </Button>
              <StudioShortfallBadge shortfallUSD={balance.shortfallUSD} />
            </div>
          </>
        }
        notice={
          model &&
          unavailable && (
            <UnavailableModelNotice
              reason={model.unavailableReason}
              replacement={replacementModel(models, model)?.name}
              onSwitch={(name) => studio.update({ model: name })}
            />
          )
        }
      >
        {takesReferences && (
          <ReferencePanel
            references={draft.references}
            accept={ASSET_ACCEPT.image}
            onAddFiles={addReferences}
            onRemove={studio.removeReference}
          />
        )}
        <PromptInput
          ref={promptRef}
          value={draft.prompt}
          onChange={(prompt) => studio.update({ prompt })}
          mentions={labelReferences(draft.references).map(
            ({ asset, token }) => ({
              token,
              fileName: asset.fileName,
              preview: { kind: 'image' as const, url: asset.previewUrl },
            })
          )}
          placeholder={t('Describe the image you want to create')}
          placeholderExample={mentionTip}
          examples={[
            t(
              'A cozy cabin in a snowy forest at dusk, warm light in the windows, watercolor style'
            ),
            t(
              'Product photo of a white sneaker on a pastel background, soft studio lighting'
            ),
            t(
              'Portrait of an old fisherman with a weathered face, dramatic side light, 85mm'
            ),
            t(
              'Isometric illustration of a tiny floating island with a lighthouse'
            ),
          ]}
          onSubmit={submit}
          label={t('Image prompt')}
          describedBy={composerHintIds(hintId)}
          guide={guide}
        />
      </ComposerCard>
      {topupOpen && (
        <QuickTopupDialog
          open
          onOpenChange={setTopupOpen}
          shortfallUSD={balance.shortfallUSD}
          returnPage='studio'
        />
      )}
    </>
  )
}
