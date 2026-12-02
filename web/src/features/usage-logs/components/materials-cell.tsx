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
import { useNavigate } from '@tanstack/react-router'
import { Wand2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { handoffFromMaterials } from '../lib/make-same'
import type { RequestMaterials } from '../types'

const KIND_LABELS: Record<string, string> = {
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  first_frame: 'First frame',
  last_frame: 'Last frame',
  file: 'File',
}

function kindLabelKey(kind: string): string {
  return KIND_LABELS[kind] ?? 'File'
}

function isImageKind(kind: string): boolean {
  return kind === 'image' || kind === 'first_frame' || kind === 'last_frame'
}

interface MaterialsCellProps {
  materials: RequestMaterials
  /** Model the request was made with. */
  model: string
  /** API path of the request, telling image from video generation. */
  requestPath?: string
}

/**
 * The prompt and reference files of a generation request, shown to admins
 * in the usage logs. The cell previews them; the dialog lists everything.
 */
export function MaterialsCell(props: MaterialsCellProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const references = props.materials.references ?? []
  const counts = new Map<string, number>()
  for (const reference of references) {
    counts.set(reference.kind, (counts.get(reference.kind) ?? 0) + 1)
  }
  const summary = [...counts.entries()]
    .map(([kind, count]) => `${t(kindLabelKey(kind))} ${count}`)
    .join(' · ')

  return (
    <>
      <Button
        variant='ghost'
        className='h-auto max-w-[220px] flex-col items-start gap-0.5 px-1 py-0.5 text-left whitespace-normal'
        onClick={() => setOpen(true)}
        aria-label={t('View materials')}
      >
        <span className='line-clamp-2 text-xs break-all'>
          {props.materials.prompt || '-'}
        </span>
        {summary && (
          <span className='text-muted-foreground text-micro'>{summary}</span>
        )}
      </Button>
      <MaterialsDialog
        materials={props.materials}
        model={props.model}
        requestPath={props.requestPath}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

interface MaterialsDialogProps {
  materials: RequestMaterials
  model: string
  requestPath?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

function MaterialsDialog(props: MaterialsDialogProps) {
  const { t } = useTranslation()
  const references = props.materials.references ?? []
  const prompt = props.materials.prompt ?? ''
  const navigate = useNavigate()
  const setHandoff = useStudioHandoff((state) => state.set)
  const makeSame = () => {
    const handoff = handoffFromMaterials(
      props.materials,
      props.model,
      props.requestPath
    )
    setHandoff(handoff)
    props.onOpenChange(false)
    void navigate({ to: '/video-studio', search: { kind: handoff.kind } })
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Materials')}
      description={t(
        'The prompt and reference files this request was sent with'
      )}
      contentClassName='sm:max-w-2xl'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <Button onClick={makeSame} disabled={!prompt}>
          <Wand2 aria-hidden />
          {t('Make the same')}
        </Button>
      }
    >
      <section className='space-y-2'>
        <div className='flex items-center justify-between'>
          <h3 className='text-sm font-semibold'>{t('Prompt')}</h3>
          {prompt && <CopyButton value={prompt} size='sm' />}
        </div>
        <p className='bg-muted/50 max-h-60 overflow-y-auto rounded-md border p-3 text-sm leading-relaxed break-words whitespace-pre-wrap'>
          {prompt || '-'}
        </p>
      </section>
      <section className='space-y-2'>
        <h3 className='text-sm font-semibold'>
          {t('Reference files')} ({references.length})
        </h3>
        {references.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {t('No reference files')}
          </p>
        )}
        <ul className='space-y-2'>
          {references.map((reference) => (
            <li
              key={reference.url}
              className='flex items-center gap-3 rounded-md border p-2'
            >
              {isImageKind(reference.kind) ? (
                <ReferenceThumbnail url={reference.url} />
              ) : (
                <span className='bg-muted text-muted-foreground text-micro flex size-12 shrink-0 items-center justify-center rounded'>
                  {t(kindLabelKey(reference.kind))}
                </span>
              )}
              <div className='min-w-0 flex-1'>
                <div className='text-muted-foreground text-xs'>
                  {t(kindLabelKey(reference.kind))}
                </div>
                <a
                  href={reference.url}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='text-primary block truncate text-xs hover:underline'
                >
                  {reference.url}
                </a>
              </div>
              <CopyButton value={reference.url} size='sm' />
            </li>
          ))}
        </ul>
        {(props.materials.inline_files ?? 0) > 0 && (
          <p className='text-muted-foreground text-xs'>
            {t('{{count}} inline files are not shown', {
              count: props.materials.inline_files,
            })}
          </p>
        )}
        {props.materials.truncated && (
          <p className='text-muted-foreground text-xs'>
            {t('Some materials were cut off because they were too long')}
          </p>
        )}
      </section>
    </Dialog>
  )
}

/**
 * An image reference's thumbnail. Once the file is gone (deleted by whoever
 * hosted it, or past its retention) it reads as unavailable instead of a
 * broken image.
 */
function ReferenceThumbnail(props: { url: string }) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className='bg-muted text-muted-foreground text-micro flex size-12 shrink-0 items-center justify-center rounded text-center'>
        {t('File unavailable')}
      </span>
    )
  }
  return (
    <img
      src={props.url}
      alt=''
      loading='lazy'
      onError={() => setFailed(true)}
      className='bg-muted size-12 shrink-0 rounded object-cover'
    />
  )
}
