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
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import {
  SAMPLE_LANGUAGES,
  videoRequestSample,
  type SampleLanguage,
  type SampleRequest,
} from '../../lib/video-request-samples'

/** The first request in the reader's language of choice, ready to copy. */
export function RequestSample(props: {
  request: SampleRequest
  /** Whether copying the code is the page's main action. */
  primary: boolean
}) {
  const { t } = useTranslation()
  const [language, setLanguage] = useState<SampleLanguage>('curl')
  const { copiedText, copyToClipboard } = useCopyToClipboard({ notify: false })
  const code = videoRequestSample(language, props.request)
  const copied = copiedText === code

  return (
    // Code stays on a dark surface in both themes.
    <Tabs
      value={language}
      onValueChange={(value) => setLanguage(value as SampleLanguage)}
      className='dark bg-ink text-foreground rounded-control gap-0 overflow-hidden'
    >
      <div className='flex items-center justify-between gap-2 border-b p-2'>
        <TabsList aria-label={t('Code language')}>
          {SAMPLE_LANGUAGES.map((option) => (
            <TabsTrigger key={option.id} value={option.id} className='px-2.5'>
              {option.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <Button
          variant={props.primary ? 'default' : 'outline'}
          onClick={() => void copyToClipboard(code)}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span className='sm:hidden'>{copied ? t('Copied') : t('Copy')}</span>
          <span className='hidden sm:inline'>
            {copied ? t('Copied') : t('Copy code')}
          </span>
        </Button>
      </div>
      {SAMPLE_LANGUAGES.map((option) => (
        <TabsContent key={option.id} value={option.id}>
          <pre className='overflow-x-auto p-4 font-mono text-xs leading-relaxed sm:text-sm'>
            <code>{videoRequestSample(option.id, props.request)}</code>
          </pre>
        </TabsContent>
      ))}
    </Tabs>
  )
}
