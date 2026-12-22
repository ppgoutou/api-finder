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
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { handoffFromPrompt } from '@/features/video-studio/lib/prompt-handoff'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { BalanceCard } from './balance-card'

/** The creator's start: a prompt that opens the creation page with it, and the balance. */
export function QuickStartPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setHandoff = useStudioHandoff((state) => state.set)
  const [prompt, setPrompt] = useState('')

  const start = (event: React.FormEvent) => {
    event.preventDefault()
    if (prompt.trim()) setHandoff(handoffFromPrompt(prompt.trim()))
    void navigate({ to: '/video-studio' })
  }

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_17.5rem]'>
      <form
        onSubmit={start}
        className='bg-card rounded-card flex flex-col gap-3 border p-4 sm:p-5'
      >
        <label htmlFor='quick-start-prompt' className='text-section-title'>
          {t('What do you want to make today?')}
        </label>
        <div className='flex flex-col gap-2 sm:flex-row'>
          <Input
            id='quick-start-prompt'
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={t(
              'For example: a rainy city at night, people walking by with umbrellas'
            )}
            className='h-11 flex-1'
          />
          <Button type='submit' size='xl'>
            {t('Start creating')}
            <ArrowRight data-icon='inline-end' aria-hidden />
          </Button>
        </div>
        <p className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm'>
          {t('Or')}
          <Link
            to='/video-studio'
            className='text-primary underline underline-offset-4'
          >
            {t('Turn an image into a video')}
          </Link>
          <Link
            to='/video-studio'
            search={{ works: 'gallery' }}
            className='text-primary underline underline-offset-4'
          >
            {t('See what others made')}
          </Link>
        </p>
      </form>
      <BalanceCard />
    </div>
  )
}
