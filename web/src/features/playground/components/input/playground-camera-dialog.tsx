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
import { CameraIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'

import { captureVideoFrame } from '../../lib/input/attachment-utils'

type PlaygroundCameraDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCapture: (file: File) => void
}

/**
 * Shows the computer's camera and takes one photo. Phones skip this and open
 * their own camera from the file input instead.
 */
export function PlaygroundCameraDialog(props: PlaygroundCameraDialogProps) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!props.open) return
    let active = true
    let opened: MediaStream | null = null
    setFailed(false)
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: false })
      .then((media) => {
        opened = media
        if (!active) {
          for (const track of media.getTracks()) track.stop()
          return
        }
        setStream(media)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      for (const track of opened?.getTracks() ?? []) track.stop()
      setStream(null)
    }
  }, [props.open])

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream
  }, [stream])

  const handleCapture = async () => {
    if (!stream) return
    try {
      props.onCapture(await captureVideoFrame(stream, 'photo'))
      props.onOpenChange(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Take photo')}
      footer={
        <Button disabled={!stream} onClick={handleCapture}>
          <CameraIcon />
          {t('Capture')}
        </Button>
      }
    >
      {failed ? (
        <p className='text-muted-foreground py-8 text-center text-sm'>
          {t(
            'The camera could not be opened. Allow camera access in your browser and try again.'
          )}
        </p>
      ) : (
        <video
          ref={videoRef}
          aria-label={t('Camera preview')}
          autoPlay
          className='bg-muted aspect-video w-full rounded-lg object-cover'
          muted
          playsInline
        />
      )}
    </Dialog>
  )
}
