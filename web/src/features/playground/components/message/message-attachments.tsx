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
import { FileTextIcon, ImageIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { MessageAttachment } from '../../types'

type MessageAttachmentsProps = {
  attachments: MessageAttachment[]
}

/**
 * The files a user message was sent with: images as thumbnails while the page
 * is open, by name after a reload; text files by name.
 */
export function MessageAttachments(props: MessageAttachmentsProps) {
  const { t } = useTranslation()

  return (
    <ul className='mb-2 flex max-w-full flex-wrap gap-2'>
      {props.attachments.map((attachment) => (
        <li key={`${attachment.kind}:${attachment.name}`}>
          {attachment.kind === 'image' && attachment.url ? (
            <img
              alt={attachment.name}
              className='bg-muted size-24 rounded-lg border object-cover'
              src={attachment.url}
            />
          ) : (
            <span
              className='bg-muted/60 text-muted-foreground flex h-8 max-w-56 items-center gap-1.5 rounded-md border px-2 text-xs'
              title={
                attachment.kind === 'image'
                  ? t('Images are not kept in this browser after a reload.')
                  : attachment.name
              }
            >
              {attachment.kind === 'image' ? (
                <ImageIcon aria-hidden='true' className='size-3.5 shrink-0' />
              ) : (
                <FileTextIcon
                  aria-hidden='true'
                  className='size-3.5 shrink-0'
                />
              )}
              <span className='truncate'>{attachment.name}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
