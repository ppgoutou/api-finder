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
import type { FileUIPart } from 'ai'

import type { MessageAttachment } from '../../types'

/** Largest file one message may carry, in bytes. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
/** Most files one message may carry. */
export const MAX_ATTACHMENTS = 6
/** Characters of a text file sent to the model; the rest is cut off. */
export const MAX_TEXT_ATTACHMENT_CHARS = 30_000
/** The model tag an administrator sets on a model that reads images. */
export const IMAGE_INPUT_TAG = 'vision'

const IMAGE_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const TEXT_EXTENSIONS = [
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'log',
  'srt',
  'vtt',
  'html',
  'htm',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'go',
  'java',
  'kt',
  'swift',
  'rb',
  'php',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'rs',
  'sh',
  'sql',
]

export const IMAGE_FILE_ACCEPT = IMAGE_MEDIA_TYPES.join(',')
export const TEXT_FILE_ACCEPT = TEXT_EXTENSIONS.map((ext) => `.${ext}`).join(
  ','
)

type AttachmentFile = Pick<FileUIPart, 'mediaType' | 'filename'>

/**
 * What a picked, dropped or pasted file is sent as, or null when the chat
 * cannot send it. The extension decides first: browsers label some source
 * files oddly, such as .ts as an MPEG stream.
 */
export function getAttachmentKind(
  file: AttachmentFile
): MessageAttachment['kind'] | null {
  const name = file.filename ?? ''
  const dot = name.lastIndexOf('.')
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
  if (TEXT_EXTENSIONS.includes(extension)) return 'text'
  if (IMAGE_MEDIA_TYPES.includes(file.mediaType)) return 'image'
  if (file.mediaType.startsWith('text/')) return 'text'
  return null
}

type ImageInputModel = {
  tags?: string
  input_modalities?: string[]
  capabilities?: string[]
}

/** Whether a model takes images, as its catalog entry says. */
export function canModelReadImages(model: ImageInputModel): boolean {
  if (model.input_modalities?.includes('image')) return true
  if (model.capabilities?.includes('vision')) return true
  return (model.tags ?? '')
    .split(/[,;|\s]+/)
    .some((tag) => tag.toLowerCase() === IMAGE_INPUT_TAG)
}

function decodeDataUrlText(url: string): string {
  const comma = url.indexOf(',')
  const header = url.slice(0, comma)
  const body = url.slice(comma + 1)
  if (!header.endsWith(';base64')) return decodeURIComponent(body)
  const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export type MessageAttachmentsResult = {
  attachments: MessageAttachment[]
  /** Names of text files cut to MAX_TEXT_ATTACHMENT_CHARS. */
  truncated: string[]
}

/**
 * Turns the input's submitted files, whose URLs are data URLs by then, into
 * what the message keeps: an image by its data URL, a text file by its text.
 */
export function toMessageAttachments(
  files: FileUIPart[]
): MessageAttachmentsResult {
  const attachments: MessageAttachment[] = []
  const truncated: string[] = []
  for (const file of files) {
    const kind = getAttachmentKind(file)
    const name = file.filename || kind || 'file'
    if (kind === 'image') {
      attachments.push({ kind, name, url: file.url })
      continue
    }
    if (kind !== 'text') continue
    const text = decodeDataUrlText(file.url)
    if (text.length > MAX_TEXT_ATTACHMENT_CHARS) truncated.push(name)
    attachments.push({
      kind,
      name,
      text: text.slice(0, MAX_TEXT_ATTACHMENT_CHARS),
    })
  }
  return { attachments, truncated }
}

/** Grabs one frame of a screen, window or tab the person picks. */
export async function captureScreenImage(): Promise<File> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
  })
  try {
    return await captureVideoFrame(stream, 'screenshot')
  } finally {
    for (const track of stream.getTracks()) track.stop()
  }
}

/** Draws the current frame of a camera or screen stream into a PNG file. */
export async function captureVideoFrame(
  stream: MediaStream,
  namePrefix: string
): Promise<File> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  await video.play()
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')?.drawImage(video, 0, 0)
  video.pause()
  video.srcObject = null
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  )
  if (!blob) throw new Error('Could not capture the image')
  return new File([blob], `${namePrefix}-${Date.now()}.png`, {
    type: 'image/png',
  })
}

/** Whether this browser can share a screen, which phones cannot. */
export function canCaptureScreen(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  )
}
