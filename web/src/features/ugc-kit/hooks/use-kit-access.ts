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
import { useCallback, useState } from 'react'

import { useAuthStore } from '@/stores/auth-store'

import {
  readKitAccess,
  saveKitAccess,
  type KitAccess,
  type KitStage,
} from '../lib/kit-access'

/** The signed-in user's progress through the kit, kept in this browser. */
export function useKitAccess() {
  const userId = useAuthStore((state) => state.auth.user?.id)
  const [access, setAccess] = useState<KitAccess>(() => readKitAccess(userId))

  const update = useCallback(
    (patch: Partial<KitAccess>) => {
      setAccess((current) => {
        const next = { ...current, ...patch }
        saveKitAccess(userId, next)
        return next
      })
    },
    [userId]
  )

  return {
    access,
    advance: (stage: KitStage, post?: string) =>
      update(post ? { stage, post } : { stage }),
    setDone: (done: string[]) => update({ done }),
  }
}
