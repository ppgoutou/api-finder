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
import type { LinkProps } from '@tanstack/react-router'

/**
 * Base navigation item type
 */
type BaseNavItem = {
  title: string
  badge?: string
  /** A short mark drawn right after the title, such as "Beta". */
  tag?: string
  /** Draws the tag filled, for something just launched. */
  tagTone?: 'new'
  icon?: React.ElementType
  activeUrls?: (LinkProps['to'] | (string & {}))[]
  /** Every page below this path also marks the item as open. */
  activePrefix?: string
  configUrls?: (LinkProps['to'] | (string & {}))[]
  /**
   * Minimum role required to see this item in the sidebar. When set, the item
   * is hidden for users whose role is below this threshold (see
   * `useSidebarNavGroups`). Route-level guards still enforce access independently.
   */
  requiredRole?: number
}

/**
 * Navigation link type - single link item
 */
export type NavLink = BaseNavItem & {
  url: LinkProps['to'] | (string & {})
  items?: never
  type?: never
}

/**
 * Navigation collapsible type - collapsible navigation with sub-items
 */
export type NavCollapsible = BaseNavItem & {
  items: (BaseNavItem & { url: LinkProps['to'] | (string & {}) })[]
  url?: never
  type?: never
}

/**
 * Dynamic chat presets type - dynamically loaded chat preset list from API
 */
export type NavChatPresets = BaseNavItem & {
  type: 'chat-presets'
  url?: never
  items?: never
}

/**
 * Navigation item union type
 */
export type NavItem = NavCollapsible | NavLink | NavChatPresets

/**
 * Navigation group type - a group of navigation items in sidebar
 */
export type NavGroup = {
  id?: string
  title: string
  items: NavItem[]
  /**
   * The heading folds the group away. It starts folded unless `defaultOpen`
   * or one of its pages is open; a fold the user picks is remembered in this
   * browser (needs `id`).
   */
  collapsible?: { defaultOpen: boolean }
}

/**
 * Root sidebar data type
 *
 * Lists the application navigation (chat, dashboard, admin, etc).
 */
export type SidebarData = {
  navGroups: NavGroup[]
}

/**
 * Top navigation link type
 */
export type TopNavLink = {
  title: string
  href: string
  isActive?: boolean
  disabled?: boolean
  requiresAuth?: boolean
  external?: boolean
  /** A short mark drawn after the title, such as "Beta". */
  badge?: string
  /** Draws the mark filled, for something just launched. */
  badgeTone?: 'new'
}
