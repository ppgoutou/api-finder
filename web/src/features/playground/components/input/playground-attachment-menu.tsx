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
import { PaperclipIcon } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  PromptInputButton,
  usePromptInputAttachments,
} from '@/components/ai-elements/prompt-input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import { ATTACHMENT_ACTIONS, type AttachmentActionId } from '../../lib'
import {
  IMAGE_FILE_ACCEPT,
  TEXT_FILE_ACCEPT,
  canCaptureScreen,
  captureScreenImage,
} from '../../lib/input/attachment-utils'
import { PlaygroundCameraDialog } from './playground-camera-dialog'

type PlaygroundAttachmentMenuProps = {
  disabled?: boolean
  /** Whether the selected model reads images. */
  imageInput: boolean
}

/**
 * The paperclip menu: text files for every model; photos, screenshots and
 * camera shots only for a model that reads images.
 */
export function PlaygroundAttachmentMenu(props: PlaygroundAttachmentMenuProps) {
  const { t } = useTranslation()
  const attachments = usePromptInputAttachments()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const photoInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const screenCapture = canCaptureScreen()
  const actions = ATTACHMENT_ACTIONS.filter(
    (item) => item.action !== 'take-screenshot' || screenCapture
  )

  const handlePicked = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.currentTarget.files
    if (files?.length) attachments.add(files)
    // Picking the same file again must fire another change.
    event.currentTarget.value = ''
  }

  const handleScreenshot = async () => {
    try {
      attachments.add([await captureScreenImage()])
    } catch (error) {
      // Closing the screen picker is not a failure.
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        return
      }
      toast.error(t('The screenshot could not be taken.'))
    }
  }

  const handleAction = (action: AttachmentActionId) => {
    if (action === 'upload-file') fileInputRef.current?.click()
    if (action === 'upload-photo') photoInputRef.current?.click()
    if (action === 'take-screenshot') void handleScreenshot()
    if (action === 'take-photo') {
      // A phone opens its own camera from the file input.
      const touch = window.matchMedia?.('(pointer: coarse)').matches
      if (touch) cameraInputRef.current?.click()
      else setCameraOpen(true)
    }
  }

  const fileInputs: {
    ref: RefObject<HTMLInputElement | null>
    accept: string
    label: string
    capture?: 'environment'
  }[] = [
    {
      ref: fileInputRef,
      accept: props.imageInput
        ? `${TEXT_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`
        : TEXT_FILE_ACCEPT,
      label: t('Upload file'),
    },
    { ref: photoInputRef, accept: IMAGE_FILE_ACCEPT, label: t('Upload photo') },
    {
      ref: cameraInputRef,
      accept: 'image/*',
      label: t('Take photo'),
      capture: 'environment',
    },
  ]

  return (
    <>
      {fileInputs.map((input) => (
        <input
          key={input.label}
          ref={input.ref}
          accept={input.accept}
          aria-label={input.label}
          capture={input.capture}
          className='hidden'
          multiple={!input.capture}
          onChange={handlePicked}
          tabIndex={-1}
          type='file'
        />
      ))}
      <Tooltip>
        <DropdownMenu>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <PromptInputButton
                    aria-label={t('Attach')}
                    className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                    disabled={props.disabled}
                    variant='ghost'
                  />
                }
              >
                <PaperclipIcon size={16} />
              </DropdownMenuTrigger>
            }
          />
          <TooltipContent>
            <p>{t('Attach')}</p>
          </TooltipContent>
          <DropdownMenuContent align='start' className='max-w-64'>
            {actions.map(({ action, icon: Icon, label, image }) => (
              <DropdownMenuItem
                key={action}
                disabled={image && !props.imageInput}
                onClick={() => handleAction(action)}
              >
                <Icon className='mr-2' size={16} />
                {t(label)}
              </DropdownMenuItem>
            ))}
            {!props.imageInput && (
              <p className='text-muted-foreground px-1.5 py-1 text-xs'>
                {t(
                  'This model reads text only. Pick a model that reads images to send pictures.'
                )}
              </p>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </Tooltip>
      <PlaygroundCameraDialog
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        onCapture={(file) => attachments.add([file])}
      />
    </>
  )
}
