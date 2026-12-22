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
import { cn } from '@/lib/utils'

import type { DocOutlineSection } from '../lib/outline'

export interface DocNavGroup {
  title: string
  sections: DocOutlineSection[]
}

/**
 * The page navigation: sections in titled groups, the one being read
 * marked and opened to its subheadings.
 */
export function DocNav(props: {
  label: string
  groups: DocNavGroup[]
  /** The section or subheading the reader is at. */
  activeId?: string
  onNavigate?: () => void
}) {
  return (
    <nav aria-label={props.label} className='flex flex-col gap-6'>
      {props.groups.map((group) => (
        <div key={group.title}>
          <p className='text-foreground text-body-sm mb-1.5 px-3 font-semibold'>
            {group.title}
          </p>
          <ul className='flex flex-col gap-px'>
            {group.sections.map((section) => {
              const open =
                section.id === props.activeId ||
                section.headings.some(
                  (heading) => heading.id === props.activeId
                )
              return (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    aria-current={open ? 'location' : undefined}
                    onClick={props.onNavigate}
                    className={cn(
                      'text-body rounded-control block px-3 py-1.5 transition-colors',
                      open
                        ? 'bg-brand/8 text-brand dark:text-brand-on-dark font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                    )}
                  >
                    {section.title}
                  </a>
                  {open && section.headings.length > 0 && (
                    <ul className='border-border my-1 ml-3 flex flex-col border-l'>
                      {section.headings.map((heading) => (
                        <li key={heading.id}>
                          <a
                            href={`#${heading.id}`}
                            onClick={props.onNavigate}
                            className={cn(
                              'text-body-sm -ml-px block border-l py-1 pr-2 pl-3 transition-colors',
                              heading.id === props.activeId
                                ? 'border-brand text-foreground dark:border-brand-on-dark font-medium'
                                : 'text-muted-foreground hover:text-foreground border-transparent'
                            )}
                          >
                            {heading.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
