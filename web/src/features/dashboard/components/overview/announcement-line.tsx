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
import { ChevronRight, Megaphone } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { useAnnouncements } from '../../hooks/use-status-data'
import { getPreviewText } from '../../lib'
import { AnnouncementDetailModal } from './announcement-detail-dialog'

/** The latest announcement in one line, opened in full on click. */
export function AnnouncementLine() {
  const { t } = useTranslation()
  const { items } = useAnnouncements()
  const [open, setOpen] = useState(false)
  const latest = items[0]
  if (!latest) return null

  return (
    <>
      <Button
        variant='outline'
        className='h-auto w-full justify-start py-2 text-left'
        aria-label={`${t('Announcements')}: ${getPreviewText(latest.content)}`}
        onClick={() => setOpen(true)}
      >
        <Megaphone className='text-warning' aria-hidden />
        <span className='min-w-0 flex-1 truncate'>
          {getPreviewText(latest.content)}
        </span>
        <ChevronRight className='text-muted-foreground' aria-hidden />
      </Button>
      <AnnouncementDetailModal
        open={open}
        onOpenChange={setOpen}
        announcement={latest}
      />
    </>
  )
}
