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
import { useCallback, useEffect, useRef, useState } from 'react'

import { FILTER_ALL } from '../constants'
import { categorySectionId } from '../lib/categories'

/** How far below the viewport top a section counts as reached. */
const ACTIVE_SECTION_OFFSET = 160

/** How long a picked section stays marked while the page scrolls to it. */
const JUMP_SETTLE_MS = 1000

/**
 * The category section the visitor has scrolled to: the last one whose top
 * has passed the sticky header, or "all" above the first one. jumpTo marks
 * the section a visitor picked until the scroll to it ends, so a section the
 * page cannot scroll up to (near the bottom) still shows as picked.
 */
export function useActiveSection(categoryIds: string[]): {
  active: string
  jumpTo: (categoryId: string) => void
} {
  const [active, setActive] = useState<string>(FILTER_ALL)
  const pinned = useRef(false)
  const pinTimer = useRef<number>(0)
  const idsKey = categoryIds.join('\n')

  useEffect(() => {
    const ids = idsKey ? idsKey.split('\n') : []
    let frame = 0
    const update = () => {
      frame = 0
      if (pinned.current) return
      let next: string = FILTER_ALL
      for (const id of ids) {
        const element = document.getElementById(categorySectionId(id))
        if (!element) continue
        if (element.getBoundingClientRect().top > ACTIVE_SECTION_OFFSET) break
        next = id
      }
      setActive(next)
    }
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update)
    }
    const release = () => {
      pinned.current = false
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scrollend', release)
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('scrollend', release)
      window.removeEventListener('resize', schedule)
      if (frame !== 0) window.cancelAnimationFrame(frame)
    }
  }, [idsKey])

  useEffect(() => () => window.clearTimeout(pinTimer.current), [])

  const jumpTo = useCallback((categoryId: string) => {
    const target =
      categoryId === FILTER_ALL
        ? null
        : document.getElementById(categorySectionId(categoryId))
    if (categoryId !== FILTER_ALL && !target) return
    pinned.current = true
    setActive(categoryId)
    window.clearTimeout(pinTimer.current)
    // Browsers without scrollend, or a jump that does not scroll at all.
    pinTimer.current = window.setTimeout(() => {
      pinned.current = false
    }, JUMP_SETTLE_MS)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  return { active, jumpTo }
}
