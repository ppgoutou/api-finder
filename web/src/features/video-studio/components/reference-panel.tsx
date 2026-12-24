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
import { ImagePlus, Plus } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { ASSET_ACCEPT } from '../constants'
import { labelReferences } from '../lib/draft'
import { localizeMentions } from '../lib/mention-names'
import type { StudioAsset } from '../types'
import { AssetThumb } from './asset-thumb'

interface AddTileProps {
  label: string
  accept: string
  multiple?: boolean
  /** Shown under the icon in place of the label, which is still read out. */
  note?: ReactNode
  onFiles: (files: File[]) => void
}

/** Dashed tile that opens the file picker. */
function AddTile(props: AddTileProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        variant='plain'
        size='inline'
        type='button'
        onClick={() => inputRef.current?.click()}
        className='border-border text-muted-foreground hover:border-primary hover:text-primary text-caption flex h-17 min-w-17 shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-2.5 transition-colors'
        title={props.note ? t('Drop or paste to upload') : undefined}
      >
        {props.multiple ? (
          <Plus className='size-4' aria-hidden />
        ) : (
          <ImagePlus className='size-4' aria-hidden />
        )}
        <span className={props.note ? 'sr-only' : undefined}>
          {props.label}
        </span>
        {props.note}
      </Button>
      <input
        ref={inputRef}
        type='file'
        hidden
        accept={props.accept}
        multiple={props.multiple}
        aria-label={props.label}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length) props.onFiles(files)
        }}
      />
    </>
  )
}

/**
 * Up to this many references sit beside the prompt; more move to their own
 * row above it (see ComposerCard's stacked).
 */
export const REFERENCES_BESIDE_PROMPT = 3

interface ReferencePanelProps {
  references: StudioAsset[]
  onAddFiles: (files: File[]) => void
  onRemove: (asset: StudioAsset) => void
  /** How many files the model takes, shown on the tile that adds them. */
  counts?: ReactNode
  /** File types the picker offers; images, videos and audio by default. */
  accept?: string
}

/** Reference mode: images, videos and audio, each labeled with its token. */
export function ReferencePanel(props: ReferencePanelProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const accept = props.accept ?? Object.values(ASSET_ACCEPT).join(',')
  return (
    <div className='flex gap-2 overflow-x-auto pb-1'>
      <AddTile
        label={t('References')}
        accept={accept}
        multiple
        note={props.counts}
        onFiles={props.onAddFiles}
      />
      {labelReferences(props.references).map(({ asset, token }) => (
        <AssetThumb
          key={asset.id}
          asset={asset}
          label={localizeMentions(`@${token}`, language)}
          onRemove={() => props.onRemove(asset)}
        />
      ))}
    </div>
  )
}

interface FramePanelProps {
  /** With the last frame, the video moves from the first one to it. */
  withLastFrame: boolean
  firstFrame?: StudioAsset
  lastFrame?: StudioAsset
  onSetFrame: (slot: 'first' | 'last', file: File) => void
  onRemoveFrame: (slot: 'first' | 'last') => void
}

/** Image and frames modes: the first frame, and the last one when used. */
export function FramePanel(props: FramePanelProps) {
  const { t } = useTranslation()
  const slots = [
    {
      slot: 'first' as const,
      label: t('First frame'),
      asset: props.firstFrame,
    },
    { slot: 'last' as const, label: t('Last frame'), asset: props.lastFrame },
  ]
  return (
    <div className='flex gap-2'>
      {slots
        .filter((entry) => props.withLastFrame || entry.slot === 'first')
        .map((entry) =>
          entry.asset ? (
            <AssetThumb
              key={entry.slot}
              asset={entry.asset}
              label={entry.label}
              onRemove={() => props.onRemoveFrame(entry.slot)}
            />
          ) : (
            <AddTile
              key={entry.slot}
              label={entry.label}
              accept={ASSET_ACCEPT.image}
              onFiles={(files) => props.onSetFrame(entry.slot, files[0])}
            />
          )
        )}
    </div>
  )
}
