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

/** X account a visitor follows to open the kit. */
export const KIT_X_HANDLE = 'APIfinder_AI'
export const KIT_X_PROFILE_URL = `https://x.com/${KIT_X_HANDLE}`

/**
 * How far the visitor got: 0 nothing yet, 1 post verified, 2 follow
 * confirmed, 3 kit opened.
 */
export type KitStage = 0 | 1 | 2 | 3

export interface KitAccess {
  stage: KitStage
  /** The verified post, kept to show it back. */
  post?: string
  /** Guide steps the visitor marked done. */
  done: string[]
}

const EMPTY_ACCESS: KitAccess = { stage: 0, done: [] }

const X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
])

function storageKey(userId: number | undefined): string {
  return `ugc-kit:v1:${userId ?? 'guest'}`
}

export function readKitAccess(userId: number | undefined): KitAccess {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(storageKey(userId)) ?? 'null'
    )
    if (!parsed || typeof parsed !== 'object') return EMPTY_ACCESS
    const access = parsed as Partial<KitAccess>
    const stage = [0, 1, 2, 3].includes(access.stage as number)
      ? (access.stage as KitStage)
      : 0
    return {
      stage,
      post: typeof access.post === 'string' ? access.post : undefined,
      done: Array.isArray(access.done)
        ? access.done.filter((id): id is string => typeof id === 'string')
        : [],
    }
  } catch {
    return EMPTY_ACCESS
  }
}

export function saveKitAccess(
  userId: number | undefined,
  access: KitAccess
): void {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(access))
  } catch {
    // Without storage the kit stays open for this visit only.
  }
}

/**
 * The canonical link of a post the kit's account published, or null when
 * the link points anywhere else.
 */
export function verifiedPostUrl(link: string): string | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!X_HOSTS.has(url.hostname.toLowerCase())) return null
  const match = /^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})\/?/.exec(
    url.pathname
  )
  if (!match) return null
  if (match[1].toLowerCase() !== KIT_X_HANDLE.toLowerCase()) return null
  return `https://x.com/${KIT_X_HANDLE}/status/${match[2]}`
}
