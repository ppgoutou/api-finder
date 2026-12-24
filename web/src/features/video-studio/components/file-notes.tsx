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
import { Image as ImageIcon, Music, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { countReferences, excessReferences } from '../lib/draft'
import type { AssetKind, StudioAsset } from '../types'

interface ReferenceCountsProps {
  references: StudioAsset[]
  limits: Readonly<Record<AssetKind, number>>
}

/**
 * How many reference files the model takes and how many are added, as an
 * icon per kind; the numbers alone say the limit until a file is added.
 */
export function ReferenceCounts(props: ReferenceCountsProps) {
  const { t } = useTranslation()
  const used = countReferences(props.references)
  // A kind the model takes none of is shown only while files of it are added.
  const kinds = (
    [
      { kind: 'image', label: t('Image'), icon: ImageIcon },
      { kind: 'video', label: t('Video'), icon: Video },
      { kind: 'audio', label: t('Audio'), icon: Music },
    ] as const
  ).filter(({ kind }) => props.limits[kind] > 0 || used[kind] > 0)

  return (
    <span className='text-caption flex items-center gap-2 tabular-nums'>
      {kinds.map((entry) => {
        const count = used[entry.kind]
        const limit = props.limits[entry.kind]
        return (
          <span
            key={entry.kind}
            title={`${entry.label} ${count}/${limit}`}
            className={cn(
              'inline-flex items-center gap-1',
              count > limit && 'text-destructive font-medium'
            )}
          >
            <entry.icon className='size-3.5' aria-hidden />
            <span aria-hidden>{count > 0 ? `${count}/${limit}` : limit}</span>
            <span className='sr-only'>
              {entry.label} {count}/{limit}
            </span>
          </span>
        )
      })}
    </span>
  )
}

interface ReferenceOverflowProps extends ReferenceCountsProps {
  onRemoveExtra: () => void
  /** A model that takes all the files, when the picked one does not. */
  switchTo?: { label: string; onSwitch: () => void }
}

/** The ways out when more files are added than the model takes. */
export function ReferenceOverflow(props: ReferenceOverflowProps) {
  const { t } = useTranslation()
  if (excessReferences(props.references, props.limits).length === 0) return null
  return (
    <span className='inline-flex flex-wrap items-center gap-x-3 gap-y-1'>
      <Button
        type='button'
        variant='link'
        size='inline'
        className='text-destructive font-medium'
        onClick={props.onRemoveExtra}
      >
        {t('Remove the extra files')}
      </Button>
      {props.switchTo && (
        <Button
          type='button'
          variant='link'
          size='inline'
          className='font-medium'
          onClick={props.switchTo.onSwitch}
        >
          {t('Switch to {{model}}', { model: props.switchTo.label })}
        </Button>
      )}
    </span>
  )
}

/** Why files could not be uploaded, spelled out instead of on hover. */
export function FileProblems(props: { assets: readonly StudioAsset[] }) {
  const problems = [
    ...new Set(
      props.assets.flatMap((asset) =>
        asset.status === 'error' && asset.error ? [asset.error] : []
      )
    ),
  ]
  if (problems.length === 0) return null
  return (
    <div role='alert' className='text-destructive flex flex-col'>
      {problems.map((problem) => (
        <span key={problem}>{problem}</span>
      ))}
    </div>
  )
}
