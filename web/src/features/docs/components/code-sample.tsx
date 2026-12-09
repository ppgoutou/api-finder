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

import { CopyButton } from '@/components/copy-button'

/** A dark code block with a label and a copy button. */
export function CodeSample(props: { label: string; code: string }) {
  const { t } = useTranslation()
  return (
    <figure className='border-border/60 my-4 overflow-hidden rounded-xl border bg-slate-950 text-slate-200'>
      <figcaption className='flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-1.5'>
        <span className='truncate text-xs text-slate-400'>{props.label}</span>
        <CopyButton
          value={props.code}
          className='text-slate-300 hover:bg-slate-800 hover:text-white'
          aria-label={t('Copy code')}
        />
      </figcaption>
      <pre className='text-body-sm overflow-x-auto p-4 font-mono leading-relaxed'>
        <code>{props.code}</code>
      </pre>
    </figure>
  )
}
