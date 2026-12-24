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
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { SettingsCard } from '@/features/system-settings/components/settings-card'
import { cn } from '@/lib/utils'

export type RouteSettingsBlock = {
  /** Also the page's hash, which older settings links use. */
  id: string
  title: string
  description: string
  content: ReactNode
}

/** How far below the top a section may start and still be the current one. */
const CURRENT_OFFSET = 120

/** The settings sections one below another, with a list that jumps to each. */
export function RouteSettingsSections(props: {
  blocks: RouteSettingsBlock[]
  /** The section to start at. */
  startAt?: string
}) {
  const { t } = useTranslation()
  const scroller = useRef<HTMLDivElement>(null)
  // A section near the end cannot reach the top, so a jump names its section
  // until the reader scrolls again.
  const jumped = useRef(false)
  const [current, setCurrent] = useState(props.startAt || props.blocks[0].id)

  useEffect(() => {
    if (!props.startAt) return
    jumped.current = true
    document.getElementById(props.startAt)?.scrollIntoView({ block: 'start' })
  }, [props.startAt])

  const jump = (id: string) => {
    jumped.current = true
    setCurrent(id)
    document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }
  const follow = () => {
    if (jumped.current || !scroller.current) return
    const top = scroller.current.getBoundingClientRect().top + CURRENT_OFFSET
    const passed = props.blocks.filter((block) => {
      const section = document.getElementById(block.id)
      return section && section.getBoundingClientRect().top <= top
    })
    setCurrent((passed.at(-1) ?? props.blocks[0]).id)
  }
  const release = () => {
    jumped.current = false
  }

  return (
    <div
      ref={scroller}
      className='h-full overflow-y-auto pb-4'
      onScroll={follow}
      onWheel={release}
      onTouchMove={release}
      onPointerDown={release}
      onKeyDown={release}
    >
      <div className='flex flex-col gap-4 lg:flex-row lg:gap-6'>
        <nav
          aria-label={t('Settings sections')}
          className='flex shrink-0 flex-wrap gap-1 self-start lg:sticky lg:top-0 lg:w-48 lg:flex-col'
        >
          {props.blocks.map((block) => (
            <Button
              key={block.id}
              variant='ghost'
              aria-current={current === block.id ? 'true' : undefined}
              className={cn(
                'justify-start font-normal',
                current === block.id && 'bg-primary/10 text-primary font-medium'
              )}
              onClick={() => jump(block.id)}
            >
              {block.title}
            </Button>
          ))}
        </nav>
        <div className='min-w-0 flex-1 space-y-4'>
          {props.blocks.map((block) => (
            <section key={block.id} id={block.id} aria-label={block.title}>
              <SettingsCard
                title={block.title}
                description={block.description}
                className='shadow-none'
              >
                {block.content}
              </SettingsCard>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
