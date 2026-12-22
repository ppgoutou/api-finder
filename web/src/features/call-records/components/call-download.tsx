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
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { getTaskArtifacts } from '@/features/usage-logs/api'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import { taskRetention } from '@/features/video-studio/lib/work-retention'
import { saveFileInParts } from '@/hooks/use-segmented-download'

import type { CallRecord } from '../types'

/** Downloads a finished call's video or image; its address is read on click. */
export function CallDownload(props: { record: CallRecord; now: number }) {
  const { t } = useTranslation()
  const [percent, setPercent] = useState<number | null>(null)
  const running = useRef<AbortController | null>(null)
  const { task, kind } = props.record

  useEffect(() => () => running.current?.abort(), [])

  if (task?.status !== TASK_STATUS.SUCCESS || task.result_discarded) return null
  if (taskRetention(task, props.now)?.state === 'expired') {
    return <span className='text-muted-foreground'>{t('Expired')}</span>
  }

  const download = async () => {
    const controller = new AbortController()
    running.current = controller
    setPercent(0)
    try {
      const result = await getTaskArtifacts(task.task_id)
      const url =
        result.artifacts.find((artifact) => artifact.content_url)
          ?.content_url ?? result.legacyContentUrl
      if (!url) throw new Error('The call has no file')
      await saveFileInParts(
        url,
        // An image is named by its own type once it is read.
        kind === 'video' ? `${task.task_id}.mp4` : task.task_id,
        { signal: controller.signal, onProgress: setPercent }
      )
    } catch {
      if (!controller.signal.aborted) {
        toast.error(t('Download failed. Open the details to try again.'))
      }
    } finally {
      running.current = null
      setPercent(null)
    }
  }

  return (
    <Button
      type='button'
      variant='link'
      size='inline'
      className='tabular-nums'
      disabled={percent !== null}
      aria-busy={percent !== null}
      onClick={() => void download()}
    >
      {percent === null ? t('Download') : `${percent}%`}
    </Button>
  )
}
