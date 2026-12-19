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
import {
  CameraIcon,
  FileIcon,
  ImageIcon,
  ScreenShareIcon,
  type LucideIcon,
} from 'lucide-react'

export type AttachmentActionId =
  | 'upload-file'
  | 'upload-photo'
  | 'take-screenshot'
  | 'take-photo'

type AttachmentAction = {
  action: AttachmentActionId
  icon: LucideIcon
  label: string
  /** The action adds an image, so it needs a model that reads images. */
  image: boolean
}

type InputToolNotice = {
  description?: string
  title: string
}

export const ATTACHMENT_ACTIONS = [
  { action: 'upload-file', icon: FileIcon, label: 'Upload file', image: false },
  {
    action: 'upload-photo',
    icon: ImageIcon,
    label: 'Upload photo',
    image: true,
  },
  {
    action: 'take-screenshot',
    icon: ScreenShareIcon,
    label: 'Take screenshot',
    image: true,
  },
  { action: 'take-photo', icon: CameraIcon, label: 'Take photo', image: true },
] satisfies AttachmentAction[]

export function getSearchActionNotice(): InputToolNotice {
  return {
    title: 'Search feature in development',
  }
}
