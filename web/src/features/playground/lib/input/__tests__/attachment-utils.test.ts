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
import { describe, expect, test } from 'vitest'

import {
  MAX_TEXT_ATTACHMENT_CHARS,
  canModelReadImages,
  getAttachmentKind,
  toMessageAttachments,
} from '../attachment-utils'

function textDataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text)
  return `data:text/plain;base64,${btoa(String.fromCharCode(...bytes))}`
}

describe('getAttachmentKind', () => {
  test('a source file the browser labels as video is sent as text', () => {
    expect(
      getAttachmentKind({ filename: 'app.ts', mediaType: 'video/mp2t' })
    ).toBe('text')
  })

  test('a PNG picture is sent as an image', () => {
    expect(
      getAttachmentKind({ filename: 'shot.png', mediaType: 'image/png' })
    ).toBe('image')
  })

  test('a PDF cannot be attached yet', () => {
    expect(
      getAttachmentKind({ filename: 'doc.pdf', mediaType: 'application/pdf' })
    ).toBeNull()
  })
})

describe('canModelReadImages', () => {
  test('a model tagged vision reads images', () => {
    expect(canModelReadImages({ tags: 'Chat, Vision' })).toBe(true)
  })

  test('a model without the tag or an image modality reads text only', () => {
    expect(canModelReadImages({ tags: 'chat,fast' })).toBe(false)
    expect(canModelReadImages({})).toBe(false)
  })

  test('a model declaring image input reads images without the tag', () => {
    expect(canModelReadImages({ input_modalities: ['text', 'image'] })).toBe(
      true
    )
  })
})

describe('toMessageAttachments', () => {
  test('a UTF-8 text file is kept as its decoded text', () => {
    const result = toMessageAttachments([
      {
        type: 'file',
        filename: '笔记.md',
        mediaType: 'text/markdown',
        url: textDataUrl('镜头一：海边日落'),
      },
    ])

    expect(result.attachments).toEqual([
      { kind: 'text', name: '笔记.md', text: '镜头一：海边日落' },
    ])
    expect(result.truncated).toEqual([])
  })

  test('a text file over the limit is cut and reported by name', () => {
    const result = toMessageAttachments([
      {
        type: 'file',
        filename: 'long.txt',
        mediaType: 'text/plain',
        url: textDataUrl('a'.repeat(MAX_TEXT_ATTACHMENT_CHARS + 5)),
      },
    ])

    expect(result.attachments[0].text).toHaveLength(MAX_TEXT_ATTACHMENT_CHARS)
    expect(result.truncated).toEqual(['long.txt'])
  })

  test('an image keeps its data URL', () => {
    const url = 'data:image/png;base64,iVBORw0KGgo='
    const result = toMessageAttachments([
      { type: 'file', filename: 'a.png', mediaType: 'image/png', url },
    ])

    expect(result.attachments).toEqual([{ kind: 'image', name: 'a.png', url }])
  })
})
