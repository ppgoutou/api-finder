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
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout'
import { Badge } from '@/components/ui/badge'

import { KitGuide } from './components/kit-guide'
import { KitUnlock } from './components/kit-unlock'
import { useKitAccess } from './hooks/use-kit-access'

/**
 * A free guide to making a short product video with an AI creator, opened
 * by following our X account.
 */
export function UgcKit() {
  const { t } = useTranslation()
  const kit = useKitAccess()
  const unlocked = kit.access.stage >= 3

  return (
    <Main>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto flex w-full max-w-3xl flex-col gap-8 px-3 py-8 sm:px-4'>
          <header className='flex flex-col gap-3'>
            <h1 className='text-page-title md:text-2xl'>
              {t('AI UGC video kit')}
            </h1>
            <p className='text-muted-foreground'>
              {t(
                'Make a short product video with an AI creator. Get the workflow, the prompts, and a checklist for your first clip.'
              )}
            </p>
            <div className='flex flex-wrap gap-2'>
              <Badge variant='secondary'>{t('Free to unlock')}</Badge>
              <Badge variant='secondary'>{t('6 steps')}</Badge>
              <Badge variant='secondary'>{t('Copy-ready prompts')}</Badge>
            </div>
          </header>
          {!unlocked && (
            <KitUnlock
              stage={kit.access.stage}
              post={kit.access.post}
              onAdvance={kit.advance}
            />
          )}
          {unlocked && (
            <KitGuide done={kit.access.done} onDoneChange={kit.setDone} />
          )}
        </div>
      </div>
    </Main>
  )
}
