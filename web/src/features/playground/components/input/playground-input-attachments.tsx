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
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  PromptInputAttachment,
  PromptInputAttachments,
  PromptInputHeader,
  usePromptInputAttachments,
} from '@/components/ai-elements/prompt-input'

import { getAttachmentKind } from '../../lib/input/attachment-utils'

type PlaygroundInputAttachmentsProps = {
  /** Whether the selected model reads images. */
  imageInput: boolean
}

/**
 * The files waiting to go with the next message. Whatever came in by menu,
 * drop or paste, a file the chat cannot send leaves the list with a notice:
 * any file that is neither an image nor text, and images while the model
 * reads text only.
 */
export function PlaygroundInputAttachments(
  props: PlaygroundInputAttachmentsProps
) {
  const { t } = useTranslation()
  const attachments = usePromptInputAttachments()

  useEffect(() => {
    const unsupported = attachments.files.filter(
      (file) => getAttachmentKind(file) === null
    )
    const unreadable = props.imageInput
      ? []
      : attachments.files.filter((file) => getAttachmentKind(file) === 'image')
    for (const file of [...unsupported, ...unreadable]) {
      attachments.remove(file.id)
    }
    if (unsupported.length > 0) {
      toast.error(t('Only images and text files can be attached for now.'), {
        description: unsupported.map((file) => file.filename).join(', '),
      })
    }
    if (unreadable.length > 0) {
      toast.error(t('This model reads text only, so the images were removed.'))
    }
  }, [attachments, props.imageInput, t])

  if (attachments.files.length === 0) return null

  return (
    <PromptInputHeader className='px-4 pt-3'>
      <PromptInputAttachments>
        {(file) => <PromptInputAttachment data={file} />}
      </PromptInputAttachments>
    </PromptInputHeader>
  )
}
